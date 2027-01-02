"""Measure the opening lessons: engine/lessons/*.json from *.txt.

    python tools/build_lessons.py path/to/stockfish [danish [new]]      new: keep the scores already measured

For every move: Stockfish's score afterwards (centipawns, White's side) and how often people of each rating play it (Maia).
Also warns about a move of the learner that gives away half a pawn or more, and about common answers the lesson leaves out.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from engine import lessons  # noqa: E402
from engine.board import Board  # noqa: E402
from engine.movegen import generate_legal_moves  # noqa: E402
from engine.notation import to_san  # noqa: E402
from maia import player as maia  # noqa: E402


class Engine:
    def __init__(self, path):
        self.p = subprocess.Popen([path], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)

    def score(self, ucis, nodes=900000):
        self.p.stdin.write(f"position startpos moves {' '.join(ucis)}\ngo nodes {nodes}\n")
        cp, best = 0, None
        for line in self.p.stdout:
            if line.startswith("bestmove"):
                return cp if len(ucis) % 2 == 0 else -cp, best
            m = re.search(r"score (cp|mate) (-?\d+).* pv (\S+)", line)
            if m and "bound" not in line:
                v = int(m[2])
                cp, best = v if m[1] == "cp" else (100000 - 2 * abs(v)) * (1 if v > 0 else -1), m[3]


def measure(path, engine, keep=False):
    head, nodes = lessons.parse(path)
    lessons._play(nodes)
    kids = {}
    for i, x in enumerate(nodes):
        kids.setdefault(x["up"], []).append(i)
    out, scores, known, old = {}, {None: 0}, {}, {}
    if keep and os.path.exists(path[:-4] + ".json"):
        with open(path[:-4] + ".json", encoding="utf-8") as f:
            old = json.load(f)
        for i, x in enumerate(nodes):
            m = old.get(" ".join(lessons.line_of(nodes, i)))
            if m:
                known[x["fen"].rsplit(" ", 2)[0]] = m["score"]
    white = head["side"] == "white"

    def ucis(i):
        u = []
        while i is not None:
            u.append(nodes[i]["uci"])
            i = nodes[i]["up"]
        return u[::-1]

    for i, x in enumerate(nodes):
        line = lessons.line_of(nodes, i)
        b = Board.from_fen(x["fen"])
        if not generate_legal_moves(b):
            scores[i] = 100000 if len(line) % 2 else -100000
        else:
            k = x["fen"].rsplit(" ", 2)[0]                   # the same position by another way has the same score
            if k not in known:
                known[k] = engine.score(ucis(i))[0]
            scores[i] = known[k]
        out[" ".join(line)] = {"score": scores[i]}
        mine = (len(line) % 2 == 1) == white
        lost = (scores[x["up"]] - scores[i]) * (1 if white else -1)
        if mine and lost > 50:
            print(f"  {' '.join(line)}: gives away {lost / 100:.1f}")
    for up, those in kids.items():
        before = lessons.line_of(nodes, up) if up is not None else []
        if (len(before) % 2 == 0) == white or up is None:
            continue
        past, b = [Board()], Board()
        for u in ucis(up):
            b = b.copy()
            b.make_move(next(m for m in generate_legal_moves(b) if m.uci() == u))
            past.append(b)
        legal = generate_legal_moves(b)
        for r in lessons.RATINGS:
            p = maia.predict(r, past[-8:])
            for i in those:
                out[" ".join(lessons.line_of(nodes, i))].setdefault("share", {})[r] = round(p.get(nodes[i]["uci"], 0), 3)
            if r == 1300 and len(before) > 1 and not any(nodes[i]["same"] for i in [up]):
                have = {nodes[i]["uci"] for i in those}
                left = [f"{to_san(b, m, legal)} {p.get(m.uci(), 0):.0%}" for m in legal if m.uci() not in have and p.get(m.uci(), 0) >= 0.12]
                if left:
                    print(f"  after {' '.join(before)} not covered: {', '.join(left)}")
    with open(path[:-4] + ".json", "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    return len(nodes)


if __name__ == "__main__":
    engine = Engine(sys.argv[1])
    for path in [p for p in lessons._files() if len(sys.argv) < 3 or sys.argv[2] in p]:
        print(os.path.basename(path), measure(path, engine, "new" in sys.argv), "moves")
