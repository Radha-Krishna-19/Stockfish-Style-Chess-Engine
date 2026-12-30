"""Measure the human-like opponents: matches between them, or against Stockfish at a set rating.

    python tools/measure_maia.py path/to/stockfish "[((1500, 1, 445), ('sf', 1500))]"

A player is (network, loose, care) as in web/frontend/src/lib/opponents.js, with care None for
Maia alone, or ('sf', rating). The app itself does not use this file.
"""
import ast
import math
import os
import random
import subprocess
import sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from engine.board import Board  # noqa: E402
from engine.movegen import generate_legal_moves  # noqa: E402
from engine.rules import game_result, winner_side  # noqa: E402
from maia import player as maia  # noqa: E402

GAMES = 100
_engine = None


def ask(moves, go, lines=1, elo=None):
    """(best move, {move: score}) from Stockfish."""
    global _engine
    if _engine is None:
        _engine = subprocess.Popen([sys.argv[1]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
    say = lambda s: _engine.stdin.write(s + "\n")  # noqa: E731
    say(f"setoption name MultiPV value {lines}")
    say(f"setoption name UCI_LimitStrength value {'true' if elo else 'false'}")
    if elo:
        say(f"setoption name UCI_Elo value {elo}")
    say(f"position startpos moves {' '.join(moves)}")
    say(go)
    scores = {}
    for line in _engine.stdout:
        w = line.split()
        if line.startswith("bestmove"):
            return w[1], scores
        if " pv " in line and "bound" not in line:
            i = w.index("score")
            v = int(w[i + 2])
            scores[w[w.index("pv") + 1]] = v if w[i + 1] == "cp" else (10000 - v if v > 0 else -10000 - v)


def choose(player, boards, moves, rng):
    if player[0] == "sf":
        return ask(moves, "go movetime 40", elo=player[1])[0]
    net, loose, care = player
    if care is None:
        return maia.choose(net, boards, rng, True, loose if len(moves) >= 12 else max(0.9, loose))[0]
    p = maia.predict(net, boards)
    considered = [(u, v) for u, v in p.items() if v >= 0.02][:8] or list(p.items())[:1]
    names = [u for u, _ in considered]
    _, score = ask(moves, "go nodes 40000 searchmoves " + " ".join(names), len(names))
    best = max(score.values())
    return rng.choices(names, [v * math.exp(-min(best - score.get(u, best - 500), 1500) / care) for u, v in considered])[0]


def play(job):
    a, b, seed = job
    rng, board, moves = random.Random(seed), Board(), []
    boards, seen, a_white = [board.copy()], {board.hash: 1}, seed % 2 == 0
    for ply in range(240):
        result = game_result(board, seen)
        if result:
            w = winner_side(board, result)
            return 0.5 if not w else float((w == "white") == a_white)
        uci = choose(a if (ply % 2 == 0) == a_white else b, boards, moves, rng)
        board.make_move(next(m for m in generate_legal_moves(board) if m.uci() == uci))
        moves.append(uci)
        boards = boards[-40:] + [board.copy()]
        seen[board.hash] = seen.get(board.hash, 0) + 1
    return 0.5


if __name__ == "__main__":
    with Pool() as pool:
        for a, b in ast.literal_eval(sys.argv[2]):
            s = sum(pool.map(play, [(a, b, i) for i in range(GAMES)], chunksize=2)) / GAMES
            c = min(max(s, 0.005), 0.995)
            print(a, "v", b, f"{s:.0%}", f"{400 * math.log10(c / (1 - c)):+.0f} points", flush=True)
