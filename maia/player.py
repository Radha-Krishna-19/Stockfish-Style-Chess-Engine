"""
Runs the Maia networks (McIlroy-Young, Sen, Kleinberg, Anderson: "Aligning Superhuman AI
with Human Behavior", KDD 2020). Each was trained on millions of games between people of
one rating, to predict the move such a person would play. There is no search: the network
looks once, as a person glances at a board, and says how likely every move is.

The weights are the authors' files, unchanged. This module reads that format and runs the
network in numpy: an input convolution, six residual blocks with squeeze-and-excitation,
and a policy head.
"""
import functools
import gzip
import os

import numpy as np

from engine.board import Board
from engine.movegen import generate_legal_moves

HERE = os.path.dirname(os.path.abspath(__file__))
RATINGS = [1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900]


# ---- the file format: protocol buffers, read by hand --------------------------------------
def _fields(buf):
    """{field number: [values]} of one message."""
    out, i = {}, 0

    def varint():
        nonlocal i
        shift = value = 0
        while True:
            c = buf[i]
            i += 1
            value |= (c & 127) << shift
            shift += 7
            if c < 128:
                return value

    while i < len(buf):
        tag = varint()
        kind = tag & 7
        if kind == 0:
            v = varint()
        elif kind == 2:
            n = varint()
            v, i = buf[i:i + n], i + n
        else:
            n = 4 if kind == 5 else 8
            v, i = buf[i:i + n], i + n
        out.setdefault(tag >> 3, []).append(v)
    return out


def _numbers(msg):
    """A layer's values: 16-bit steps between a smallest and a largest number."""
    f = _fields(msg)
    lo, hi = (np.frombuffer(f[k][0], "<f4")[0] for k in (1, 2))
    return (lo + np.frombuffer(f[3][0], "<u2") * ((hi - lo) / 65535.0)).astype(np.float32)


class _Conv:
    """3x3 convolution on an 8x8 board, with batch normalisation folded into its weights."""

    def __init__(self, msg, n_in):
        f = _fields(msg)
        w = _numbers(f[1][0])
        n_out = len(w) // (n_in * 9)
        w = w.reshape(n_out, n_in * 9)
        if 3 in f:
            mean, var, gamma, beta = (_numbers(f[k][0]) for k in (3, 4, 5, 6))
            scale = gamma / np.sqrt(var + 1e-5)
            self.w, self.b = w * scale[:, None], beta - scale * mean
        else:
            self.w, self.b = w, _numbers(f[2][0])
        self.b = self.b[:, None]

    def __call__(self, x):
        n = len(x)
        padded = np.zeros((n, 100), np.float32)
        padded[:, _INNER] = x
        return self.w @ padded[:, _AROUND].reshape(n * 9, 64) + self.b


_INNER = np.array([(r + 1) * 10 + c + 1 for r in range(8) for c in range(8)])
_AROUND = np.array([[(r + dr) * 10 + c + dc for r in range(8) for c in range(8)] for dr in range(3) for dc in range(3)])


class Net:
    def __init__(self, path):
        with gzip.open(path) as f:
            w = _fields(_fields(f.read())[10][0])
        self.first = _Conv(w[1][0], 112)
        n = len(self.first.w)
        self.blocks = []
        for b in w[2]:
            b = _fields(b)
            se = _fields(b[3][0])
            d1, b1, d2, b2 = (_numbers(se[k][0]) for k in (1, 2, 3, 4))
            self.blocks.append((_Conv(b[1][0], n), _Conv(b[2][0], n), d1.reshape(-1, n), b1, d2.reshape(2 * n, -1), b2))
        self.policy1, self.policy2 = _Conv(w[11][0], n), _Conv(w[3][0], n)

    def policy(self, planes):
        x = np.maximum(self.first(planes), 0)
        for c1, c2, d1, b1, d2, b2 in self.blocks:
            y = c2(np.maximum(c1(x), 0))
            s = d2 @ np.maximum(d1 @ y.mean(1) + b1, 0) + b2
            half = len(s) // 2
            y = y / (1 + np.exp(-s[:half, None])) + s[half:, None]
            x = np.maximum(x + y, 0)
        return self.policy2(np.maximum(self.policy1(x), 0)).ravel()


