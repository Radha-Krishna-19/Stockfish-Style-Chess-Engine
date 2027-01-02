"""
Web API for the chess engine. Stateless: the browser sends the starting FEN and
the list of moves played, the server replays them with the engine's own rules,
and answers. All chess knowledge (legal moves, check, mate, draws, the AI) lives
in the Python engine; the browser only draws the board.

Run:  uvicorn web.server:app --port 8000
"""
import functools
import json
import math
import mimetypes
import os
import random
import signal
import subprocess
import sys
import threading
import time
from collections import OrderedDict
from contextlib import contextmanager

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from prometheus_client import CONTENT_TYPE_LATEST, CollectorRegistry, Counter, Histogram, generate_latest
from pydantic import BaseModel, Field

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from engine.board import Board, WHITE, square_to_uci  # noqa: E402
from engine.movegen import generate_legal_moves, in_check  # noqa: E402
from engine.notation import to_san  # noqa: E402
from engine.rules import game_result, winner_side  # noqa: E402
from engine.search import Search, MATE_THRESHOLD  # noqa: E402
from engine import bots, coach, endgame_lessons, endgames, lessons, openings, rookpawn  # noqa: E402
from engine.explain import bait_line, explain  # noqa: E402
from engine.evaluate import CHECKMATE_SCORE  # noqa: E402
from engine.rules import CHECKMATE  # noqa: E402
from maia import player as maia  # noqa: E402

# Windows can have these registered as plain text, and then a browser refuses the worker.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("application/wasm", ".wasm")

START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
MAX_MOVES = 600           # longest game we will replay
MAX_MOVETIME_MS = 5000    # hard cap per search, so one request cannot hog the CPU
SEARCH_WAIT_S = 20        # how long a request waits for the engine before 503

# name -> (movetime seconds, max depth); same four levels as the desktop UI
LEVELS = {
    "beginner": (0.4, 6),
    "casual": (1.2, 10),
    "club": (3.0, 16),
    "strong": (5.0, 24),
}

_search_lock = threading.Lock()   # the engine is single-threaded: one search at a time

REGISTRY = CollectorRegistry()
SEARCHES = Counter("chess_searches_total", "Engine searches by level", ["level"], registry=REGISTRY)
SEARCH_SECONDS = Histogram("chess_search_seconds", "Engine search time", registry=REGISTRY,
                           buckets=(0.1, 0.25, 0.5, 1, 2, 3, 5, 10))
BUSY = Counter("chess_busy_total", "Requests turned away because the engine was busy", registry=REGISTRY)
BAD = Counter("chess_bad_requests_total", "Requests with an illegal move or bad FEN", registry=REGISTRY)

app = FastAPI(title="Chess Engine", docs_url="/api/docs", openapi_url="/api/openapi.json")


class Position(BaseModel):
    fen: str = Field(default=START_FEN, max_length=100)
    moves: list[str] = Field(default_factory=list, max_length=MAX_MOVES)


class SearchRequest(Position):
    level: str = "casual"
    movetime_ms: int | None = Field(default=None, ge=50, le=MAX_MOVETIME_MS)


_background = None                # the coach's look-ahead, which any real request may interrupt
_analyses = OrderedDict()         # position key -> finished Analysis, so judging a move is quick
KEEP_ANALYSES = 24


@contextmanager
def _engine(background=False):
    """Take the engine. A player's request does not wait for the coach to finish musing:
    it stops that search and uses whatever it had found."""
    global _background
    if not background and _background is not None:
        _background.stop_requested = True
    if not _search_lock.acquire(timeout=SEARCH_WAIT_S):
        BUSY.inc()
        raise HTTPException(503, "The engine is busy. Try again in a moment.")
    try:
        yield
    finally:
        _background = None
        _search_lock.release()


def _analysis(board, movetime, counts, background=False):
    """Analysis of this position, reused if it is recent and deep enough. Hold the engine."""
    global _background
    key = (board.hash, board.halfmove_clock, frozenset(counts))      # the past matters: repeating it is a draw
    hit = _analyses.get(key)
    if hit and hit[0] >= movetime * 0.99:
        _analyses.move_to_end(key)
        return hit[1]
    search = Search()
    if background:
        _background = search
    an = coach.Analysis(board, movetime, 14, search, counts)
    if background and search.stop_requested and an.depth < 3:
        return an                                   # interrupted too early to be worth keeping
    _analyses[key] = (movetime, an)
    while len(_analyses) > KEEP_ANALYSES:
        _analyses.popitem(last=False)
    return an


def _replay(pos: Position, trail=None, boards=None):
    """Returns (board, sans, hash_counts). Raises 400 on a bad FEN or illegal move.
    `trail`, if given, collects (fen, opening-book key) of every position on the way, and
    `boards` a copy of each board."""
    try:
        board = Board.from_fen(pos.fen)
    except Exception:
        BAD.inc()
        raise HTTPException(400, "That position (FEN) is not valid.")
    sans = []
    if board.find_king("white") is None or board.find_king("black") is None or any(len(r) != 8 for r in board.grid) or len(board.grid) != 8:
        BAD.inc()
        raise HTTPException(400, "That position (FEN) is not valid.")
    counts = {board.hash: 1}
    if trail is not None:
        trail.append((board.to_fen(), openings.key(board)))
    if boards is not None:
        boards.append(board.copy())
    for uci in pos.moves:
        legal = generate_legal_moves(board)
        match = next((m for m in legal if m.uci() == uci.lower()), None)
        if match is None:
            BAD.inc()
            raise HTTPException(400, f"Illegal move: {uci[:8]}")
        sans.append(to_san(board, match, legal))
        board.make_move(match)
        counts[board.hash] = counts.get(board.hash, 0) + 1
        if trail is not None:
            trail.append((board.to_fen(), openings.key(board)))
        if boards is not None:
            boards.append(board.copy())
    return board, sans, counts


