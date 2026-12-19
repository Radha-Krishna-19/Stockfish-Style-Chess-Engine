"""
Web API for the chess engine. Stateless: the browser sends the starting FEN and
the list of moves played, the server replays them with the engine's own rules,
and answers. All chess knowledge (legal moves, check, mate, draws, the AI) lives
in the Python engine; the browser only draws the board.

Run:  uvicorn web.server:app --port 8000
"""
import os
import sys
import threading
import time

from fastapi import FastAPI, HTTPException, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from prometheus_client import CONTENT_TYPE_LATEST, CollectorRegistry, Counter, Histogram, generate_latest
from pydantic import BaseModel, Field

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from engine.board import Board, square_to_uci  # noqa: E402
from engine.movegen import generate_legal_moves, in_check  # noqa: E402
from engine.notation import to_san  # noqa: E402
from engine.rules import game_result, winner_side  # noqa: E402
from engine.search import Search, MATE_THRESHOLD  # noqa: E402
from engine.evaluate import CHECKMATE_SCORE  # noqa: E402
from engine.rules import CHECKMATE  # noqa: E402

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


def _replay(pos: Position):
    """Returns (board, sans, hash_counts). Raises 400 on a bad FEN or illegal move."""
    try:
        board = Board.from_fen(pos.fen)
    except Exception:
        BAD.inc()
        raise HTTPException(400, "That position (FEN) is not valid.")
    sans = []
    counts = {board.hash: 1}
    for uci in pos.moves:
        legal = generate_legal_moves(board)
        match = next((m for m in legal if m.uci() == uci.lower()), None)
        if match is None:
            BAD.inc()
            raise HTTPException(400, f"Illegal move: {uci[:8]}")
        sans.append(to_san(board, match, legal))
        board.make_move(match)
        counts[board.hash] = counts.get(board.hash, 0) + 1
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
    board, sans, counts = _replay(pos)
    return _describe(board, sans, counts)


@app.post("/api/bestmove")
def bestmove(req: SearchRequest):
    level = req.level.lower()
    if level not in LEVELS:
        raise HTTPException(400, "Unknown level.")
    board, sans, counts = _replay(req)
    if game_result(board, counts) is not None:
        raise HTTPException(409, "The game is already over.")
    movetime, depth = LEVELS[level]
    if req.movetime_ms:
        movetime = min(movetime, req.movetime_ms / 1000.0)

    if not _search_lock.acquire(timeout=SEARCH_WAIT_S):
        BUSY.inc()
        raise HTTPException(503, "The engine is busy. Try again in a moment.")
    try:
        started = time.time()
        move, info = Search().find_best_move(board, time_limit_s=movetime, max_depth=depth)
        elapsed = time.time() - started
    finally:
        _search_lock.release()
    SEARCHES.labels(level).inc()
    SEARCH_SECONDS.observe(elapsed)
    if move is None:
        raise HTTPException(409, "No legal moves.")

    legal = generate_legal_moves(board)
    san = to_san(board, move, legal)
    score = info.get("score", 0)
    white_cp = score if board.side_to_move == "white" else -score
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
    })
    return out


# The built React app, if it has been built (Docker does this).
class AnalyseRequest(Position):
    movetime_ms: int = Field(default=400, ge=50, le=MAX_MOVETIME_MS)
    max_depth: int = Field(default=12, ge=1, le=30)
    pv_length: int = Field(default=8, ge=0, le=20)


def _principal_variation(search, board, first, limit):
    """Best line: the engine's chosen move, then each next move from its transposition table."""
    b = board.copy()
    line = []
    move = first
    seen = set()
    while move is not None and len(line) < limit and b.hash not in seen:
        seen.add(b.hash)
        legal = generate_legal_moves(b)
        match = next((m for m in legal if m.uci() == move.uci()), None)
        if match is None:
            break
        line.append((match.uci(), to_san(b, match, legal)))
        b.make_move(match)
        entry = search.tt.get(b.hash)
        move = entry.get("move") if entry else None
    return line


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

    if not _search_lock.acquire(timeout=SEARCH_WAIT_S):
        BUSY.inc()
        raise HTTPException(503, "The engine is busy. Try again in a moment.")
    try:
        started = time.time()
        search = Search()
        move, info = search.find_best_move(board, time_limit_s=req.movetime_ms / 1000.0, max_depth=req.max_depth)
        if info.get("forced"):
            # one legal move: the engine does not search, so score the position after it instead
            child = board.copy()
            child.make_move(move)
            if game_result(child) is None:
                _, cinfo = search.find_best_move(child, time_limit_s=req.movetime_ms / 1000.0, max_depth=req.max_depth)
                info = {**cinfo, "score": -cinfo.get("score", 0)}
        line = _principal_variation(search, board, move, req.pv_length)
        elapsed = time.time() - started
    finally:
        _search_lock.release()
    score = info.get("score", 0)
    white_cp = score if board.side_to_move == "white" else -score
    return {
        "fen": board.to_fen(),
        "score_cp": white_cp,
        "mate": abs(score) >= MATE_THRESHOLD,
        "best": move.uci() if move else None,
        "best_san": line[0][1] if line else None,
        "pv": [u for u, _ in line],
        "pv_san": [s for _, s in line],
        "depth": info.get("depth", 0),
        "nodes": info.get("nodes", 0),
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
