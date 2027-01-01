"""
The coach: turns what the engine calculates into words.

Nothing here is a language model. Every sentence is built from something measured on
the board (a capture that wins material, a fork, a piece aimed at the king) or from the
search (how much a move costs, the line that punishes it). So the coach can be brief or
even dull, but it does not invent variations.

Its taste is attacking, in the spirit of the great sacrificers: it asks who is joining
the attack and points out sacrifices. Its judgement is not: a piece given away for
nothing is called exactly that.
"""
import math
from types import SimpleNamespace

from engine import openings
from engine.board import WHITE, square_to_uci
from engine.evaluate import evaluate
from engine.movegen import generate_legal_moves, in_check
from engine.notation import to_san
from engine.rules import CHECKMATE, game_result
from engine.search import MATE_THRESHOLD, Search
from engine.tactics import (NAME, VALUE, attackers, attacks_from, best_capture, capture_gain, captured_value,
                            exchange, king_attack, other, side_of, threat_if_passed)

SACRIFICE = 110            # centipawns offered before we call it a sacrifice: more than a pawn
MIN_DEPTH = 4
VERSION = 3                # goes up when the judging changes, so saved reviews are made again
GOOD_THEORY = "good theory"
ONLY_MOVE = 12             # win chance the second-best move must lose for the best one to be "great"
TRICKY = 0.6               # this share of human replies must go wrong for a move to be "tricky"
WRONG = 8                  # win chance a reply must throw away to count as going wrong
LABEL_LIMITS = [("best", 0.4), ("excellent", 2), ("good", 5), ("inaccuracy", 10), ("mistake", 20), ("blunder", 1e9)]


def win_chance(cp):
    """0..100. The logistic curve Lichess publishes; beyond ten pawns the game is decided."""
    c = max(-1000, min(1000, cp))
    return 100 / (1 + math.exp(-0.00368208 * c))


def label_for(loss):
    return next(k for k, lim in LABEL_LIMITS if loss <= lim)


# ------------------------------------------------------------------ analysis
class Analysis:
    """A finished search of one position, kept so a move from it can be judged fairly."""

    def __init__(self, board, movetime=0.8, max_depth=12, search=None, seen=None):
        self.board = board.copy()
        self.search = search or Search()
        self.best, self.info = self.search.find_best_move(board, movetime, max_depth, seen=seen)
        self.scores = dict(self.search.scores_by_depth)
        # In a sharp position the time can run out after two or three moves of depth, which
        # is too shallow to advise anyone on. Take longer rather than give bad advice.
        if (self.best and not self.info.get("forced") and movetime >= 0.4 and max_depth >= MIN_DEPTH
                and max(self.scores, default=0) < MIN_DEPTH and abs(self.scores.get(max(self.scores, default=0), 0)) < MATE_THRESHOLD
                and not self.search.stop_requested):
            self.best, self.info = self.search.find_best_move(board, movetime * 3, max_depth)
            self.scores = dict(self.search.scores_by_depth)
        self.depth = max(self.scores) if self.scores else 1
        self.score = self.scores.get(self.depth, 0)
        self.nodes = self.info.get("nodes", 0)
        if self.info.get("forced"):
            self.score, self.depth = self.search.score_move(board, self.best, 5, movetime)
            self.scores = {self.depth: self.score}
        self.pv = line_from(self.search, board, self.best, 8) if self.best else []

    def judge(self, move, movetime=0.8):
        """(score of `move`, score of the best move) for the mover, at equal depth."""
        if move == self.best:
            return self.score, self.score
        score, d = self.search.score_move(self.board, move, self.depth, movetime)
        return score, max(self.scores.get(d, self.score), score)


    def deeper(self, movetime):
        return Analysis(self.board, movetime, 14, self.search, self.search.seen)

    def score_of(self, move, movetime):
        """Score of one more move at full depth, or None if there was no time for that."""
        score, d = self.search.score_move(self.board, move, self.depth, movetime)
        return score if d >= self.depth else None