def _describe(board, sans, counts):
    legal = generate_legal_moves(board)
    result = game_result(board, counts)
    return {
        "fen": board.to_fen(),
        "turn": board.side_to_move,
        "in_check": in_check(board),
        "result": result,
        "winner": winner_side(board, result),
        "legal": [m.uci() for m in legal],
        "san": sans,
    }


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/metrics")
def metrics():
    return Response(generate_latest(REGISTRY), media_type=CONTENT_TYPE_LATEST)


@app.post("/api/position")
def position(pos: Position):
    trail = []
    board, sans, counts = _replay(pos, trail)
    out = _describe(board, sans, counts)
    out["fens"] = [f for f, _ in trail]
    out["opening"] = openings.name_of([h for _, h in trail])
    return out


class BotRequest(SearchRequest):
    bot: str | None = Field(default=None, max_length=20)
    recent: list[str] = Field(default_factory=list, max_length=12)     # openings played lately
    opening: str | None = Field(default=None, max_length=120)          # opening being learned
    variations: bool = True                                             # may the opponent leave the main line?
    met: dict[str, int] = Field(default_factory=dict, max_length=40)    # replies already faced here: {uci: times}
    review: bool = True                                                  # False: only the move, which is quicker


@app.get("/api/bots")
def list_bots():
    return [{"id": b.id, "name": b.name, "blurb": b.blurb} for b in bots.BOTS]


@app.get("/api/openings")
def list_openings():
    """Everything that can be learned: the featured openings, then every named variation."""
    return openings.catalogue()


class LessonRequest(BaseModel):
    name: str = Field(max_length=200)
    side: str = Field(default="white", pattern="^(white|black)$")


@app.post("/api/opening-lesson")
def opening_lesson(req: LessonRequest):
    """An opening as a tree of moves with the coach's words, or only its lines if nobody has written about it yet."""
    x = lessons.lesson(req.name, req.side)
    if x is None:
        raise HTTPException(404, "Unknown opening.")
    return x


def _lesson_reply(req, board, trail):
    """The opponent's move in an opening lesson: (move or None, what else it could have been)."""
    if openings.course(req.opening) is None:
        raise HTTPException(400, "Unknown opening.")
    uci, options = openings.respond(board, req.opening, [k for _, k in trail], req.variations, req.met)
    legal = generate_legal_moves(board)
    by = {m.uci(): m for m in legal}
    return by.get(uci), [{"uci": u, "san": to_san(board, by[u], legal)} for u in options if u in by]


def _bot_move(req, board, counts, trail):
    """A bot's move, with the same review a player's move gets."""
    bot = bots.BY_ID.get(req.bot)
    if bot is None:
        raise HTTPException(400, "Unknown bot.")
    seconds = req.movetime_ms / 1000.0 if req.movetime_ms else None
    move, options = _lesson_reply(req, board, trail) if req.opening else (None, [])
    with _engine():
        an, booked = None, move is not None
        if move is None:
            move, an, booked = bots.choose(board, bots.SPARRING if req.opening else bot, req.recent, counts, seconds)
        if move is None:
            raise HTTPException(409, "No legal moves.")
        if not req.review:
            return move, an, {"options": options, "score_after": None}
        if an is None:
            an = coach.Analysis(board, 0.15, 4, seen=counts)
        name = None
        if booked:
            after = board.copy()
            after.make_move(move)
            name = openings.name_of([h for _, h in trail] + [openings.key(after)]) or "opening theory"
        row = coach.review(board, move, an, 0.3, name, "its")
        row["options"] = options
    return move, an, row


@app.post("/api/bestmove")
def bestmove(req: BotRequest):
    level = req.level.lower()
    if level not in LEVELS:
        raise HTTPException(400, "Unknown level.")
    trail = []
    board, sans, counts = _replay(req, trail)
    if game_result(board, counts) is not None:
        raise HTTPException(409, "The game is already over.")

    started, row = time.time(), None
    if req.bot:
        move, an, row = _bot_move(req, board, counts, trail)
        white_cp, info = row["score_after"], {"depth": an.depth, "nodes": an.nodes} if an else {}
    else:
        movetime, depth = LEVELS[level]
        if req.movetime_ms:
            movetime = min(movetime, req.movetime_ms / 1000.0)
        with _engine():
            move, info = Search().find_best_move(board, time_limit_s=movetime, max_depth=depth, seen=counts)
        if move is None:
            raise HTTPException(409, "No legal moves.")
        score = info.get("score", 0)
        white_cp = score if board.side_to_move == "white" else -score
    elapsed = time.time() - started
    SEARCHES.labels(req.bot or level).inc()
    SEARCH_SECONDS.observe(elapsed)

    san = to_san(board, move, generate_legal_moves(board))
    board.make_move(move)
    after_counts = dict(counts)
    after_counts[board.hash] = after_counts.get(board.hash, 0) + 1
    out = _describe(board, sans + [san], after_counts)
    out.update({
        "move": move.uci(),
        "move_san": san,
        "score_cp": white_cp,
        "depth": info.get("depth", 0),
        "nodes": info.get("nodes", 0),
        "ms": int(elapsed * 1000),
        "review": row,
    })
    return out


# --------------------------------------------------------------------- coach
class CoachRequest(Position):
    movetime_ms: int = Field(default=800, ge=50, le=MAX_MOVETIME_MS)
    opening: str | None = Field(default=None, max_length=120)


