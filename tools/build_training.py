"""Build the training sets in engine/data/train. Run once; the app only reads the result.

    python tools/build_training.py STOCKFISH puzzles PUZZLES.ndjson.bz2
    python tools/build_training.py STOCKFISH traps   PUZZLES.ndjson.bz2
    python tools/build_training.py STOCKFISH tal     TAL.pgn [MORE.pgn]

PUZZLES is github.com/mcognetta/lichess-combined-puzzle-game-db (Lichess data, CC0). Needs
python-chess, which the app itself does not use.
"""
import ast
import bz2
import json
import os
import random
import sys
from multiprocessing import Pool

import chess
import chess.engine
import chess.pgn

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
OUT = os.path.join(ROOT, "engine", "data", "train")
VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
MATE = 10000
_sf = None


def engine():
    global _sf
    if _sf is None:
        _sf = chess.engine.SimpleEngine.popen_uci(sys.argv[1])
        _sf.configure({"Hash": 64, "Threads": 1})
    return _sf


def material(b, side):
    return sum(VALUE[p.piece_type] * (1 if p.color == side else -1) for p in b.piece_map().values())


def gives(board, move, line):
    """Points given up for good: `line` is what follows the move. 0 if it is no sacrifice."""
    b, side = board.copy(stack=False), board.turn
    was = material(b, side)
    b.push(move)
    trail = []
    for m in line[:5]:
        if m not in b.legal_moves:
            break
        b.push(m)
        trail.append(material(b, side) - was)
    # after the reply, and still after the next two exchanges
    if len(trail) < 2:
        return 0
    return max(0, -max(trail[0], trail[1], trail[min(2, len(trail) - 1)], trail[min(3, len(trail) - 1)]))


def ask(board, nodes, lines=1, only=None):
    r = engine().analyse(board, chess.engine.Limit(nodes=nodes), multipv=lines, root_moves=only)
    return [(x["pv"][0], x["score"].pov(board.turn).score(mate_score=MATE), x["pv"]) for x in r if x.get("pv")]


def rows(path):
    with bz2.open(path, "rt") as f:
        for line in f:
            d = json.loads(line)
            yield [ast.literal_eval(d[k]) if isinstance(d[k], str) else d[k] for k in ("puzzle", "game")]


def save(name, data):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name), "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(x, separators=(",", ":"), ensure_ascii=False) for x in data) + "\n]\n")
    print(name, len(data))


