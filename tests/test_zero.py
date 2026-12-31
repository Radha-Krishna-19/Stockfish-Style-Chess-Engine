"""Zero: the hand-written network learns, and its search plays by the rules."""
import random

import numpy as np

from engine.board import Board
from engine.movegen import generate_legal_moves
from zero.mcts import think
from zero.net import MAX_ON, POLICY, Net, encode, move_index
from zero.train import mirror, self_play, train


def test_black_sees_the_same_board_as_white():
    w = Board.from_fen("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1")
    b = Board.from_fen("4k3/4p3/8/8/8/8/8/4K3 b - - 0 1")
    assert sorted(encode(w)) == sorted(encode(b)) and len(encode(w)) == MAX_ON
    mw = {move_index(w, m) for m in generate_legal_moves(w)}
    mb = {move_index(b, m) for m in generate_legal_moves(b)}
    assert mw == mb and all(0 <= i < POLICY for pair in mw for i in pair)


def test_gradients_match_finite_differences():
    net = Net(h1=16, h2=8, seed=1)
    net.p = {k: v.astype(np.float64) for k, v in net.p.items()}
    rng = np.random.default_rng(0)
    net.p["P"] += rng.normal(0, 0.1, net.p["P"].shape)
    net.p["V"] += rng.normal(0, 0.1, net.p["V"].shape)
    b = Board()
    idx = [move_index(b, m) for m in generate_legal_moves(b)]
    x = np.array([encode(b)])
    frm, to = np.array(idx).T
    pi = rng.dirichlet(np.ones(len(idx)))
    args = (x, frm, to, pi, np.zeros(len(idx), int), np.array([0]), np.array([0.5]))

    def loss():
        logits, v, _, _ = net.forward(x)
        s = logits[0, frm] + logits[0, to]
        return -(pi * (s - np.log(np.exp(s).sum()))).sum() + (v[0] - 0.5) ** 2

    spots = [("W", (3, 2)), ("P", (1, to[4])), ("V", (2, 0)), ("E", (x[0][5], 7))]
    numeric = []
    for k, i in spots:
        old = net.p[k][i]
        net.p[k][i] = old + 1e-5
        up = loss()
        net.p[k][i] = old - 1e-5
        numeric.append((up - loss()) / 2e-5)
        net.p[k][i] = old
    net.train_step(*args, lr=0.0, l2=0.0)
    for (k, i), n in zip(spots, numeric):
        assert abs(net.m[k][i] / 0.1 - n) < 1e-4, k


def test_search_finds_mate_in_one_without_any_training():
    board = Board.from_fen("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1")
    move, _ = think(Net(), board, sims=300)
    assert move.uci() == "a1a8"


def test_self_play_produces_lessons_that_can_be_learned(tmp_path):
    path = str(tmp_path / "n.npz")
    net = Net(h1=32, h2=16)
    net.save(path)
    samples, ends = self_play((path, 2, 8, 5))
    assert len(samples) == ends["plies"] and all(-1 <= s[3] <= 1 for s in samples)
    first = train(net, samples, 5, random.Random(0), batch=64)[0]
    for _ in range(4):
        last = train(net, samples, 20, random.Random(0), batch=64)[0]
    assert last < first


def test_mirror_keeps_positions_with_castling():
    b = Board()
    s = (encode(b), [(0, 64)], np.array([1.0]), 0.0)
    assert mirror(s) is s


def test_watchers_see_the_games_and_can_stop_them(tmp_path, monkeypatch):
    import json

    from zero import train as t
    monkeypatch.setattr(t, "STATE", str(tmp_path))
    monkeypatch.setattr(t, "STOP", str(tmp_path / "stop"))
    monkeypatch.setattr(t, "MAX_PLIES", 6)
    path = str(tmp_path / "n.npz")
    Net(h1=16, h2=8).save(path)
    t.self_play((path, 2, 4, 1, (0, 7)))
    seen = json.loads((tmp_path / "live_0.json").read_text())
    assert seen["round"] == 7 and seen["done"] == seen["of"] == 2
    board = Board()
    for uci in seen["finished"][0]["moves"]:                    # the moves shown are the real game
        board.make_move(next(m for m in generate_legal_moves(board) if m.uci() == uci))
    assert board.to_fen() == seen["finished"][0]["fen"]
    assert len(seen["finished"][0]["values"]) == len(seen["finished"][0]["moves"])     # the bar follows each move
    (tmp_path / "stop").write_text("")
    assert t.self_play((path, 2, 4, 1, (0, 8))) is None


def test_the_average_network_follows_the_one_that_learns():
    net = Net(h1=16, h2=8)
    avg, before = net.copy(), net.copy()
    b = Board()
    moves = np.array([move_index(b, m) for m in generate_legal_moves(b)])
    pi = np.zeros(len(moves), np.float32)
    pi[3] = 1
    train(net, [(np.array(encode(b)), moves, pi, 1.0)], 20, random.Random(0), batch=8, lr=1e-2, average=avg)
    far, near = (sum(np.abs(n.p[k] - before.p[k]).sum() for k in n.p) for n in (net, avg))
    assert 0 < near < far / 10


def test_it_avoids_a_draw_when_it_can_and_takes_it_when_losing():
    """A draw counts as a small loss for the side choosing, so the search must prefer an even
    position to a repetition and a repetition to a lost one."""
    from zero import mcts

    class Flat:
        """Thinks every position is worth the same to the side that just moved."""
        def __init__(self, v):
            self.v = v

        def forward(self, x):
            return np.zeros((len(x), 448)), np.full(len(x), -self.v), None, None

    b = Board.from_fen("7k/8/8/8/8/8/R7/K7 w - - 0 1")
    again = b.copy()
    move = next(m for m in mcts.legal(b) if m.uci() == "a2b2")
    again.make_move(move)
    for v, takes in ((0.0, False), (-0.9, True)):
        tree = mcts.Tree(b.copy(), {again.hash: 1})
        mcts.simulate(Flat(v), [tree], 25)
        i = [m.uci() for m in tree.root.moves].index("a2b2")
        q = tree.root.W / np.maximum(tree.root.N, 1)
        assert abs(q[i] - mcts.DRAW) < 1e-6
        assert (q[i] > v) == takes