@app.post("/api/coach/look")
def coach_look(req: CoachRequest):
    """The position through the coach's eyes, before you move. Runs in the background:
    the moment you play, it is interrupted."""
    global _background
    trail = []
    board, _, counts = _replay(req, trail)
    if game_result(board, counts) is not None:
        raise HTTPException(409, "The game is already over.")
    keys = [k for _, k in trail]
    seconds = req.movetime_ms / 1000.0
    with _engine(background=True):
        an = _analysis(board, seconds, counts, background=True)
        search = Search()
        _background = search
        out = coach.look(board, an, search, seconds * 0.6)
    out["lesson"] = coach.lesson(board, req.opening, keys)
    return out


def _theory(board, move, keys, opening):
    """(name if the move is known theory, moves the lesson wanted if it left the opening)."""
    after = board.copy()
    after.make_move(move)
    name, off = None, None
    if move.uci() in openings.book_moves(board) or opening and opening.startswith(openings.romantic.PREFIX) and move.uci() in openings.moves_in(board, opening):
        name = openings.name_of(keys + [openings.key(after)])
    if opening:
        plan = coach.lesson(board, opening, keys)
        if plan is None:
            raise HTTPException(400, "Unknown opening.")
        if plan["stage"] == "line" and move.uci() not in {n["uci"] for n in plan["next"]}:
            if move.uci() in openings.transposing(board, opening):
                name = openings.OTHER_ORDER + opening.split(": ")[-1]
            else:
                off = plan["next"]
        elif name is None and (plan["stage"] == "line" or dict(openings.sensible(board)).get(move.uci(), 99) <= 20):
            name = coach.GOOD_THEORY
    return name, off


@app.post("/api/coach/review")
def coach_review(req: CoachRequest):
    """Judge the last move of `moves`: label, why, what was better, and whether it left
    the opening being learned."""
    if not req.moves:
        raise HTTPException(400, "There is no move to review.")
    trail = []
    board, _, counts = _replay(Position(fen=req.fen, moves=req.moves[:-1]), trail)
    move = next((m for m in generate_legal_moves(board) if m.uci() == req.moves[-1].lower()), None)
    if move is None:
        BAD.inc()
        raise HTTPException(400, f"Illegal move: {req.moves[-1][:8]}")
    seconds = req.movetime_ms / 1000.0
    name, off = _theory(board, move, [k for _, k in trail], req.opening)
    with _engine():
        an = _analysis(board, seconds, counts)
        row = coach.review(board, move, an, seconds, name)
    row["off_line"] = off
    return row


# ---- the same coach, fed by Stockfish running in the browser. Nothing is calculated here,
# so the answer takes milliseconds and needs no turn at the engine.
class Line(BaseModel):
    uci: str = Field(max_length=5)
    score: int = Field(ge=-CHECKMATE_SCORE, le=CHECKMATE_SCORE)      # for the side to move
    pv: list[str] = Field(default_factory=list, max_length=40)


class Thought(BaseModel):
    lines: list[Line] = Field(max_length=8)
    depth: int = Field(default=1, ge=0, le=250)


class WordsRequest(Position):
    now: Thought | None = None           # the position on the board
    before: Thought | None = None        # the position before the last move: asks for a review of it
    threat: Line | None = None           # the opponent's best move if you passed
    look: bool = False                   # also describe the position, for the player to move
    mine: bool = True                    # the last move was the player's
    opening: str | None = Field(default=None, max_length=120)
    rating: int | None = Field(default=None, ge=1100, le=1900)       # compare with people of this rating
    replies: Thought | None = None       # the answers asked for in `ask`, searched: was the move tricky?
    tricky: bool = False                 # an earlier look said it was


def _given(board, thought, counts):
    try:
        return coach.Given(board, [(x.uci, x.score, x.pv) for x in thought.lines], thought.depth, counts)
    except ValueError:
        raise HTTPException(400, "That analysis does not fit the position.")


def _people(rating, boards, from_start):
    r = min(maia.RATINGS, key=lambda x: abs(x - rating))
    return r, maia.predict(r, boards, from_start)


@app.post("/api/coach/words")
def coach_words(req: WordsRequest):
    trail, boards = [], []
    board, sans, counts = _replay(req, trail, boards)
    keys = [k for _, k in trail]
    from_start = req.fen == START_FEN
    result = game_result(board, counts)
    out = {"review": None, "look": None}
    if req.before and req.moves:
        was = boards[-2]
        move = next(m for m in generate_legal_moves(was) if m.uci() == req.moves[-1].lower())
        seen = dict(counts)
        seen[board.hash] -= 1
        an = _given(was, req.before, {h: n for h, n in seen.items() if n})
        if result is not None:
            an.scores[move.uci()] = CHECKMATE_SCORE if result == CHECKMATE else 0
        elif req.now and req.now.lines:
            an.played(move, -req.now.lines[0].score, req.now.lines[0].uci)
        name, off = _theory(was, move, keys[:-1], req.opening if req.mine else None)
        name = None if result == CHECKMATE else name        # a famous mate is a mate first
        row = coach.review(was, move, an, 0, name, "your" if req.mine else "its")
        row["off_line"] = off
        if req.rating:
            r, p = _people(req.rating, boards[:-1], from_start)
            row["people"] = {"rating": r, "played": round(p.get(move.uci(), 0), 3), "best": round(p.get(an.best.uci(), 0), 3)}
            if result is None and coach.may_be_tricky(row, row["score_after"] * (1 if row["white"] else -1), req.tricky):
                r, p = _people(req.rating, boards, from_start)
                if req.replies:
                    coach.tricky(row, board, p, {x.uci: x.score for x in req.replies.lines if x.uci in p}, r)
                else:                       # the page searches the answers people would give, and asks again
                    likely = [u for u in sorted(p, key=p.get, reverse=True) if p[u] >= 0.04][:6]
                    row["ask"] = list(dict.fromkeys(likely + ([req.now.lines[0].uci] if req.now and req.now.lines else [])))
        out["review"] = row
    if req.look and req.now and result is None:
        an = _given(board, req.now, counts)
        threat, passed = None, coach.pass_turn(board) if req.threat else None
        if passed:
            m = next((m for m in generate_legal_moves(passed) if m.uci() == req.threat.uci), None)
            threat = coach.threat_words(passed, m, req.threat.score) if m else None
        look = coach.look(board, an, threat=threat)
        look["lesson"] = coach.lesson(board, req.opening, keys)
        if req.rating:
            r, p = _people(req.rating, boards, from_start)
            look["people"] = {"rating": r, "best": round(p.get(look["best"], 0), 3)}
        out["look"] = look
    return out