class Given:
    """The same shape as Analysis, filled in by a stronger engine: Stockfish, running in the
    player's browser. `lines` are its best moves, [(uci, score for the mover, [uci, ...])].
    The coach's words are built from it exactly as from our own search."""

    def __init__(self, board, lines, depth, seen=None):
        self.board, self.depth = board.copy(), depth
        self.search = SimpleNamespace(tt={}, seen=seen or {})
        self.pv, self.scores, self.replies = [], {}, {}
        for uci, score, pv in lines:
            line = self._line(pv or [uci])
            if line and line[0][0].uci() == uci:
                self.scores[uci] = score
                self.replies[uci] = line
        if not self.scores:
            raise ValueError("no legal move in the analysis")
        first = next(iter(self.scores))
        self.pv, self.score = self.replies[first], self.scores[first]
        self.best = self.pv[0][0]
        self.second = max((s for u, s in self.scores.items() if u != first), default=None)
        for line in self.replies.values():
            self._remember(line)

    def _line(self, ucis):
        b, out = self.board.copy(), []
        for u in ucis[:14]:
            legal = generate_legal_moves(b)
            m = next((x for x in legal if x.uci() == u), None)
            if m is None:
                break
            out.append((m, to_san(b, m, legal)))
            b.make_move(m)
        return out

    def _remember(self, line):
        b = self.board.copy()
        for i, (m, _) in enumerate(line[:-1]):
            b.make_move(m)
            self.search.tt.setdefault(b.hash, {"move": line[i + 1][0]})

    def played(self, move, score, reply=None):
        """What the engine thought after `move` was on the board."""
        self.scores.setdefault(move.uci(), score)
        if reply:
            self._remember(self._line([move.uci(), reply]))

    def judge(self, move, movetime=0):
        s = self.scores.get(move.uci(), self.score)
        return s, max(s, self.score)

    def deeper(self, movetime):
        return self

    def score_of(self, move, movetime):
        return self.scores.get(move.uci())


def line_from(search, board, first, limit):
    """Best line: the first move, then each next move from the transposition table."""
    b, line, move, seen = board.copy(), [], first, set()
    while move is not None and len(line) < limit and b.hash not in seen:
        seen.add(b.hash)
        legal = generate_legal_moves(b)
        match = next((m for m in legal if m == move), None)
        if match is None:
            break
        line.append((match, to_san(b, match, legal)))
        b.make_move(match)
        entry = search.tt.get(b.hash)
        move = entry.get("move") if entry else None
    return line


# ------------------------------------------------------------------ words
def _name(board, sq):
    return NAME[board.piece_at(sq).upper()]


def _join(parts):
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def material_word(cp):
    """Centipawns of material as a noun. Rounded to the nearest piece on purpose."""
    if cp >= 850:
        return "the queen"
    if cp >= 450:
        return "a rook"
    if cp >= 280:
        return "a piece"
    if cp >= 190:
        return "a piece for a pawn"
    if cp >= 110:
        return "material"
    return "a pawn"


def _pawns(cp):
    return f"{abs(cp) / 100:.1f}"


