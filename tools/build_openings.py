"""
Builds the opening data the bots and the coach read. Run once by a developer; the app
itself needs only the two files it writes.

    pip install chess
    python tools/build_openings.py names   LICHESS_DIR            -> engine/data/openings.tsv
    python tools/build_openings.py replies STOCKFISH PART PARTS OUT
    python tools/build_openings.py merge   OUT...                 -> engine/data/replies.tsv

names    the named openings collected by Lichess (github.com/lichess-org/chess-openings,
         public domain, CC0): 3,800 variations with their moves.
replies  for every position in those openings, and for a tree of continuations after the
         featured ones, the moves a sensible opponent might choose, judged by Stockfish.
         Only the moves and how much worse than the best each one is are stored.
"""
import csv
import glob
import os
import sys

import chess
import chess.engine

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
DATA = os.path.join(ROOT, "engine", "data")
MATE = 10000


def key(b):
    return " ".join(b.fen(en_passant="never").split()[:3])


def names(src):
    rows = []
    for path in sorted(glob.glob(os.path.join(src, "*.tsv"))):
        for r in csv.DictReader(open(path, encoding="utf-8"), delimiter="\t"):
            b = chess.Board()
            for tok in r["pgn"].split():
                if not tok.endswith("."):
                    b.push_san(tok)
            rows.append((r["name"].replace("Defense", "Defence"), " ".join(m.uci() for m in b.move_stack), r["pgn"].replace(". ", ".")))
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, "openings.tsv"), "w", encoding="utf-8", newline="\n") as f:
        for row in sorted(set(rows), key=lambda x: (x[1], x[0])):
            f.write("\t".join(row) + "\n")
    print(len(rows), "named openings")


class Book:
    def __init__(self, exe, out):
        self.sf = chess.engine.SimpleEngine.popen_uci(exe)
        self.sf.configure({"Threads": 1, "Hash": 64})
        self.done, self.out = {}, open(out, "a", encoding="utf-8", newline="\n")
        for line in open(out, encoding="utf-8"):
            k, v = line.rstrip("\n").split("\t")
            self.done[k] = [(m.split(":")[0], int(m.split(":")[1])) for m in v.split()]

    def replies(self, b, extra=()):
        """[(uci, centipawns worse than the best)], best first."""
        k = key(b)
        if k in self.done or b.is_game_over():
            return self.done.get(k, [])
        info = self.sf.analyse(b, chess.engine.Limit(depth=11, time=0.12), multipv=5)
        score = lambda i: i["score"].pov(b.turn).score(mate_score=MATE)
        best = score(info[0])
        moves = {i["pv"][0].uci(): best - score(i) for i in info if best - score(i) <= 90}
        for u in extra:
            if u not in moves:
                i = self.sf.analyse(b, chess.engine.Limit(depth=10, time=0.06), root_moves=[chess.Move.from_uci(u)])
                loss = best - score(i)
                if loss <= 160:
                    moves[u] = max(0, loss)
        got = sorted(moves.items(), key=lambda x: x[1])[:8]
        self.done[k] = got
        self.out.write(k + "\t" + " ".join(f"{u}:{c}" for u, c in got) + "\n")
        self.out.flush()
        return got


def replies(exe, part, parts, out):
    from engine.openings import FEATURED
    named = {}
    for line in open(os.path.join(DATA, "openings.tsv"), encoding="utf-8"):
        b = chess.Board()
        for u in line.rstrip("\n").split("\t")[1].split():
            named.setdefault(key(b), (b.fen(), set()))[1].add(u)
            b.push_uci(u)
        named.setdefault(key(b), (b.fen(), set()))
    open(out, "a").close()
    book = Book(exe, out)
    look = lambda b: book.replies(b, named.get(key(b), (0, ()))[1])

    def grow(b, learner, widths, i=0):
        """The learner plays the best move; the opponent tries several."""
        if i >= len(widths) or b.is_game_over():
            return
        got = look(b)
        take = got[:1] if b.turn == learner else got[:widths[i]]
        for u, _ in take:
            b.push_uci(u)
            grow(b, learner, widths, i if b.turn != learner else i + 1)
            b.pop()

    for n, ln in enumerate(FEATURED):
        if n % parts != part:
            continue
        learner = "black" not in ln.tags and ("white" in ln.tags or ln.named_at % 2 == 1)
        b = chess.Board()
        for i, u in enumerate(ln.ucis):
            got = look(b)
            if i < ln.named_at and b.turn != learner:
                for v, _ in [g for g in got if g[0] != u][:3]:      # the opponent goes another way
                    b.push_uci(v)
                    grow(b, learner, [2, 2])
                    b.pop()
            if i == ln.named_at:
                grow(b, learner, [5, 3, 3, 2, 2])
            b.push_uci(u)
        look(b)
        print("featured", n, ln.name, len(book.done), flush=True)
    for n, (fen, _) in enumerate(sorted(named.values(), key=lambda x: x[0])):
        if n % parts == part:
            look(chess.Board(fen))
    print("done", len(book.done), flush=True)
    book.sf.quit()


def merge(files):
    rows = {}
    for f in files:
        for line in open(f, encoding="utf-8"):
            k, v = line.rstrip("\n").split("\t")
            rows[k] = v
    with open(os.path.join(DATA, "replies.tsv"), "w", encoding="utf-8", newline="\n") as f:
        for k in sorted(rows):
            f.write(f"{k}\t{rows[k]}\n")
    print(len(rows), "positions")


if __name__ == "__main__":
    cmd, *a = sys.argv[1:]
    if cmd == "names":
        names(a[0])
    elif cmd == "replies":
        replies(a[0], int(a[1]), int(a[2]), a[3])
    else:
        merge(a)