# ---- puzzles: [id, position, moves, rating, themes]. The first move is the opponent's.
def puzzles(path):
    rng = random.Random(7)
    plain, sacs = {}, {}
    for p, _ in rows(path):
        r = int(p["Rating"])
        if int(p["RatingDeviation"]) > 110 or int(p["Popularity"]) < 80:
            continue
        item = [p["PuzzleId"], p["FEN"], p["Moves"], r, p["Themes"]]
        b = chess.Board(p["FEN"])
        mv = [chess.Move.from_uci(u) for u in p["Moves"].split()]
        b.push(mv[0])
        if "sacrifice" in p["Themes"] and len(mv) >= 4 and gives(b, mv[1], mv[2:]) >= 1.5:
            sacs.setdefault(r // 100, []).append(item)
        else:
            plain.setdefault(r // 100, []).append(item)
    for name, pool, n in (("puzzles.json", plain, 200), ("sacrifices.json", sacs, 60)):
        out = [x for k in sorted(pool) for x in rng.sample(pool[k], min(n, len(pool[k])))]
        save(name, sorted(out, key=lambda x: x[3]))


# ---- traps: a sacrifice near the king that people like to play and that does not work
def tempting(board):
    king = board.king(not board.turn)
    for m in board.legal_moves:
        if chess.square_distance(m.to_square, king) > 2 or m.promotion:
            continue
        mine, taken = board.piece_type_at(m.from_square), board.piece_type_at(m.to_square)
        if not taken or mine in (chess.PAWN, chess.KING) or VALUE[mine] - VALUE[taken] < 1.5:
            continue
        if board.is_attacked_by(not board.turn, m.to_square):
            yield m


def trap(job):
    from engine.board import Board
    from maia import player as maia
    gid, sans, seed = job
    b, rng, spots = chess.Board(), random.Random(seed), []
    for i, s in enumerate(sans[:70]):
        if i > 14:
            c = list(tempting(b))
            if c:
                spots.append((b.fen(), [m.uci() for m in c]))
        try:
            b.push_san(s)
        except ValueError:
            break
    rng.shuffle(spots)
    for fen, cand in spots[:4]:
        p = maia.predict(1500, [Board.from_fen(fen)], False)
        cand = [(p.get(u, 0), u) for u in cand]
        prob, uci = max(cand)
        if prob < 0.06:
            continue
        b, m = chess.Board(fen), chess.Move.from_uci(uci)
        best = ask(b, 120000, 2)
        if not best or best[0][0] == m or not -60 <= best[0][1] <= 260:
            continue
        sac = ask(b, 120000, only=[m])[0]
        if best[0][1] - sac[1] < 220 or gives(b, m, sac[2][1:]) < 1.5 or gives(b, best[0][0], best[0][2][1:]) >= 1.5:
            continue
        return [gid, fen, uci, best[0][0].uci(), " ".join(x.uci() for x in sac[2][1:6]), round(prob, 3), best[0][1], sac[1]]
    return None


def traps(path, want=420):
    jobs = ((g["id"], g["moves"].split(), i) for i, (p, g) in enumerate(rows(path)) if g.get("variant") == "standard")
    out = []
    with Pool() as pool:
        for r in pool.imap_unordered(trap, jobs, chunksize=4):
            if r:
                out.append(r)
                if len(out) % 60 == 0:
                    print(len(out), flush=True)
            if len(out) >= want:
                pool.terminate()
                break
    save("traps.json", sorted(out, key=lambda x: x[5]))


# ---- Tal's games: {white, black, year, side, moves, moments: [[ply, kind, centipawns lost, best move, points given up]]}
PICKS = [("Tolush", 1957), ("Koblents", 1957), ("Geller", 1958), ("Spassky", 1958), ("Keller", 1959), ("Polugaevsky", 1959),
         ("Smyslov", 1959), ("Fischer", 1959), ("Botvinnik", 1960), ("Unzicker", 1960), ("Najdorf", 1961), ("Olafsson", 1961), ("Hecht", 1962), ("Padevsky", 1963),
         ("Gligoric", 1963), ("Tringov", 1964), ("Vasiukov", 1964), ("Mohrlok", 1962), ("Larsen", 1965), ("Portisch", 1965), ("Bronstein", 1959),
         ("Velimirovic", 1979), ("Spassky", 1979), ("Hjartarson", 1987), ("Flesch", 1981), ("Speelman", 1980), ("Rantanen", 1979), ("Brinck-Claussen", 1967)]


def tal_game(job):
    head, ucis, side = job
    b, moments = chess.Board(), []
    for i, u in enumerate(ucis):
        m = chess.Move.from_uci(u)
        if (i % 2 == 0) == (side == "white") and i >= 14 and b.legal_moves.count() > 3:
            top = ask(b, 500000, 2)
            best, line = top[0][1], top[0][2]
            mine = next((x for x in top if x[0] == m), None) or ask(b, 500000, only=[m])[0]
            future = [chess.Move.from_uci(x) for x in ucis[i + 1:i + 6]]
            given = max(gives(b, m, mine[2][1:]), gives(b, m, future))
            gap = best - top[1][1] if len(top) > 1 else 0
            loss = max(0, best - mine[1])
            retake = i and b.move_stack[-1].to_square == m.to_square
            if given >= 1 and abs(best) < 1500:
                moments.append([i, "sacrifice", loss, line[0].uci(), " ".join(x.uci() for x in mine[2][:6]), given, mine[1]])
            elif loss <= 30 and gap >= 90 and not retake and abs(best) < 900:
                moments.append([i, "key", loss, line[0].uci(), " ".join(x.uci() for x in mine[2][:6]), 0, mine[1]])
        b.push(m)
    return {**head, "side": side, "moves": ucis, "moments": moments}


def tal(paths):
    seen, jobs = set(), []
    for path in paths:
        with open(path, errors="replace") as f:
            while (g := chess.pgn.read_game(f)):
                h = g.headers
                names = h.get("White", "?"), h.get("Black", "?")
                year = h.get("Date", "?")[:4]
                side = "white" if "Tal" in names[0] else "black"
                foe = names[1] if side == "white" else names[0]
                won = h.get("Result") == ("1-0" if side == "white" else "0-1")
                ucis = [m.uci() for m in g.mainline_moves()]
                if not year.isdigit() or not won or len(ucis) < 30 or tuple(ucis[:36]) in seen or not any(n in foe and abs(int(year) - y) <= 1 for n, y in PICKS):
                    continue
                seen.add(tuple(ucis[:36]))
                last = foe.split(",")[0] if "," in foe else foe.split()[-1]
                jobs.append(({"foe": last, "year": int(year), "event": h.get("Event", "?")}, ucis, side))
    print(len(jobs), "games", flush=True)
    with Pool() as pool:
        games = pool.map(tal_game, jobs, chunksize=1)
    save("tal_all.json", games)


# ---- the games worth sitting in on: every sacrifice, and the best of the other hard moves
KEEP = {("Tolush", 83), ("Koblents", 73), ("Tolush", 55), ("Geller", 65), ("Keller", 67), ("Polugaevsky", 67), ("Smyslov", 51), ("Fischer", 67),
        ("Fischer", 66), ("Botvinnik", 93), ("Unzicker", 50), ("Najdorf", 51), ("Olafsson", 75), ("Hecht", 97), ("Padevsky", 55), ("Gligoric", 85),
        ("Tringov", 33), ("Vasiukov", 115), ("Larsen", 73), ("Larsen", 67), ("Portisch", 53), ("Velimirovic", 59), ("Spassky", 63), ("Spassky", 44),
        ("Flesch", 63), ("Hjartarson", 85)}


def select(asked=6):
    with open(os.path.join(OUT, "tal_all.json")) as f:
        games = json.load(f)
    out, seen = [], set()
    for g in sorted(games, key=lambda g: (g["year"], g["foe"])):
        key = g["foe"], len(g["moves"])
        sacs = [m for m in g["moments"] if m[1] == "sacrifice"]
        if key not in KEEP or not sacs or (key == ("Larsen", 73) and max(m[2] for m in sacs) < 100):
            continue
        sacs = sorted(sorted(sacs, key=lambda m: -m[5])[:4])
        rest = sorted((m for m in g["moments"] if m[1] == "key"), key=lambda m: min(abs(m[0] - s[0]) for s in sacs))
        moments = sorted(sacs + rest[:asked - len(sacs)])
        n = sum(1 for x in out if x["foe"] == g["foe"] and x["year"] == g["year"])
        b = chess.Board()
        for u in g["moves"][:sacs[0][0]]:
            b.push_uci(u)
        out.append({"id": f"{g['foe'].lower()}-{g['year']}{'-' + str(n + 1) if n else ''}", "foe": g["foe"], "year": g["year"], "side": g["side"],
                    "fen": b.fen(), "moves": g["moves"], "moments": [m[:4] + [round(m[5])] for m in moments]})
    save("tal.json", out)
    os.remove(os.path.join(OUT, "tal_all.json"))


if __name__ == "__main__":
    {"puzzles": lambda: puzzles(sys.argv[3]), "traps": lambda: traps(sys.argv[3]), "tal": lambda: (tal(sys.argv[3:]), select())}[sys.argv[2]]()
