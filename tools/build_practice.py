"""Build engine/data/train/practice.json: endings that real players did not win, hold or save.

    python tools/build_practice.py games.csv path/to/stockfish

games.csv is the Lichess set published by Tidy Tuesday (2024-10-01, chess.csv, CC0). Needs `pip install chess`; the app does not.
- win:  few pieces left, the side to move is 3 to 8 pawns better, and that player did not win the game;
- hold: a pawn or two down but level, and that player lost;
- save: four points of material or more down, exactly one move draws, and everything else loses badly.
"""
import csv
import json
import os
import random
import re
import subprocess
import sys

import chess

WORTH = {1: 1, 2: 3, 3: 3, 4: 5, 5: 9, 6: 0}
FIRST = [
    ["video-pia", "end", "win", "8/6p1/1b1p1k2/3Pp3/4R1Pp/5p1P/5P2/5BK1 w - - 0 1", 0],
    ["video-bellon-win", "end", "win", "Q4rk1/1Q4p1/8/3p4/2q1pn1p/8/5Pp1/5RK1 w - - 0 1", 0],
    ["video-bellon-draw", "save", "draw", "8/3Q4/R7/3p2pk/4pn1p/8/5qpK/8 w - - 0 1", 0],
]                                                               # Pia Cramling and Juan Bellon against a 2400 bot


class Engine:
    def __init__(self, path):
        self.p = subprocess.Popen([path], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)

    def scores(self, fen, nodes, lines=1):
        self.p.stdin.write(f"setoption name MultiPV value {lines}\nposition fen {fen}\ngo nodes {nodes}\n")
        out = {}
        for text in self.p.stdout:
            if text.startswith("bestmove"):
                return [out[k] for k in sorted(out)]
            m = re.match(r"info depth \d+.* multipv (\d+) score (cp|mate) (-?\d+) ", text)
            if m and "bound" not in text:
                v = int(m[3])
                out[int(m[1])] = v if m[2] == "cp" else (100000 if v > 0 else -100000)


def material(board, side):
    return sum(WORTH[p.piece_type] for p in board.piece_map().values() if p.color == side)


def find(game, engine):
    """At most one position of each kind from a game: (kind, goal, board)."""
    board, past = chess.Board(), []
    for san in game["moves"].split():
        past.append(board.copy(stack=False))
        board.push_san(san)
    winner = {"white": True, "black": False}.get(game["winner"])
    done = set()
    for x in past[:-4]:
        pieces = [p for p in x.piece_map().values() if p.piece_type not in (1, 6)]
        pawns = len(x.piece_map()) - 2 - len(pieces)
        if any(p.piece_type == 5 for p in pieces) or len(pieces) > 4 or pawns < 2:
            continue
        kind = "rook" if sorted((p.piece_type, p.color) for p in pieces) == [(4, False), (4, True)] else "end"
        if kind in done or random.random() > (0.4 if kind == "rook" else 0.12):
            continue
        down, quick = material(x, not x.turn) - material(x, x.turn), engine.scores(x.fen(), 60000)[0]
        if 280 <= quick <= 650 and winner is not x.turn and 300 <= engine.scores(x.fen(), 500000)[0] <= 800:
            done.add(kind)
            yield kind, "win", x
        elif abs(quick) <= 25 and winner is (not x.turn) and down in (1, 2) and abs(engine.scores(x.fen(), 500000)[0]) <= 20:
            done.add(kind)
            yield kind, "draw", x
    for x in past[-16:]:
        if material(x, not x.turn) - material(x, x.turn) < 4 or len(x.piece_map()) > 20 or abs(engine.scores(x.fen(), 25000)[0]) > 40:
            continue
        two = engine.scores(x.fen(), 500000, 2)
        if len(two) == 2 and abs(two[0]) <= 8 and two[1] < -350:
            yield "save", "draw", x
            return


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as f:
        games = list({g["game_id"]: g for g in csv.DictReader(f) if int(g["turns"]) >= 50}.values())
    random.seed(3)
    random.shuffle(games)
    engine, out = Engine(sys.argv[2]), list(FIRST)
    for g in games:
        for kind, goal, x in find(g, engine):
            fen = " ".join(x.fen().split()[:4]) + " 0 1"
            out.append([g["game_id"] + kind[0], kind, goal, fen, (int(g["white_rating"]) + int(g["black_rating"])) // 2])
    to = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "engine", "data", "train", "practice.json")
    with open(to, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
