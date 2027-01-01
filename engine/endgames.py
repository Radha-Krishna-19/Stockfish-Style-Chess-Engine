"""
The basic checkmates, played perfectly: a king with one or two pieces against a lone king.

The tables hold the distance to mate for every position with the lone king to move; they are
made by tools/endgames.c. White is always the side that mates. From them come the best defence,
the best attack, and how many moves are left, all exact.
"""
import gzip
import os
import random

from engine.board import Board, WHITE
from engine.movegen import generate_legal_moves, in_check
from engine.rules import CHECKMATE, game_result
from engine.tactics import attackers

KINDS = {"q": "Queen", "r": "Rook", "bb": "Two bishops", "bn": "Bishop and knight", "nn": "Two knights"}
NO = 255
_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "endgames")
_TRIANGLE = {s: i for i, s in enumerate((0, 1, 2, 3, 9, 10, 11, 18, 19, 27))}       # a1 b1 c1 d1 b2 c2 d2 c3 d3 d4
_tables = {}


def _mirrors(s):
    """A square (a1 = 0, h8 = 63) in the eight mirror images of the board."""
    f, r = s & 7, s >> 3
    for a, b in ((f, r), (7 - f, r), (f, 7 - r), (7 - f, 7 - r)):
        yield b * 8 + a
        yield a * 8 + b


_IMAGES = [list(_mirrors(s)) for s in range(64)]


def table(kind):
    if kind not in _tables:
        with gzip.open(os.path.join(_DIR, kind + ".gz")) as f:
            _tables[kind] = f.read()
    return _tables[kind]


def squares(board):
    """(kind, white king, black king, pieces) or None if it is not one of these endgames."""
    found = {}
    for r in range(8):
        for c in range(8):
            p = board.grid[r][c]
            if p != '.':
                found.setdefault(p, []).append((7 - r) * 8 + c)
    rest = "".join(sorted(p.lower() * len(s) for p, s in found.items() if p not in "Kk"))
    if rest not in KINDS or any(p.islower() and p != 'k' for p in found):
        return None
    return rest, found["K"][0], found["k"][0], [s for p in "BNQR" for s in found.get(p, [])]


def to_mate(board):
    """Half-moves until mate with the lone king to move, or None if it gets away."""
    at = squares(board)
    if at is None:
        return None
    kind, k, b, ps = at
    for i in range(8):
        t = _TRIANGLE.get(_IMAGES[k][i])
        if t is not None:
            x = (t * 64 + _IMAGES[b][i]) * 64 + _IMAGES[ps[0]][i]
            if len(ps) > 1:
                x = x * 64 + _IMAGES[ps[1]][i]
            d = table(kind)[x]
            return None if d == NO else d
    return None


def _after(board, move):
    b = board.copy()
    b.make_move(move)
    return b


def attack(board):
    """White to move: (half-moves to mate, the best moves), or (None, [])."""
    scored = [(d, m) for m in generate_legal_moves(board) for d in [to_mate(_after(board, m))] if d is not None]
    if not scored:
        return None, []
    best = min(d for d, _ in scored)
    return best + 1, [m for d, m in scored if d == best]


def defend(board, rng=random):
    """The lone king's best move: take a piece or reach a draw if it can, else last the longest."""
    options = []
    for m in generate_legal_moves(board):
        d, _ = attack(_after(board, m))
        options.append((1000 if d is None else d, m))
    if not options:
        return None
    best = max(d for d, _ in options)
    return rng.choice([m for d, m in options if d == best])


def _place(k, b, kind, ps, turn="w"):
    grid = [["."] * 8 for _ in range(8)]
    for p, s in zip(["K", "k", *kind.upper()], [k, b, *ps]):
        grid[7 - (s >> 3)][s & 7] = p
    rows = ["".join(r) for r in grid]
    for n in range(8, 0, -1):
        rows = [r.replace("." * n, str(n)) for r in rows]
    return Board.from_fen("/".join(rows) + f" {turn} - - 0 1")


def start(kind, rng=random, near=None):
    """A position to practise from, White to move and winning. `near`: at most this many moves from mate."""
    if kind == "nn":
        return _knights(rng)
    while True:
        k, b, *ps = rng.sample(range(64), 2 + len(kind))
        board = _place(k, b, kind, ps)
        if max(abs((k & 7) - (b & 7)), abs((k >> 3) - (b >> 3))) < 2 or attackers(board.grid, board.find_king("black"), WHITE):
            continue
        d, _ = attack(board)
        if d and (d + 1) // 2 >= (4 if near is None else 2) and (near is None or (d + 1) // 2 <= near):
            return board