class ExplainRequest(Position):
    before: Thought                      # the position before the last move, best lines first
    now: Thought | None = None           # after it; None if the game is over
    taken: Thought | None = None         # after the offered piece was taken with `want`
    threat: Line | None = None           # the mover's next move if the other side passed
    replies: Thought | None = None       # as in WordsRequest
    tricky: bool = False
    rating: int | None = Field(default=None, ge=1100, le=1900)


@app.post("/api/coach/explain")
def coach_explain(req: ExplainRequest):
    """Why the last move got its label: a few sentences, the lines that prove it, the pattern."""
    if not req.moves:
        raise HTTPException(400, "There is no move to explain.")
    row = coach_words(WordsRequest(fen=req.fen, moves=req.moves, before=req.before, now=req.now, rating=req.rating, replies=req.replies, tricky=req.tricky, mine=False))["review"]
    boards = []
    board, _, counts = _replay(req, None, boards)
    was = boards[-2]
    move = next(m for m in generate_legal_moves(was) if m.uci() == req.moves[-1].lower())
    after = _given(board, req.now, counts) if req.now and req.now.lines else None
    threat = (req.threat.uci, req.threat.score) if req.threat else None
    back = len(req.moves) > 1 and req.moves[-2][2:4] == req.moves[-1][2:4] and boards[-3].piece_at(move.to_sq) != '.'
    out = explain(was, move, row, _given(was, req.before, {}), after, None, threat, back)
    if out["want"] and req.taken and req.taken.lines:
        b = board.copy()
        b.make_move(next(m for m in generate_legal_moves(board) if m.uci() == out["want"]))
        out = explain(was, move, row, _given(was, req.before, {}), after, _given(b, req.taken, {}), threat, back)
    if row.get("tricky"):
        legal = generate_legal_moves(board)
        fell = next((x for x in req.replies.lines if to_san(board, next(m for m in legal if m.uci() == x.uci), legal) == row["tricky"]["bait"]), None)
        if fell:
            out["lines"] = [x for x in (bait_line(board, fell.pv or [fell.uci], -fell.score, was.side_to_move, row["tricky"]["bait"]),) if x] + out["lines"][:2]
    return {"row": row, **out}


# --------------------------------------------------------------------- Maia
class MaiaRequest(Position):
    rating: int = Field(default=1500, ge=1100, le=1900)
    loose: float = Field(default=1.0, ge=0.1, le=4)              # above 1: plays more erratically
    opening: str | None = Field(default=None, max_length=120)
    variations: bool = True
    people: bool = False                 # in a lesson: answer as people really do, not as the book does
    met: dict[str, int] = Field(default_factory=dict, max_length=40)


@app.post("/api/maia/move")
def maia_move(req: MaiaRequest):
    """The move a person of this rating might play, and how hard the choice was."""
    if req.rating not in maia.RATINGS:
        raise HTTPException(400, "Unknown rating.")
    trail, boards = [], []
    board, sans, counts = _replay(req, trail, boards)
    if game_result(board, counts) is not None:
        raise HTTPException(409, "The game is already over.")
    move, options = _lesson_reply(req, board, trail) if req.opening else (None, [])
    if move and req.people and openings.human_may_stray(board, req.opening, [k for _, k in trail]):
        move = None
    uci, p = maia.choose(req.rating, boards, random, req.fen == START_FEN, req.loose)
    # the moves such a person would consider; the page may strike out the blunders among them.
    # Empty when an opening lesson has already decided the move.
    considered = [] if move else ([[u, round(v, 4)] for u, v in p.items() if v >= 0.02][:8] or [[uci, 1.0]])
    if move is None:
        move = next(m for m in generate_legal_moves(board) if m.uci() == uci)
    SEARCHES.labels(f"maia-{req.rating}").inc()
    # 0 = everybody plays this, 1 = no idea: the page lets the opponent think accordingly
    doubt = -sum(v * math.log(v) for v in p.values() if v > 0) / math.log(12)
    return {"move": move.uci(), "move_san": to_san(board, move, generate_legal_moves(board)),
            "doubt": round(min(1.0, doubt), 3), "options": options, "considered": considered}


class PeopleRequest(Position):
    rating: int = Field(default=1500, ge=1100, le=1900)
    tries: list[list[str]] = Field(max_length=16)        # moves to add to the position; [] is the position itself