def reasons(board, move, whose="your"):
    """What this move does, most important first. Verb phrases: "wins a knight"."""
    side, foe = board.side_to_move, other(board.side_to_move)
    piece = _name(board, move.from_sq)
    cap = captured_value(board, move)
    gain = capture_gain(board, move) if cap else 0
    before_threat, before_move = threat_if_passed(board)
    before_attack = king_attack(board, side)
    before_guard = move.from_sq in before_attack["attackers"]
    victim = _name(board, move.to_sq) if board.piece_at(move.to_sq) != '.' else "pawn"
    after = board.copy()
    after.make_move(move)
    result = game_result(after)
    if result == CHECKMATE:
        return ["is checkmate"]
    out = []
    if move.promotion:
        out.append(f"makes a new {NAME[move.promotion.upper()]}")
    if cap:
        if gain >= 80:
            free = not attackers(after.grid, move.to_sq, foe)
            out.append(f"takes the {victim} on {square_to_uci(move.to_sq)}" + (" for free" if free else "" if gain >= 0.6 * cap else f" and wins {material_word(gain)}"))
        elif gain > -80:
            out.append(f"trades {whose} {piece} for the {victim}" if piece != victim else f"trades {piece}s")
        else:
            out.append(f"gives {whose} {piece} for the {victim}")
    if in_check(after):
        out.append("gives check")
    # fork: the moved piece hits two things worth taking, and cannot simply be captured
    lose, _ = best_capture(after)
    targets = []
    for sq in attacks_from(after.grid, *move.to_sq):
        p = after.piece_at(sq)
        if side_of(p) == foe and p.upper() != 'P':
            if p.upper() == 'K' or VALUE[p.upper()] > VALUE[after.piece_at(move.to_sq).upper()] or not attackers(after.grid, sq, foe):
                targets.append((VALUE[p.upper()], sq))
    targets.sort(reverse=True)
    if len(targets) >= 2 and lose < 100:
        out.append("forks the " + _join([f"{_name(after, sq)} on {square_to_uci(sq)}" for _, sq in targets[:2]]))
    elif len(targets) == 1 and lose < 100 and targets[0][0] < 10000 and not cap:
        out.append(f"attacks the {_name(after, targets[0][1])} on {square_to_uci(targets[0][1])}")
    if before_threat >= 100 and before_move is not None and not cap:
        if lose < before_threat - 80:
            sq = before_move.to_sq
            out.append(f"moves {whose} {piece} out of danger" if sq == move.from_sq else f"protects {whose} {_name(board, sq)} on {square_to_uci(sq)}")
    if piece == "king" and abs(move.to_sq[1] - move.from_sq[1]) == 2:
        out.append("gets the king safe and brings a rook into play")
    now = king_attack(after, side)
    if piece not in ("king", "pawn") and move.to_sq in now["attackers"] and not before_guard:
        out.append(f"brings {whose} {piece} into the attack on the king")
    home = 7 if side == WHITE else 0
    if piece in ("knight", "bishop") and move.from_sq[0] == home and move.to_sq[0] != home:
        out.append(f"develops {whose} {piece}")
    if piece == "pawn" and not cap and board.fullmove_number <= 12 and move.to_sq[1] in (3, 4) and move.to_sq[0] in (3, 4):
        out.append("takes space in the centre")
    if piece == "rook" and not any(row[move.to_sq[1]].upper() == 'P' for row in after.grid):
        out.append("puts the rook on an open file")
    return out


def sentence(board, move, san, whose="your", limit=2):
    r = reasons(board, move, whose)
    if not r:
        return f"{san} is a quiet move that improves the position."
    return f"{san} {_join(r[:limit])}."


# ------------------------------------------------------------------ sacrifices
def offer(board, move):
    """How much material this move newly puts en prise, net of what it takes, and the
    capture that would accept it. (0, None) when nothing is offered."""
    before, _ = threat_if_passed(board)
    took = captured_value(board, move)
    after = board.copy()
    after.make_move(move)
    gain, taker = best_capture(after)
    if taker is None or gain - took < SACRIFICE:
        return 0, None
    if in_check(board) and taker.to_sq != move.from_sq:      # in check nobody can pass, so ask the square itself
        before = max(before, exchange(board.grid, taker.to_sq, other(board.side_to_move)))
    if taker.to_sq != move.to_sq and gain <= before + 100:
        # that piece was already hanging, which is neglect, not a sacrifice. But the piece that
        # moved may be on offer too, hidden behind the bigger capture.
        here = [(capture_gain(after, m), -VALUE[after.piece_at(m.from_sq).upper()], i, m) for i, m in enumerate(generate_legal_moves(after)) if m.to_sq == move.to_sq]
        gain, _, _, taker = max(here) if here else (0, 0, 0, None)
        if gain - took < SACRIFICE or capture_gain(board, move) >= 0 and took:
            return 0, None
    return gain - took, taker


def sacrifice_verdict(board, move, played, best, loss):
    """None | "sound" | "brave" | "loose". Scores are the mover's, in centipawns."""
    offered, _ = offer(board, move)
    if not offered:
        return None, 0
    if played <= -MATE_THRESHOLD:
        return "loose", offered
    if loss <= 3 and played >= -60:
        return "sound", offered
    after = board.copy()
    after.make_move(move)
    a = king_attack(after, board.side_to_move)
    pressure = len(a["attackers"]) - len(a["defenders"]) + (2 if in_check(after) else 0) + (1 if a["shield"] <= 1 else 0)
    cost = best - played
    if (a["attackers"] and cost <= 100) or (pressure >= 1 and cost <= 200) or (pressure >= 2 and cost <= offered + 60) or (pressure >= 3 and cost <= offered + 200):
        return "brave", offered
    return "loose", offered


