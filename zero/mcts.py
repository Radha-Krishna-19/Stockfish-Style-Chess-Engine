"""
Monte Carlo tree search guided by the network (the PUCT rule from the AlphaZero paper).

There are no random playouts and no hand-written evaluation. Each simulation walks down
the tree towards moves that look promising but have been tried little, asks the network
about the new position, and passes its opinion back up.

Many games are searched side by side, so the network can answer for all of them in one
batch; that is what makes self-play affordable in Python.
"""
import numpy as np

from engine.movegen import generate_legal_moves, in_check
from engine.rules import is_insufficient_material
from zero.net import encode, move_index

C_PUCT = 1.6
# Playing for the win: a draw is worth this much to the side choosing a move, so it is taken
# only when the alternative is worse. The C search in fast/core.h does the same.
DRAW = -0.15


class Node:
    __slots__ = ("moves", "P", "N", "W", "kids", "terminal", "value")

    def __init__(self):
        self.moves = None
        self.kids = {}
        self.terminal = None
        self.value = 0.0


def legal(board):
    """Legal moves without under-promotion: Zero always takes the queen."""
    return [m for m in generate_legal_moves(board) if m.promotion is None or m.promotion in 'Qq']


class Tree:
    """Search tree for one game."""

    def __init__(self, board, counts=None):
        self.board, self.root, self.counts = board, Node(), counts if counts is not None else {}

    def descend(self):
        """Walk to a leaf. Returns (path, node); the board is left at the leaf."""
        node, path, b = self.root, [], self.board
        seen = set()
        while node.moves is not None and node.terminal is None:
            total = node.N.sum()
            q = np.where(node.N > 0, node.W / np.maximum(node.N, 1), node.value - 0.2)
            i = int(np.argmax(q + C_PUCT * node.P * (np.sqrt(total + 1) / (1 + node.N))))
            path.append((node, i))
            b.make_move(node.moves[i])
            kid = node.kids.get(i)
            if kid is None:
                kid = node.kids[i] = Node()
                if b.halfmove_clock >= 100 or self.counts.get(b.hash, 0) >= 1 or b.hash in seen or is_insufficient_material(b):
                    kid.terminal = 0.0          # a repetition or dead draw
            seen.add(b.hash)
            node = kid
        if node.moves is None and node.terminal is None:
            moves = legal(b)
            if not moves:
                node.terminal = -1.0 if in_check(b) else 0.0
            else:
                node.moves = moves
        return path, node

    def expand(self, node, logits, value):
        idx = [move_index(self.board, m) for m in node.moves]
        s = np.array([logits[f] + logits[t] for f, t in idx])
        e = np.exp(s - s.max())
        n = len(idx)
        node.P, node.N, node.W = e / e.sum(), np.zeros(n), np.zeros(n)
        node.value = float(value)

    def backup(self, path, value):
        """value is for the side to move at the leaf; it flips sign at every step up."""
        for node, i in reversed(path):
            value = -value
            node.N[i] += 1
            node.W[i] += value
            self.board.unmake_move()

    def advance(self, i):
        """Play move i on the board and keep its subtree."""
        move, kid = self.root.moves[i], self.root.kids.get(i)
        self.counts[self.board.hash] = self.counts.get(self.board.hash, 0) + 1
        self.board.make_move(move)
        fresh = kid is None or kid.terminal is not None or kid.moves is None
        self.root = Node() if fresh else kid
        return move


def simulate(net, trees, sims, noise=None):
    """Run `sims` simulations in every tree, batching the network across them."""
    noisy = set()
    for _ in range(sims):
        waiting = []
        for t in trees:
            path, node = t.descend()
            if node.terminal is not None:
                # an even number of moves deep, the side to move is the one choosing
                draw = DRAW if len(path) % 2 == 0 else -DRAW
                t.backup(path, node.terminal or draw)
            else:
                waiting.append((t, path, node, encode(t.board)))
        if waiting:
            logits, values, _, _ = net.forward(np.array([w[3] for w in waiting], dtype=np.int32))
            for (t, path, node, _), lo, v in zip(waiting, logits, values):
                t.expand(node, lo, v)
                t.backup(path, float(v))
        if noise is not None:
            for t in trees:                       # exploration noise at the root, once per move
                if id(t) not in noisy and t.root.moves is not None:
                    noisy.add(id(t))
                    n = len(t.root.moves)
                    t.root.P = 0.75 * t.root.P + 0.25 * noise.dirichlet([max(0.3, 10 / n)] * n)


def think(net, board, counts=None, sims=120, rng=None, temperature=0.0):
    """One move for a real game. Returns (move, info)."""
    tree = Tree(board.copy(), dict(counts or {}))
    simulate(net, [tree], sims)
    root = tree.root
    n = root.N
    if temperature and rng is not None:
        w = n ** (1 / temperature)
        i = int(rng.choice(len(n), p=w / w.sum()))
    else:
        i = int(np.argmax(n))
    top = np.argsort(-n)[:3]
    return root.moves[i], {
        "value": float(root.W[i] / max(1, n[i])), "sims": int(n.sum()),
        "shares": {m.uci(): float(x / max(1, n.sum())) for m, x in zip(root.moves, n)},
        "considered": [(root.moves[j], float(n[j] / max(1, n.sum()))) for j in top if n[j] > 0],
    }