@app.post("/api/maia/replies")
def maia_replies(req: PeopleRequest):
    """What people of this rating play after each try: [[uci, san, share], ...], the usual ones first."""
    if req.rating not in maia.RATINGS:
        raise HTTPException(400, "Unknown rating.")
    out = []
    for extra in req.tries:
        if len(extra) > 4:
            raise HTTPException(400, "Four moves ahead at most.")
        boards = []
        board, _, counts = _replay(Position(fen=req.fen, moves=req.moves + extra), None, boards)
        if game_result(board, counts) is not None:
            out.append([])
            continue
        legal = generate_legal_moves(board)
        by = {m.uci(): m for m in legal}
        p = maia.predict(req.rating, boards, req.fen == START_FEN)
        out.append([[u, to_san(board, by[u], legal), round(v, 4)] for u, v in p.items() if v >= 0.03][:8])
    return {"replies": out}


@app.post("/api/maia/style")
def maia_style(req: Position):
    """Does each side choose moves more like a 1900 or like an 1100? {white, black}: the average of
    log(P at 1900 / P at 1100) over its moves, or None without any choice to look at."""
    boards = []
    _replay(req, None, boards)
    told = {"white": [], "black": []}
    for i, uci in enumerate(req.moves):
        past = boards[max(0, i - 7):i + 1]
        low, high = (maia.predict(r, past, req.fen == START_FEN) for r in (1100, 1900))
        if len(low) > 1:
            u = uci.lower()
            told[boards[i].side_to_move].append(math.log(max(1e-4, high[u]) / max(1e-4, low[u])))
    return {side: round(sum(v) / len(v), 4) if v else None for side, v in told.items()}


# --------------------------------------------------------------------- Zero
_ZERO_DIR = os.path.join(ROOT, "zero", "generations")
_zero_nets = {}


def _zero_history():
    try:
        with open(os.path.join(_ZERO_DIR, "history.json")) as f:
            return [g for g in json.load(f) if os.path.isfile(os.path.join(_ZERO_DIR, f"gen_{g['gen']:04d}.npz"))]
    except (OSError, ValueError):
        return []


@app.get("/api/zero")
def zero_info():
    """The self-taught player: its saved generations and how each one measured up."""
    return {"generations": _zero_history()}


@app.get("/api/zero/weights")
def zero_weights(gen: int | None = None):
    """One version's network as plain 32-bit numbers, in the order zero/fast/core.h keeps them,
    for the player that runs in the browser."""
    history = _zero_history()
    gens = [g["gen"] for g in history]
    if gen is None:
        gen = next((g["gen"] for g in reversed(history) if g.get("best", True)), gens[-1] if gens else None)
    if gen not in gens:
        raise HTTPException(404, "That version of Zero is not saved.")
    import numpy as np
    from zero.net import Net
    p = Net.load(os.path.join(_ZERO_DIR, f"gen_{gen:04d}.npz")).p
    parts = (p["E"], p["b1"], p["W"].T, p["b2"], p["P"].T, p["bp"], p["V"], p["bv"])
    return Response(b"".join(np.ascontiguousarray(x, np.float32).tobytes() for x in parts), media_type="application/octet-stream",
                    headers={"Cache-Control": "no-cache"})


class ZeroRequest(Position):
    opening: str | None = Field(default=None, max_length=120)     # opening the player is learning
    variations: bool = True
    met: dict[str, int] = Field(default_factory=dict, max_length=40)
    gen: int | None = Field(default=None, ge=0, le=99999)
    sims: int = Field(default=1600, ge=10, le=4000)
    vary: bool = False


@app.post("/api/zero/move")
def zero_move(req: ZeroRequest):
    history = _zero_history()
    if not history:
        raise HTTPException(503, "Zero has not been trained yet. Run: python -m zero.train --minutes 60")
    gens = [g["gen"] for g in history]
    gen = next((g["gen"] for g in reversed(history) if g.get("best", True)), gens[-1]) if req.gen is None else req.gen
    if gen not in gens:
        raise HTTPException(400, "That generation is not saved.")
    board, sans, counts = _replay(req)
    if game_result(board, counts) is not None:
        raise HTTPException(409, "The game is already over.")
    if req.opening:                   # Zero knows no openings, so in a lesson it is handed theory
        trail = []
        _replay(req, trail)
        move, options = _lesson_reply(req, board, trail)
        if move:
            san = to_san(board, move, generate_legal_moves(board))
            board.make_move(move)
            counts[board.hash] = counts.get(board.hash, 0) + 1
            return {**_describe(board, sans + [san], counts), "move": move.uci(), "move_san": san, "gen": gen,
                    "value": 0.0, "considered": [], "options": options, "ms": 0}
    import numpy as np
    from zero.mcts import think
    from zero.net import Net
    started = time.time()
    with _engine():
        if gen not in _zero_nets:
            if len(_zero_nets) >= 6:
                _zero_nets.pop(next(iter(_zero_nets)))
            _zero_nets[gen] = Net.load(os.path.join(_ZERO_DIR, f"gen_{gen:04d}.npz"))
        vary = req.vary and len(req.moves) < 16
        move, info = think(_zero_nets[gen], board, counts, req.sims, np.random.default_rng(), 0.8 if vary else 0.0)
        if req.opening and board.fullmove_number <= 20:
            # In a lesson the reply must be worth learning from: Zero chooses, but only among
            # moves the main engine finds sound.
            sound = bots.sound_moves(board, counts)
            if sound and move.uci() not in sound:
                best = max(sound, key=lambda u: (info["shares"].get(u, 0), sound[u]))
                move = next(m for m in generate_legal_moves(board) if m.uci() == best)
    legal = generate_legal_moves(board)
    san = to_san(board, move, legal)
    considered = [{"uci": m.uci(), "san": to_san(board, m, legal), "share": round(p, 3)} for m, p in info["considered"]]
    value = info["value"] if board.side_to_move == "white" else -info["value"]
    board.make_move(move)
    counts[board.hash] = counts.get(board.hash, 0) + 1
    out = _describe(board, sans + [san], counts)
    out.update({"move": move.uci(), "move_san": san, "gen": gen, "value": round(value, 3),
                "considered": considered, "ms": int((time.time() - started) * 1000)})
    return out