# ------------------------------------------------------------------ judging one move
def review(board, move, analysis, movetime=0.8, book_name=None, whose="your"):
    """Everything the page shows about one played move. Scores are White's point of view."""
    legal = generate_legal_moves(board)
    san = to_san(board, move, legal)
    sign = 1 if board.side_to_move == WHITE else -1
    played, best = analysis.judge(move, movetime)
    loss = max(0.0, win_chance(best) - win_chance(played))
    if move == analysis.best or len(legal) == 1:
        loss = 0.0
    label = label_for(loss)
    if label == "best" and move != analysis.best and best - played > 15:
        label = "excellent"
    verdict, offered = sacrifice_verdict(board, move, played, best, loss)
    if offered and verdict != "sound":
        # A sacrifice pays back late, so think longer before calling one unsound.
        analysis = analysis.deeper(movetime * 2)
        played, best = analysis.judge(move, movetime * 2)
        loss = 0.0 if move == analysis.best else max(0.0, win_chance(best) - win_chance(played))
        label = label_for(loss)
        verdict, offered = sacrifice_verdict(board, move, played, best, loss)
    decided = best >= 700 and best < MATE_THRESHOLD
    if verdict == "sound" and not decided:
        label = "brilliant"
    elif verdict == "brave" and len(legal) > 1 and label not in ("best", "excellent", "good"):
        label = "brave"
    elif len(legal) == 1:
        label = "forced"
    elif label == "best" and _only_good_move(board, move, analysis, best):
        label = "great"
    elif label in ("inaccuracy", "mistake", "blunder") and _missed(best, played):
        label = "miss"
    if book_name:
        label = "book"
    best_san = analysis.pv[0][1] if analysis.pv else None
    text = _explain(board, move, san, analysis, played, best, loss, label, verdict, offered, best_san, book_name, whose, len(legal))
    return {
        "v": VERSION, "uci": move.uci(), "san": san, "white": sign == 1, "label": label,
        "loss": 0.0 if label == "book" else round(loss, 1),
        "best": analysis.best.uci() if analysis.best else None, "best_san": best_san,
        "line": [s for _, s in analysis.pv[:6]],
        "score_before": sign * best, "score_after": sign * played, "depth": analysis.depth,
        "sacrifice": verdict, "text": text,
        "best_text": sentence(board, analysis.best, best_san) if analysis.best and move != analysis.best else None,
    }


def may_be_tricky(row, played, before=False):
    """Worth asking how people would answer it? Not the computer's first choice, but not a real
    error either, in a game that is still open. `played`: the score for the side that moved."""
    if before and row["label"] == "mistake" and row["loss"] <= 14:
        return -200 <= played       # a second look differs a little: no reason to take the sign back
    return row["label"] in ("excellent", "good", "inaccuracy") and (1 if before else 2) < row["loss"] <= 10 and -170 <= played <= 500


def tricky(row, board_after, people, scores, rating):
    """Turn `row` into a tricky move if most people would answer it wrongly.

    people: {uci: share of players who would play it}; scores: {uci: centipawns for the side
    replying}, from a search of those same moves. Returns True if it was."""
    known = {u: p for u, p in people.items() if u in scores}
    if len(known) < 2 or sum(known.values()) < 0.6:
        return False
    best = max(scores.values())
    wrong = {u: p for u, p in known.items() if win_chance(best) - win_chance(scores[u]) >= WRONG}
    share = sum(wrong.values()) / sum(known.values())
    if share < TRICKY:
        return False
    legal = {m.uci(): m for m in generate_legal_moves(board_after)}
    name = lambda u: to_san(board_after, legal[u], list(legal.values()))
    bait, answer = max(wrong, key=wrong.get), max(scores, key=scores.get)
    row["label"] = "tricky"
    row["tricky"] = {"share": round(share, 2), "rating": rating, "bait": name(bait), "answer": name(answer)}
    row["text"] = (f"Not the computer's first choice, but {round(share * 100)}% of {rating}-rated players answer it wrongly, "
                   f"most often with {name(bait)}. The right answer is {name(answer)}.")
    return True


def _only_good_move(board, move, analysis, best):
    """The move was the only one that held, and not simply taking a piece back."""
    second = getattr(analysis, "second", None)
    if move != analysis.best or second is None or abs(best) >= 900:
        return False
    return win_chance(best) - win_chance(second) >= ONLY_MOVE and capture_gain(board, move) < 90


