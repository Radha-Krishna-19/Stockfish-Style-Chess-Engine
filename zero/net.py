"""
The network, written in plain numpy: forward pass, backward pass and Adam by hand.

Input   the position from the mover's side (Black's board is flipped, so the network only
        ever learns "me against you"): 768 piece-square inputs plus 4 castling rights.
Body    two hidden layers with ReLU.
Policy  how promising each legal move is: score(from square) + score(piece, to square).
Value   who will win, -1 to +1, for the side to move.
"""
import numpy as np

FEATURES = 773               # 12 * 64 + 4 castling + 1 padding slot
PAD = 772
POLICY = 64 + 6 * 64
KIND = {'P': 0, 'N': 1, 'B': 2, 'R': 3, 'Q': 4, 'K': 5}
MAX_ON = 36


def encode(board):
    """Active input indexes, from the mover's point of view."""
    white = board.side_to_move == 'white'
    out = []
    for r in range(8):
        row = board.grid[r]
        rr = r if white else 7 - r
        for c in range(8):
            p = row[c]
            if p != '.':
                mine = p.isupper() == white
                out.append((0 if mine else 384) + KIND[p.upper()] * 64 + rr * 8 + c)
    cr = board.castling_rights
    for i, k in enumerate("KQkq" if white else "kqKQ"):
        if cr[k]:
            out.append(768 + i)
    return out + [PAD] * (MAX_ON - len(out))


def move_index(board, move):
    """(from index, piece-to index) into the policy vector."""
    white = board.side_to_move == 'white'
    (fr, fc), (tr, tc) = move.from_sq, move.to_sq
    if not white:
        fr, tr = 7 - fr, 7 - tr
    kind = KIND[board.grid[move.from_sq[0]][move.from_sq[1]].upper()]
    return fr * 8 + fc, 64 + kind * 64 + tr * 8 + tc


class Net:
    def __init__(self, h1=256, h2=128, seed=0):
        g = np.random.default_rng(seed)
        f = np.float32
        self.p = {
            "E": (g.normal(0, 0.06, (FEATURES, h1))).astype(f), "b1": np.zeros(h1, f),
            "W": (g.normal(0, np.sqrt(2 / h1), (h1, h2))).astype(f), "b2": np.zeros(h2, f),
            "P": np.zeros((h2, POLICY), f), "bp": np.zeros(POLICY, f),
            "V": np.zeros((h2, 1), f), "bv": np.zeros(1, f),
        }
        self.p["E"][PAD] = 0
        self.m = {k: np.zeros_like(v) for k, v in self.p.items()}
        self.v = {k: np.zeros_like(v) for k, v in self.p.items()}
        self.t = 0

    def forward(self, x):
        """x: int array (batch, MAX_ON). Returns (policy logits, value) and the hidden layers."""
        p = self.p
        a1 = np.maximum(p["E"][x].sum(1) + p["b1"], 0)
        a2 = np.maximum(a1 @ p["W"] + p["b2"], 0)
        return a2 @ p["P"] + p["bp"], np.tanh(a2 @ p["V"] + p["bv"])[:, 0], a1, a2

    def train_step(self, x, frm, to, pi, owner, starts, z, lr=1e-3, l2=1e-4):
        """One Adam step. The policy arrays are flat: every legal move of every position in
        the batch, with `owner` naming its position and `starts` where each one begins."""
        n = len(x)
        logits, v, a1, a2 = self.forward(x)
        s = logits[owner, frm] + logits[owner, to]
        s = s - np.maximum.reduceat(s, starts)[owner]
        e = np.exp(s)
        prob = e / np.add.reduceat(e, starts)[owner]
        loss_p = -(pi * np.log(prob + 1e-9)).sum() / n
        loss_v = ((v - z) ** 2).mean()
        # backward
        d = (prob - pi) / n
        gl = np.zeros_like(logits)
        np.add.at(gl, (owner, frm), d)
        np.add.at(gl, (owner, to), d)
        gv = (2 * (v - z) * (1 - v * v) / n)[:, None]
        g = {"P": a2.T @ gl, "bp": gl.sum(0), "V": a2.T @ gv, "bv": gv.sum(0)}
        d2 = (gl @ self.p["P"].T + gv @ self.p["V"].T) * (a2 > 0)
        g["W"], g["b2"] = a1.T @ d2, d2.sum(0)
        d1 = (d2 @ self.p["W"].T) * (a1 > 0)
        g["b1"] = d1.sum(0)
        gE = np.zeros_like(self.p["E"])
        np.add.at(gE, x.ravel(), np.repeat(d1, x.shape[1], axis=0))
        gE[PAD] = 0
        g["E"] = gE
        self.t += 1
        for k in self.p:
            gk = g[k] + (l2 * self.p[k] if self.p[k].ndim == 2 else 0)
            self.m[k] = 0.9 * self.m[k] + 0.1 * gk
            self.v[k] = 0.999 * self.v[k] + 0.001 * gk * gk
            mh, vh = self.m[k] / (1 - 0.9 ** self.t), self.v[k] / (1 - 0.999 ** self.t)
            self.p[k] -= (lr * mh / (np.sqrt(vh) + 1e-8)).astype(np.float32)
        return float(loss_p), float(loss_v)

    def copy(self):
        """The same weights, with no training history."""
        net = Net.__new__(Net)
        net.p = {k: v.copy() for k, v in self.p.items()}
        net.m = {k: np.zeros_like(v) for k, v in net.p.items()}
        net.v = {k: np.zeros_like(v) for k, v in net.p.items()}
        net.t = 0
        return net

    def save(self, path, full=False):
        """Weights in half precision (small files); `full` also keeps the training state."""
        if full:
            np.savez(path, t=self.t, **self.p, **{"m_" + k: v for k, v in self.m.items()}, **{"v_" + k: v for k, v in self.v.items()})
        else:
            np.savez_compressed(path, **{k: v.astype(np.float16) for k, v in self.p.items()})

    @classmethod
    def load(cls, path):
        d = np.load(path)
        net = cls.__new__(cls)
        keys = ["E", "b1", "W", "b2", "P", "bp", "V", "bv"]
        net.p = {k: d[k].astype(np.float32) for k in keys}
        full = "t" in d.files
        net.m = {k: d["m_" + k] if full else np.zeros_like(net.p[k]) for k in keys}
        net.v = {k: d["v_" + k] if full else np.zeros_like(net.p[k]) for k in keys}
        net.t = int(d["t"]) if full else 0
        return net