# ---- training Zero from the page. The trainer is a separate program (zero/train.py), so
# it uses other CPU cores and a crash there cannot take the game down.
_TRAIN_DIR = os.path.join(ROOT, "zero", "state")
_trainer = None
_stopping = False
STOP_GRACE_S = 8
_trainer_lock = threading.Lock()
_LOCAL = {"localhost", "127.0.0.1", "::1", "testclient", "testserver"}


def _host(value):
    """The host name in a Host or Origin header, without scheme or port."""
    value = value.split("://")[-1]
    return value[1:].split("]")[0] if value.startswith("[") else value.split(":")[0]


def _may_train(request):
    """Training keeps every core busy for as long as asked, so only the person at this
    computer may start it: never a visitor of a hosted copy (the Docker image sets
    ZERO_TRAINING=0), nor another web site open in the same browser."""
    if os.environ.get("ZERO_TRAINING", "1") == "0" or not request.client or request.client.host not in _LOCAL:
        return False
    origin = request.headers.get("origin")
    return _host(request.headers.get("host", "")) in _LOCAL and (origin is None or _host(origin) in _LOCAL)


def _read_json(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _training_state():
    status = _read_json(os.path.join(_TRAIN_DIR, "status.json"))
    mine = _trainer is not None and _trainer.poll() is None
    busy = bool(status) and status["phase"] not in ("done", "stopped", "failed")
    # started from train_zero.bat instead: believe it while its files keep changing
    fresh = 0.0
    if busy and not mine and os.path.isdir(_TRAIN_DIR):
        fresh = max((e.stat().st_mtime for e in os.scandir(_TRAIN_DIR) if e.name.endswith(".json")), default=0)
    outside = busy and not mine and _trainer is None and time.time() - fresh < 90
    if busy and not mine and not outside:
        status["phase"] = "failed" if _trainer is not None and _trainer.returncode and not _stopping else "stopped"
    return status, mine, outside


@app.get("/api/zero/training")
def zero_training(request: Request):
    """What the trainer is doing and the games it is playing right now."""
    status, mine, outside = _training_state()
    out = {"allowed": _may_train(request), "running": mine or outside, "outside": outside, "status": status,
           "done": 0, "of": 0, "games": [], "finished": []}
    if (mine or outside) and os.path.isdir(_TRAIN_DIR):
        live = [_read_json(os.path.join(_TRAIN_DIR, n)) for n in sorted(os.listdir(_TRAIN_DIR)) if n.startswith("live_") and n.endswith(".json")]
        live = [w for w in live if w]
        newest = max((w["round"] for w in live), default=0)
        live = [w for w in live if w["round"] == newest]
        out["done"], out["of"] = sum(w["done"] for w in live), sum(w["of"] for w in live)
        # take games from each worker in turn, so the page shows six whatever the core count
        lanes = [w["games"] for w in live]
        out["games"] = [lane[i] for i in range(6) for lane in lanes if i < len(lane)][:6]
        out["finished"] = [g for w in live for g in w["finished"]][-12:]
    return out


def _touch():
    try:
        with open(os.path.join(_TRAIN_DIR, "app_alive"), "w"):
            pass
    except OSError:
        pass


def _keep_alive(proc):
    """The trainer stops by itself once these touches stop, i.e. when this server is gone."""
    while proc.poll() is None:
        _touch()
        time.sleep(2)


def _kill_tree(proc):
    """End the trainer and all its workers, whatever state they are in."""
    if proc.poll() is not None:
        return
    try:
        if os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], stdin=subprocess.DEVNULL,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
        else:
            os.killpg(proc.pid, signal.SIGKILL)
    except (OSError, subprocess.SubprocessError):
        proc.kill()


def _stop_for_sure(proc):
    """Ask first, so it can finish cleanly. If it does not answer, end it: finished rounds
    are already on disk and files are swapped in whole, so nothing is damaged."""
    try:
        proc.wait(STOP_GRACE_S)
    except subprocess.TimeoutExpired:
        _kill_tree(proc)


class TrainRequest(BaseModel):
    minutes: int = Field(default=30, ge=1, le=720)


@app.post("/api/zero/training/start")
def zero_training_start(req: TrainRequest, request: Request):
    global _trainer, _stopping
    if not _may_train(request):
        raise HTTPException(403, "Zero can only be trained on the computer that runs the engine.")
    with _trainer_lock:
        _, mine, outside = _training_state()
        if mine or outside:
            raise HTTPException(409, "Zero is already training.")
        os.makedirs(_TRAIN_DIR, exist_ok=True)
        status = os.path.join(_TRAIN_DIR, "status.json")
        with open(status, "w") as f:
            json.dump({"phase": "starting", "started": time.time(), "ends": time.time() + req.minutes * 60,
                       "gen": None, "games": None, "rounds": 0, "last": None}, f)
        workers = max(1, min(8, (os.cpu_count() or 2) - 1))
        extra = {"creationflags": subprocess.BELOW_NORMAL_PRIORITY_CLASS} if os.name == "nt" else {"start_new_session": True}
        _touch()
        _stopping = False
        with open(os.path.join(_TRAIN_DIR, "train.log"), "w") as log:
            _trainer = subprocess.Popen(
                [sys.executable, "-m", "zero.train", "--from-app", "--minutes", str(req.minutes), "--workers", str(workers)],
                cwd=ROOT, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, **extra)
        threading.Thread(target=_keep_alive, args=(_trainer,), daemon=True).start()
    return {"ok": True}