def _missed(best, played):
    """A win was there and the move let it go, without making the game worse than level."""
    if best >= MATE_THRESHOLD:
        return -80 <= played < MATE_THRESHOLD
    return best >= 200 and -80 <= played < 100


def _given(board, move):
    """What a sacrifice hands over, in words: "the queen", "a knight for a pawn"."""
    _, taker = offer(board, move)
    after = board.copy()
    after.make_move(move)
    lost = _name(after, taker.to_sq)
    text = "the queen" if lost == "queen" else f"a {lost}"
    if captured_value(board, move):
        got = _name(board, move.to_sq) if board.piece_at(move.to_sq) != '.' else "pawn"
        text += f" for a {got}"
    return text


def _punishment(board, move, analysis):
    """The reply that shows why a move is bad: (move, san, sentence)."""
    after = board.copy()
    after.make_move(move)
    legal = generate_legal_moves(after)
    if not legal:
        return None
    entry = analysis.search.tt.get(after.hash)
    reply = entry.get("move") if entry else None
    gain, grab = best_capture(after)
    if reply not in legal:
        reply = grab
    if reply is None:
        return None
    san = to_san(after, reply, legal)
    check = after.copy()
    check.make_move(reply)
    if game_result(check) == CHECKMATE:
        return f"{san} is checkmate"
    if captured_value(after, reply) and capture_gain(after, reply) >= 80:
        return f"{san} takes the {_name(after, reply.to_sq) if after.piece_at(reply.to_sq) != '.' else 'pawn'}"
    r = reasons(after, reply, "their")
    return f"{san} {r[0]}" if r else f"{san} is strong"


def _explain(board, move, san, an, played, best, loss, label, verdict, offered, best_san, book_name, whose, n_legal):
    if n_legal == 1:
        return f"{san} was the only legal move."
    if label == "book" and book_name.startswith(openings.OTHER_ORDER):
        return f"{san} is {book_name}. It leads to the same position."
    if label == "book" and book_name == GOOD_THEORY:
        return f"{sentence(board, move, san, whose)} A good move, and known theory."
    if label == "book":
        return f"{san} is a known opening move." if book_name == "opening theory" else f"{san} is a book move: {book_name}."
    ahead = board.copy()
    ahead.make_move(move)
    if ahead.hash in an.search.seen:
        if best >= 150 and played < 100:
            return f"{san} repeats the position, and three times is a draw. You are winning: {best_san} keeps the win." if whose == "your" else f"{san} repeats the position and lets the win slip."
        if best <= 30:
            return f"{san} repeats the position. That is right: a draw is the best result here."
    given = _given(board, move) if offered else ""
    if label == "brilliant":
        end = "It forces mate." if played >= MATE_THRESHOLD else "The engine takes everything and still likes the position."
        return f"{san} is brilliant. It offers {given}, and it works. {end}"
    if label == "brave":
        return (f"{san} is a brave sacrifice. It gives {given} for an attack. The engine puts it {_pawns(best - played)} pawns behind "
                f"{best_san}, so a perfect defender would hold. Few people are. Now every move must bring another piece to the king.")
    why = _punishment(board, move, an)
    if verdict == "loose" and label in ("mistake", "miss", "blunder"):
        after = board.copy()
        after.make_move(move)
        a = king_attack(after, board.side_to_move)
        n, d = len(a["attackers"]), len(a["defenders"])
        verdict_text = (f"That gives {given}, but the attack is too small: {n} attacking, {d} defending."
                        if n else f"That gives {given} with no attack behind it.")
        return f"{verdict_text} {why}." if why else verdict_text
    if label in ("best", "great", "excellent"):
        only = " Nothing else was as good." if label == "great" else ""
        return sentence(board, move, san, whose) + only
    if label == "forced":
        return sentence(board, move, san, whose)
    if label == "good":
        return f"{sentence(board, move, san, whose)} {best_san} was a little stronger."
    if played <= -MATE_THRESHOLD:
        return f"{san} lets the king be mated by force. {why}." if why else f"{san} lets the king be mated by force."
    if best >= MATE_THRESHOLD and played < MATE_THRESHOLD:
        return f"There was a forced mate, starting with {best_san}."
    head = f"{san} costs about {_pawns(best - played)} pawns"
    return f"{head}: {why}." if why else f"{head}."