def _knights(rng):
    """Two knights cannot force mate, so these start one move after Black went wrong: mate in one."""
    t, tri = table("nn"), list(_TRIANGLE)
    while True:
        x = t.find(b"\0", rng.randrange(len(t)))
        if x < 0:
            continue
        k, b, ps = tri[x >> 18], x >> 12 & 63, [x >> 6 & 63, x & 63]
        i = rng.randrange(8)
        k, b, ps = _IMAGES[k][i], _IMAGES[b][i], [_IMAGES[p][i] for p in ps]
        j = rng.randrange(2)                  # take one knight back to where it came from
        f, r = ps[j] & 7, ps[j] >> 3
        back = [(r + b2) * 8 + f + a for a, b2 in ((1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)) if 0 <= f + a < 8 and 0 <= r + b2 < 8]
        s = rng.choice(back)
        if s in (k, b, *ps):
            continue
        ps[j] = s
        board = _place(k, b, "nn", ps)
        if not attackers(board.grid, board.find_king("black"), WHITE) and attack(board)[0] == 1:
            return board


# ------------------------------------------------------------------ what to do now
def advice(board):
    """(step, text): where you are in the method for this mate."""
    kind, k, b, ps = squares(board)
    f, r = b & 7, b >> 3
    edge, corner = f in (0, 7) or r in (0, 7), f in (0, 7) and r in (0, 7)
    far = max(abs((k & 7) - f), abs((k >> 3) - r))
    if kind == "q":
        if not edge:
            return 1, "Put the queen a knight's move from the king, then copy each step he makes. He is pushed to the edge without one check."
        if far > 2:
            return 2, "He is on the edge. Leave the queen where it keeps him there, with a square to move to, and bring your king. Beware of stalemate."
        return 3, "Your king is close. Now give mate with the queen protected by it."
    if kind == "r":
        if not edge:
            return 1, "The rook makes a wall. Bring your king up, and when the kings face each other, check to push him back one line. If you cannot shrink his box, make a waiting move."
        if far > 2:
            return 2, "He is on the edge and the rook keeps him there. Walk your king over until it stands opposite his."
        return 3, "Wait for the kings to face each other, then the rook checks along the edge: mate."
    if kind == "bb":
        if not edge:
            return 1, "Two bishops side by side cover two diagonals, a wall he cannot cross. Move the wall forward and help with your king."
        if not corner or far > 2:
            return 2, "He is on the edge. Your king comes close and the bishops take his squares, one diagonal at a time, towards a corner."
        return 3, "Your king goes a knight's move from the corner. One bishop checks, the other checks: mate. Leave him a move until then."
    if kind == "nn":
        return 1, "Black has just gone wrong. Which knight gives mate?"
    light = next(((s & 7) + (s >> 3)) % 2 for s, p in zip(ps, "bn") if p == "b")
    good = [c for c in (0, 7, 56, 63) if ((c & 7) + (c >> 3)) % 2 == light]
    names = " or ".join("abcdefgh"[c & 7] + str((c >> 3) + 1) for c in good)
    colour = "light" if light else "dark"
    close = min(max(abs((c & 7) - f), abs((c >> 3) - r)) for c in good)
    if not edge:
        return 1, f"King first. Take the centre with king and knight and squeeze him to the edge. He will run for a corner that is not {colour}, because mate only works in the {colour} ones: {names}."
    if close > 2:
        return 2, f"He is on the edge but far from {names}. Drive him along it: the knight moves in a W, the king walks beside him, the bishop closes the way back."
    return 3, f"He is near the right corner ({names}). Shut the door with king and bishop, leave him two squares, then knight check and bishop mate."


def status(board):
    """Everything the trainer shows about a position with White to move."""
    d, best = attack(board)
    step, text = advice(board)
    return {"fen": board.to_fen(), "mate_in": (d + 1) // 2 if d else None, "best": [m.uci() for m in best], "step": step, "text": text}


def over(board):
    """How it ended, or None: 'mate', 'stalemate' or 'lost' (a piece was taken)."""
    if squares(board) is None:
        return "lost"
    if generate_legal_moves(board):
        return None
    return "mate" if in_check(board) and game_result(board) == CHECKMATE else "stalemate"