class StopRequest(BaseModel):
    pass


@app.post("/api/zero/training/stop")
def zero_training_stop(req: StopRequest, request: Request):
    """Ask it to finish. Everything up to the last completed round is already saved."""
    if not _may_train(request):
        raise HTTPException(403, "Zero can only be trained on the computer that runs the engine.")
    global _stopping
    os.makedirs(_TRAIN_DIR, exist_ok=True)
    open(os.path.join(_TRAIN_DIR, "stop"), "w").close()
    if _trainer is not None and _trainer.poll() is None and not _stopping:
        _stopping = True
        threading.Thread(target=_stop_for_sure, args=(_trainer,), daemon=True).start()
    return {"ok": True}


class AnalyseRequest(Position):
    movetime_ms: int = Field(default=400, ge=50, le=MAX_MOVETIME_MS)
    max_depth: int = Field(default=12, ge=1, le=30)
    pv_length: int = Field(default=8, ge=0, le=20)


@app.post("/api/analyse")
def analyse(req: AnalyseRequest):
    """Evaluate one position: score (White's point of view, centipawns), best move and
    best line. Game Review calls this once per position of a finished game; the
    analysis board calls it for whatever position is on the board."""
    board, sans, counts = _replay(req)
    result = game_result(board, counts)
    if result is not None:
        cp = 0
        if result == CHECKMATE:
            cp = -CHECKMATE_SCORE if board.side_to_move == "white" else CHECKMATE_SCORE
        return {"fen": board.to_fen(), "score_cp": cp, "mate": result == CHECKMATE, "best": None,
                "best_san": None, "pv": [], "pv_san": [], "depth": 0, "nodes": 0, "ms": 0, "result": result}

    with _engine():
        started = time.time()
        an = coach.Analysis(board, req.movetime_ms / 1000.0, req.max_depth, seen=counts)
        elapsed = time.time() - started
    line = [(m.uci(), n) for m, n in an.pv[:req.pv_length]]
    white_cp = an.score if board.side_to_move == "white" else -an.score
    return {
        "fen": board.to_fen(),
        "score_cp": white_cp,
        "mate": abs(an.score) >= MATE_THRESHOLD,
        "best": an.best.uci() if an.best else None,
        "best_san": an.pv[0][1] if an.pv else None,
        "why": coach.sentence(board, an.best, an.pv[0][1], limit=3) if an.pv else None,
        "pv": [u for u, _ in line],
        "pv_san": [n for _, n in line],
        "depth": an.depth,
        "nodes": an.nodes,
        "ms": int(elapsed * 1000),
        "result": None,
    }


class SanRequest(BaseModel):
    fen: str = Field(default=START_FEN, max_length=100)
    san: list[str] = Field(default_factory=list, max_length=MAX_MOVES)


@app.post("/api/san-to-uci")
def san_to_uci(req: SanRequest):
    """Turn a pasted game (SAN moves, e.g. from a PGN) into the UCI moves the rest of the API uses."""
    try:
        board = Board.from_fen(req.fen)
    except Exception:
        raise HTTPException(400, "That position (FEN) is not valid.")
    out = []
    for i, san in enumerate(req.san):
        legal = generate_legal_moves(board)
        clean = san.strip().rstrip("+#!?")
        match = next((m for m in legal if to_san(board, m, legal).rstrip("+#") == clean), None)
        if match is None:
            raise HTTPException(400, f"Move {i // 2 + 1}{'.' if i % 2 == 0 else '...'} {san[:10]} is not legal here.")
        out.append(match.uci())
        board.make_move(match)
    return {"moves": out}


# --------------------------------------------------------------------- training sets
# Made by tools/build_training.py from Lichess puzzles (CC0) and Tal's games.
_TRAIN = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "engine", "data", "train")


@functools.lru_cache(maxsize=None)
def _training_set(name):
    with open(os.path.join(_TRAIN, name + ".json"), encoding="utf-8") as f:
        return json.load(f)


def _trap_rating(tempting):
    return int(min(1900, 1000 + (tempting - 0.06) * 2000))       # the more people fall for it, the harder it is


@functools.lru_cache(maxsize=None)
def _pool(name):
    """[(rating, item as the page gets it)], easiest first."""
    if name == "puzzles":
        rows = _training_set("puzzles")
    else:
        rows = _training_set("sacrifices")
    out = [(r, {"id": i, "kind": "line", "fen": fen, "moves": moves.split(), "rating": r, "phase": next((t for t in tags.split() if t in ("opening", "middlegame", "endgame")), None)})
           for i, fen, moves, r, tags in rows]
    if name == "tal":
        for i, fen, trap, best, line, tempting, _, _ in _training_set("traps"):
            r = _trap_rating(tempting)
            out.append((r, {"id": i, "kind": "trap", "fen": fen, "trap": trap, "best": best, "moves": line.split(), "rating": r}))
    return sorted(out, key=lambda x: x[0])


class NextPuzzle(BaseModel):
    set: str = Field(pattern="^(puzzles|tal)$")
    rating: int = Field(default=1200, ge=100, le=3500)
    seen: list[str] = Field(default_factory=list, max_length=2000)
    deep: int | None = Field(default=None, ge=2, le=6)               # only lines with this many moves of yours
    kind: str | None = Field(default=None, pattern="^(line|trap)$")
    phase: str | None = Field(default=None, pattern="^(opening|middlegame|endgame)$")