# ------------------------------------------------------------------ before the move
def _threat(board, search, movetime):
    """What the opponent wants to do next, if it is worth stopping."""
    passed = pass_turn(board)
    if passed is None:
        return None
    move, info = search.find_best_move(passed, movetime, 4)
    if move is None or info.get("forced"):
        return None
    return threat_words(passed, move, info["score"])


def pass_turn(board):
    """The same position with the other side to move, or None if that is not possible."""
    if in_check(board):
        return None
    passed = board.copy()
    passed.make_null_move()
    passed._null_undo_stack.clear()
    return passed if generate_legal_moves(passed) else None


def threat_words(passed, move, score):
    now = (1 if passed.side_to_move == WHITE else -1) * evaluate(passed)
    gain = capture_gain(passed, move) if captured_value(passed, move) else 0
    mate = score >= MATE_THRESHOLD
    if not mate and gain < 90 and score - now < 170:
        return None
    san = to_san(passed, move, generate_legal_moves(passed))
    if mate:
        text = f"They threaten mate, starting with {san}."
    else:
        r = reasons(passed, move, "their")
        text = f"They want {san}: it {r[0]}." if r else f"They want {san}."
        text = text.replace("on the king", "on your king")
    return {"uci": move.uci(), "san": san, "text": text, "mate": mate}


def _find_sacrifice(board, analysis, movetime):
    """A sacrifice worth telling the player about: one that works and is as good as the
    best move. Risky ones are never announced. Being told "there is a sacrifice" and
    finding nothing is worse than silence, so a shallow look announces nothing either."""
    best = analysis.score
    if analysis.depth < 5 and best < MATE_THRESHOLD or 700 <= best < MATE_THRESHOLD:
        return None
    legal = generate_legal_moves(board)
    offers = [m for m in legal if offer(board, m)[0]]
    offers.sort(key=lambda m: m != analysis.best)
    for m in offers[:4]:
        if m != analysis.best:
            if best >= MATE_THRESHOLD:
                continue
            played = analysis.score_of(m, movetime / 2)
            if played is None or played < best - 25:       # must hold up at full depth
                continue
        else:
            played = best
        if sacrifice_verdict(board, m, played, best, 0.0)[0] == "sound":
            return {"uci": m.uci(), "san": to_san(board, m, legal), "verdict": "sound", "move": m, "score": played}
    return None


def _question(board, an, sac, threat, attack, foe):
    """One question to think about before moving. Attack first, but never past a real threat."""
    foe_name = foe.capitalize()
    if an.score >= MATE_THRESHOLD:
        return "There is a forced mate here. Look at every check, even the ones that lose material."
    if sac:
        return "There is a sacrifice here that works. Which piece would you give up to get at the king?"
    if threat and (threat["mate"] or an.score < 60):
        return "Before you attack: what does your opponent want to do next?"
    if captured_value(board, an.best) and capture_gain(board, an.best) >= 80:
        return "Something of theirs is not properly defended. Can you see it?"
    n_att, n_def = len(attack["attackers"]), len(attack["defenders"])
    if n_att >= 2 and n_att > n_def:
        return f"You have {n_att} pieces near {foe_name}'s king against {n_def} defending. How do you open a line to it?"
    home = 7 if board.side_to_move == WHITE else 0
    asleep = [sq for sq in attack["idle"] if sq[0] == home and board.piece_at(sq).upper() in "NB"]
    if asleep:
        sq = asleep[0]
        return f"Your {_name(board, sq)} on {square_to_uci(sq)} is asleep. Where would it point at {foe_name}'s king?"
    if attack["idle"]:
        sq = max(attack["idle"], key=lambda s: VALUE[board.piece_at(s).upper()] if board.piece_at(s).upper() != 'Q' else 0)
        return f"Your {_name(board, sq)} on {square_to_uci(sq)} is not in the attack yet. How can it join?"
    return "Every piece is pointing at the king. Which defender would you remove?"


def _nudge(board, an):
    b = an.best
    if an.score >= MATE_THRESHOLD:
        return "Look for a check."
    after = board.copy()
    after.make_move(b)
    if captured_value(board, b):
        return "The best move is a capture."
    if in_check(after):
        return "The best move is a check."
    threat, tm = threat_if_passed(board)
    if threat >= 100:
        return f"Your {_name(board, tm.to_sq)} on {square_to_uci(tm.to_sq)} needs attention."
    kind = _name(board, b.from_sq)
    return "A pawn move is best here." if kind == "pawn" else "Nothing to win yet. Improve one of your pieces."


