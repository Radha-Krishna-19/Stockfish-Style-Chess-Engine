"""
Rook and pawn against rook, known exactly: is this position won or drawn, and which moves keep it so?

The tables hold one bit for every position with the side without the pawn to move (tools/rookpawn.c).
The fifty-move rule is ignored. Either side may have the pawn.
"""
import functools
import lzma
import os
import random

from engine.movegen import generate_legal_moves, in_check

_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "rookpawn")


@functools.lru_cache(maxsize=12)
def _table(name):
    with lzma.open(os.path.join(_DIR, name + ".xz")) as f:
        return f.read()


def _men(board):
    """{letter: [squares]} seen from the side with the pawn (upper case), which always moves up; and whether it is White."""
    found = {}
    for r in range(8):
        for c in range(8):
            p = board.grid[r][c]
            if p != ".":
                found.setdefault(p, []).append((7 - r) * 8 + c)
    white = "P" in found
    if not white:
        found = {p.swapcase(): [s ^ 56 for s in v] for p, v in found.items()}
    return found, white


def kind(board):
    """What is on the board: 'RPr' is rook and pawn against rook."""
    found, _ = _men(board)
    return "".join(p * len(found.get(p, [])) for p in "QRBNPqrbnp")


def _bit(data, i):
    return bool(data[i >> 3] >> (i & 7) & 1)


def strong(board):
    """The side with the pawn: 'white' or 'black'."""
    return "white" if _men(board)[1] else "black"


def _quiet(board):
    """Does the side with the pawn win, with the other side to move? Rook and pawn against rook only."""
    m, _ = _men(board)
    k, r, p, b, q = m["K"][0], m["R"][0], m["P"][0], m["k"][0], m["r"][0]
    if p & 7 > 3:
        k, r, p, b, q = (s ^ 7 for s in (k, r, p, b, q))
    return _bit(_table("abcd"[p & 7] + str((p >> 3) + 1)), ((k * 64 + r) * 64 + b) * 64 + q)


def _after(board, move):
    b = board.copy()
    b.make_move(move)
    return b


def won(board, white):
    """Does `white` (True for White), the side that has or had the pawn, win? For everything that rook and pawn
    against rook can turn into, except a promotion."""
    legal = generate_legal_moves(board)
    mine = (board.side_to_move == "white") == white
    if not legal:
        return in_check(board) and not mine
    m = {}
    for r in range(8):
        for c in range(8):
            p = board.grid[r][c]
            if p != ".":
                at = (7 - r) * 8 + c
                m[p if white else p.swapcase()] = at if white else at ^ 56
    what = "".join(sorted(p for p in m if p not in "Kk"))
    if what == "PRr":
        return any(outcome(board, x) for x in legal) if mine else _quiet(board)
    if "P" in m and m["P"] & 7 > 3 and what == "Pr":
        m = {p: s ^ 7 for p, s in m.items()}
    if what == "P":
        return _bit(_table("kpk"), ((0 if mine else 48) + m["P"] - 8) * 4096 + m["K"] * 64 + m["k"])
    if what == "PR":                                            # his rook is gone
        return mine or all(won(_after(board, x), white) for x in legal)
    if what == "Pr" and mine:
        return _bit(_table("p" + "abcd"[m["P"] & 7] + str((m["P"] >> 3) + 1)), (m["K"] * 64 + m["k"]) * 64 + m["r"])
    if what == "Rr" and mine:
        return _bit(_table("rr"), ((m["K"] * 64 + m["R"]) * 64 + m["k"]) * 64 + m["r"])
    return what == "R"


def promoted(board, white):
    """A new queen or rook has just appeared, the other side moves: is it safe? `white`: whose it is."""
    big = sum(board.grid[r][c] in ("QR" if white else "qr") for r in range(8) for c in range(8))
    legal = generate_legal_moves(board)
    if not legal:
        return in_check(board)
    for m in legal:
        b = _after(board, m)
        left = sum(b.grid[r][c] in ("QR" if white else "qr") for r in range(8) for c in range(8))
        if left < big and not any(b2.grid[r][c] in ("Q" if white else "q") for b2 in [b] for r in range(8) for c in range(8)):
            return False                                        # he takes the queen
    return True


def outcome(before, move):
    """After this move, does the side with the pawn still win? Works for both sides' moves."""
    white = _men(before)[1]
    b = _after(before, move)
    if any(b.grid[r][c] in "Qq" for r in range(8) for c in range(8)) or (move.promotion and move.promotion in "rR"):
        return promoted(b, white)
    return bool(won(b, white))


def choices(board):
    """(is it won for the side with the pawn, [moves that keep the result for the side to move])"""
    moves = generate_legal_moves(board)
    mine = (board.side_to_move == "white") == _men(board)[1]
    after = [(m, outcome(board, m)) for m in moves]
    win = any(w for _, w in after) if mine else all(w for _, w in after)
    return win, [m for m, w in after if w == win]


def hardest(board, keep, rng=random):
    """Of the moves that keep the result, one that leaves the other side the fewest good answers. Looks at the pawn's
    move, a few king moves and a few rook moves: enough to be unpleasant, and quick."""
    keep, few = rng.sample(keep, len(keep)), {"P": 2, "K": 4, "R": 3}
    some = []
    for m in keep:
        p = board.piece_at(m.from_sq).upper()
        if few.get(p, 0):
            few[p] -= 1
            some.append(m)
    keep = some
    def room(m):
        b = _after(board, m)
        if not known(b) or any(not known(_after(b, x)) for x in generate_legal_moves(b) if b.piece_at(x.to_sq) != "."):
            return 2.0                                      # no gifts: he may not take the pawn or trade rooks
        good, every = len(choices(b)[1]), len(generate_legal_moves(b))
        return good / max(1, every)
    scored = sorted(((room(m), rng.random(), m) for m in keep), key=lambda x: x[:2])
    best = [m for r, _, m in scored if r <= scored[0][0] + 0.08]
    return rng.choice(best[:3])


def known(board):
    return kind(board) == "RPr"