@app.post("/api/train/next")
def next_puzzle(req: NextPuzzle):
    """A position near your rating that you have not seen. In the Tal set, one in three is a trap."""
    seen = set(req.seen)
    every = _pool(req.set)
    if req.phase:
        every = [x for x in every if x[1].get("phase") == req.phase] or every
    if req.deep:
        every = [x for x in every if x[1]["kind"] == "line" and len(x[1]["moves"]) // 2 == req.deep] or every
    pool = [x for x in every if x[1]["id"] not in seen] or every
    if req.set == "tal" and not req.deep:
        kind = req.kind or ("trap" if random.random() < 0.36 else "line")
        pool = [x for x in pool if x[1]["kind"] == kind] or pool
    near = sorted(pool, key=lambda x: abs(x[0] - req.rating))[:40]
    return random.choice(near)[1]


@app.get("/api/train/tal")
def tal_games():
    return {"games": _training_set("tal")}


class EndgameRequest(BaseModel):
    kind: str | None = Field(default=None, pattern="^(q|r|bb|bn|nn)$")     # a new position of this kind
    fen: str | None = Field(default=None, max_length=100)                  # or: the position now, White or Black to move
    near: int | None = Field(default=None, ge=2, le=40)


@app.post("/api/endgame")
def endgame(req: EndgameRequest):
    """A basic checkmate to practise. With Black to move, the lone king answers as well as possible."""
    if req.fen is None:
        if req.kind is None:
            raise HTTPException(400, "Which endgame?")
        return {"reply": None, "over": None, **endgames.status(endgames.start(req.kind, near=req.near))}
    try:
        board = Board.from_fen(req.fen)
    except ValueError:
        raise HTTPException(400, "That position cannot be read.")
    if endgames.squares(board) is None:
        raise HTTPException(400, "That is not one of the basic endgames.")
    reply, end = None, endgames.over(board)
    if end is None and board.side_to_move != WHITE:
        m = endgames.defend(board)
        reply = m.uci()
        board.make_move(m)
        end = endgames.over(board)
    if end:
        return {"reply": reply, "over": end, "fen": board.to_fen(), "mate_in": None, "best": [], "step": None, "text": None}
    return {"reply": reply, "over": None, **endgames.status(board)}


class RookRequest(BaseModel):
    fen: str = Field(max_length=100)
    test: bool = False               # also: the move that is hardest to answer


@app.post("/api/rook-endgame")
def rook_endgame(req: RookRequest):
    """Rook and pawn against rook, exactly: who wins, and the moves that keep it so. `known` is False for anything else."""
    try:
        board = Board.from_fen(req.fen)
        known = rookpawn.known(board)
    except (ValueError, KeyError, IndexError):
        raise HTTPException(400, "That position cannot be read.")
    if not known:
        return {"known": False}
    won, keep = rookpawn.choices(board)
    return {"known": True, "won": won, "strong": rookpawn.strong(board), "keep": [m.uci() for m in keep],
            "test": rookpawn.hardest(board, keep).uci() if req.test and keep else None}


@functools.lru_cache(maxsize=1)
def _lessons():
    out = []
    for x in endgame_lessons.LESSONS:
        req = SanRequest(fen=x["fen"], san=[m for m, _ in x["demo"]])
        out.append({**{k: x[k] for k in ("id", "name", "side", "goal", "fen", "idea", "marks")},
                    "moves": san_to_uci(req)["moves"], "sans": [m for m, _ in x["demo"]], "words": [w for _, w in x["demo"]]})
    return out


@app.get("/api/endgame-lessons")
def endgame_lesson_list():
    return {"lessons": _lessons(), "practice": {k: len(v) for k, v in _practice().items()}}


@functools.lru_cache(maxsize=1)
def _practice():
    """Positions from real games that the players could not finish, hold or save. Made by tools/build_practice.py."""
    sets = {}
    for id_, kind, goal, fen, elo in _training_set("practice"):
        name = "save" if kind == "save" else ("win" if goal == "win" else "hold")
        sets.setdefault(name, []).append({"id": id_, "goal": goal, "fen": fen, "rating": elo, "rook": kind == "rook"})
    return sets


class PracticeRequest(BaseModel):
    set: str = Field(pattern="^(win|hold|save)$")
    seen: list[str] = Field(default_factory=list, max_length=500)
    rating: int = Field(default=1300, ge=100, le=3500)
    rook: bool = False


@app.post("/api/endgame-practice")
def endgame_practice(req: PracticeRequest):
    pool = [x for x in _practice()[req.set] if x["rook"] or not req.rook] or _practice()[req.set]
    fresh = [x for x in pool if x["id"] not in set(req.seen)] or pool
    first = [x for x in fresh if x["rating"] == 0]              # the three from the video come first
    return first[0] if first else random.choice(sorted(fresh, key=lambda x: abs(x["rating"] - req.rating))[:12])


# Read the opening theory while the first page loads, so the first move is not slow.
threading.Thread(target=openings.theory, daemon=True).start()

# The built React app, if it has been built (Docker does this).
_DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend", "dist")
if os.path.isdir(_DIST):
    app.mount("/assets", StaticFiles(directory=os.path.join(_DIST, "assets")), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404)
        candidate = os.path.join(_DIST, path)
        if path and os.path.isfile(candidate) and os.path.abspath(candidate).startswith(os.path.abspath(_DIST)):
            return FileResponse(candidate)
        return FileResponse(os.path.join(_DIST, "index.html"))