def look(board, analysis, search=None, movetime=0.5, threat=None):
    """The coach's view of a position before you move: question, hints, threat, attack meter.
    With `search` it finds the opponent's threat itself; otherwise `threat` is given."""
    side, foe = board.side_to_move, other(board.side_to_move)
    attack, defence = king_attack(board, side), king_attack(board, foe)
    if search:
        threat = _threat(board, search, movetime * 0.4)
    sac = _find_sacrifice(board, analysis, movetime * 0.8)
    b = analysis.best
    san = analysis.pv[0][1]
    line = " ".join(s for _, s in analysis.pv[1:5])
    hints = [
        {"text": _nudge(board, analysis)},
        {"text": f"Move your {_name(board, b.from_sq)} on {square_to_uci(b.from_sq)}.", "square": square_to_uci(b.from_sq)},
        {"text": sentence(board, b, san, limit=3) + (f" Then {line}." if line else ""), "move": b.uci()},
    ]
    if sac:
        # the question is about the sacrifice, so the hints must lead to that very move
        m, san = sac.pop("move"), sac["san"]
        reply = line_from(analysis.search, board, m, 5)[1:]
        end = "It forces mate." if sac.pop("score") >= MATE_THRESHOLD else "You come out at least as well as with any other move."
        shown = f" If they answer {reply[0][1]}, play {reply[1][1]}." if len(reply) > 1 else ""
        hints = [
            {"text": f"The piece to give up is a {_name(board, m.from_sq)}." if _name(board, m.from_sq) != "queen" else "The piece to give up is the biggest one you have."},
            {"text": f"It is the {_name(board, m.from_sq)} on {square_to_uci(m.from_sq)}.", "square": square_to_uci(m.from_sq)},
            {"text": f"{san} offers {_given(board, m)}. {end}{shown}", "move": m.uci()},
        ]
        b = m
    names = lambda sqs: [square_to_uci(s) for s in sqs]
    return {
        "best": b.uci(), "best_san": san, "line": [s for _, s in analysis.pv[:6]],
        "score_cp": analysis.score * (1 if side == WHITE else -1), "depth": analysis.depth,
        "hints": hints,
        "question": _question(board, analysis, sac, threat, attack, foe),
        "threat": threat, "sacrifice": sac,
        "attack": {"attackers": names(attack["attackers"]), "defenders": names(attack["defenders"]), "shield": attack["shield"]},
        "defence": {"attackers": names(defence["attackers"]), "defenders": names(defence["defenders"]), "shield": defence["shield"]},
    }


def lesson(board, name, keys):
    """Where a player learning one opening stands, and the good moves here.

    stage "line":  the opening is not on the board yet; `next` are the moves towards it.
    stage "after": it was reached; `next` is what theory recommends now.
    stage "left":  the game went another way (usually the opponent's choice)."""
    if not name or not openings.course(name):
        return None
    reached = openings.course(name).reached(keys)
    line = openings.moves_in(board, name)
    attack = name.startswith(openings.romantic.PREFIX)      # this repertoire teaches its own line to the end
    if not reached and not line and not attack:            # and does not shuffle back to find it
        line = openings.replies_into(board, name)      # one more round away, by another move order
    stage = "after" if reached else "line" if line else "left"
    best = [u for u, loss in openings.sensible(board) if loss <= 12][:2]
    moves = line if stage == "line" or (attack and line) else best or line
    legal = {m.uci(): m for m in generate_legal_moves(board)}
    nxt = []
    for uci in moves:
        san = to_san(board, legal[uci], list(legal.values()))
        nxt.append({"uci": uci, "san": san, "text": sentence(board, legal[uci], san)})
    # the idea behind the opening is told once, at the move that makes it this opening
    defining = False
    for n in nxt if stage == "line" else ():
        b = board.copy()
        b.make_move(legal[n["uci"]])
        defining = defining or openings.course(name).reached([openings.key(b)])
    return {"name": name, "stage": stage, "next": nxt, "reached": reached,
            "note": openings.note_of(name, b) if defining else None}