@functools.lru_cache(maxsize=len(RATINGS))
def net(rating):
    return Net(os.path.join(HERE, "weights", f"maia-{rating}.pb.gz"))


def _load_moves():
    with open(os.path.join(HERE, "moves.txt")) as f:
        return {m: int(i) for m, i in (line.split() for line in f)}


_MOVES = _load_moves()
_PIECES = "PNBRQK"


# ---- what the network sees -----------------------------------------------------------------
def planes(history, from_start=True):
    """112 boards of 64 squares: the last eight positions as the side to move sees them,
    then castling rights, colour, the fifty-move counter and a board of ones.
    `history` is a list of Boards, newest last."""
    now = history[-1]
    black = now.side_to_move == "black"
    x = np.zeros((112, 64), np.float32)
    counts = {}
    repeated = []
    for b in history:
        k = " ".join(b.to_fen().split()[:4])
        repeated.append(counts.get(k, 0) > 0)
        counts[k] = counts.get(k, 0) + 1
    for h in range(8):
        i = len(history) - 1 - h
        if i < 0:
            if from_start:
                break                       # nothing came before the first move
            i = 0                           # a position set up by hand: repeat it
        grid = history[i].grid
        for r in range(8):
            for c in range(8):
                p = grid[r][c]
                if p != ".":
                    mine = p.isupper() != black
                    # square 0 is the mover's own a1 corner
                    x[13 * h + (0 if mine else 6) + _PIECES.index(p.upper()), (r if black else 7 - r) * 8 + c] = 1
        if repeated[i]:
            x[13 * h + 12] = 1
    cr = now.castling_rights
    for i, k in enumerate("qkQK" if black else "QKqk"):
        x[104 + i] = cr[k]
    x[108] = black
    x[109] = now.halfmove_clock
    x[111] = 1
    return x


def predict(rating, history, from_start=True):
    """{uci: probability} for every legal move: how often people of this rating play it."""
    board = history[-1]
    logits = net(rating).policy(planes(history, from_start))
    moves = generate_legal_moves(board)
    legal = [m.uci() for m in moves]
    if not legal:
        return {}
    black = board.side_to_move == "black"
    at = []
    for m, u in zip(moves, legal):
        v = u.lower()
        if abs(m.from_sq[1] - m.to_sq[1]) == 2 and board.piece_at(m.from_sq) in "Kk":
            v = v[:2] + ("h" if v[2] == "g" else "a") + v[3]        # castling: "the king takes its own rook"
        if black:
            v = v[0] + str(9 - int(v[1])) + v[2] + str(9 - int(v[3])) + v[4:]
        at.append(_MOVES[v[:4] if v.endswith("n") and len(v) == 5 else v])      # no letter means a knight
    s = logits[at]
    e = np.exp(s - s.max())
    p = e / e.sum()
    return dict(sorted(zip(legal, p.tolist()), key=lambda t: -t[1]))




def reluctant(p, history, factor=0.12):
    """The same prediction with moves back to an earlier position made rarer. The network sees
    one position at a time, so left alone it shuffles into draws that nobody wanted."""
    board, seen = history[-1], {b.hash for b in history}
    out = {}
    for m in generate_legal_moves(board):
        after = board.copy()
        after.make_move(m)
        u = m.uci()
        out[u] = p[u] * (factor if after.hash in seen else 1)
    total = sum(out.values()) or 1
    return dict(sorted(((u, v / total) for u, v in out.items()), key=lambda t: -t[1]))


def choose(rating, history, rng, from_start=True, loose=1.0):
    """A move as that person might play it: drawn from the prediction rather than always the
    favourite, which is what makes games differ. Moves under 2% are left out, so rare
    slips of the mouse are not copied. `loose` above 1 plays more erratically."""
    p = reluctant(predict(rating, history, from_start), history)
    floor = 0.02 if loose <= 1 else 0.004
    keep = {u: v for u, v in p.items() if v >= floor} or dict(list(p.items())[:1])
    weights = [v ** (1 / loose) for v in keep.values()]
    return rng.choices(list(keep), weights)[0], p
