"""
Teach the network by self-play.

    python -m zero.train --minutes 60

Every generation: play a batch of games against itself, remember them, and train on
positions drawn from the recent ones. The policy learns to predict what the search chose;
the value learns to predict who won. Nothing else is taught: no openings, no piece values.

One shortcut, stated plainly: a game that reaches the move limit is scored by who has more
material left, for at most half the value of a checkmate. Real AlphaZero plays every game
out; with one computer, nearly all early games would end as meaningless draws and learning
would take far longer.

Stop with Ctrl+C at any time; run again to continue from the last generation. The Zero page
of the web app runs this same program and shows the games while they are being played: the
workers write them to zero/state/live_*.json and the trainer writes zero/state/status.json.
"""
import argparse
import json
import multiprocessing as mp
import os
import pickle
import random
import threading
import time

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

import numpy as np  # noqa: E402

from engine.board import Board  # noqa: E402
from engine.movegen import in_check  # noqa: E402
from engine.rules import is_insufficient_material  # noqa: E402
from zero.mcts import Tree, legal, simulate, think  # noqa: E402
from zero.net import MAX_ON, PAD, Net, encode, move_index  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
GENERATIONS = os.path.join(HERE, "generations")
STATE = os.path.join(HERE, "state")
HISTORY = os.path.join(GENERATIONS, "history.json")
STATUS = os.path.join(STATE, "status.json")
STOP = os.path.join(STATE, "stop")
ALIVE = os.path.join(STATE, "app_alive")
MAX_PLIES = 120
# These were chosen by trial, in matches of 400 to 600 games. Starting from a trained network,
# 40 simulations, a rate of 2e-4 and 25 rounds of games made it weaker (35%); the values
# below, with averaging, made it stronger (up to 61%).
LEARNING_RATE = 1e-4
AVERAGE = 0.0015            # the version that plays is a running average of recent weights
KEEP_POSITIONS = 400_000    # recent positions it learns from
FIRST_POSITIONS = 100_000   # collected before the first lesson; a handful of games teaches bad habits
# 60 games once crowned ten versions in a row that were no better: over 1,000 games the last
# scored 50.9% against the first. Luck alone passes this test about one time in fifteen.
TEST_GAMES, TEST_SCORE = 200, 0.55
SHOWN = 6                    # games each worker shows to people watching
WORTH = {'P': 1, 'N': 3, 'B': 3, 'R': 5, 'Q': 9}


def material(board):
    return sum(WORTH.get(p.upper(), 0) * (1 if p.isupper() else -1) for row in board.grid for p in row if p != '.')


def write_json(path, data, tries=1):
    """Replace the file in one step, so a reader never sees half of it. Windows refuses
    while someone is reading the old one: live views just skip that update, and results
    that matter pass `tries` to wait for a moment and try again."""
    tmp = f"{path}.{os.getpid()}.tmp"
    for left in range(tries - 1, -1, -1):
        try:
            with open(tmp, "w") as f:
                json.dump(data, f, indent=1 if tries > 1 else None)
            os.replace(tmp, path)
            return
        except OSError:
            if not left and tries > 1:
                raise
            time.sleep(0.05 if left else 0)


class Window:
    """What an onlooker sees of one worker: a few games in progress, the last few finished."""

    def __init__(self, worker, round_no, games):
        self.path, self.round, self.of = os.path.join(STATE, f"live_{worker}.json"), round_no, games
        self.worker, self.finished, self.done, self.last = worker, [], 0, 0.0

    def show(self, x):
        return {"id": f"{self.round}-{self.worker}-{x['no']}", "moves": x["moves"], "fen": x["tree"].board.to_fen(),
                "values": x["values"], "end": x["end"]}

    def end(self, x):
        self.done += 1
        self.finished = (self.finished + [self.show(x)])[-SHOWN:]

    def update(self, live, force=False):
        if force or time.time() - self.last > 0.3:
            self.last = time.time()
            write_json(self.path, {"round": self.round, "done": self.done, "of": self.of,
                                   "games": [self.show(x) for x in live[:SHOWN]], "finished": self.finished})


def self_play(args):
    """Worker: play n games at once. Returns samples and how the games ended, or None if
    asked to stop. A fifth argument, (worker, round), lets people watch."""
    path, n, sims, seed = args[:4]
    net, g = Net.load(path), np.random.default_rng(seed)
    live = [{"tree": Tree(Board()), "log": [], "ply": 0, "no": i, "moves": [], "values": [], "end": None} for i in range(n)]
    window = Window(*args[4], n) if len(args) > 4 else None
    samples, ends = [], {"mate": 0, "draw": 0, "limit": 0, "plies": 0}
    while live:
        if window and os.path.exists(STOP):
            return None
        simulate(net, [x["tree"] for x in live], sims, noise=g)
        still = []
        for x in live:
            t = x["tree"]
            root, b = t.root, t.board
            pi = root.N / root.N.sum()
            q = float(root.W.sum() / root.N.sum())
            x["values"].append(round(q * (1 if b.side_to_move == 'white' else -1), 2))     # one per position
            x["log"].append((np.array(encode(b), np.int16), np.array([move_index(b, m) for m in root.moves], np.int16),
                             pi.astype(np.float32), b.side_to_move, q))
            w = pi if x["ply"] < 24 else pi ** 4
            x["moves"].append(t.advance(int(g.choice(len(pi), p=w / w.sum()))).uci())
            x["ply"] += 1
            z = None
            if not legal(b):
                z = (1.0 if b.side_to_move == 'black' else -1.0) if in_check(b) else 0.0
                x["end"] = ("white" if z > 0 else "black") if z else "draw"
                ends["mate" if z else "draw"] += 1
            elif b.halfmove_clock >= 100 or t.counts.get(b.hash, 0) >= 2 or is_insufficient_material(b):
                z, x["end"] = 0.0, "draw"
                ends["draw"] += 1
            elif x["ply"] >= MAX_PLIES:
                z = 0.5 * float(np.tanh(material(b) / 8))     # being ahead is good; only mate is worth 1
                x["end"] = "limit"
                ends["limit"] += 1
            if z is None:
                still.append(x)
            else:
                ends["plies"] += x["ply"]
                # mostly who won, partly what the search itself thought: less noisy than the result alone
                samples += [(f, m, p, 0.7 * (z if s == 'white' else -z) + 0.3 * q) for f, m, p, s, q in x["log"]]
                if window:
                    window.end(x)
        live = still
        if window:
            window.update(live, force=not live)
    return samples, ends


def mirror(sample):
    """The same position with left and right swapped: a free extra lesson, valid only once
    nobody can castle (castling is not symmetric)."""
    f, m, p, z = np.asarray(sample[0]), np.asarray(sample[1]), sample[2], sample[3]
    if ((f >= 768) & (f < PAD)).any():
        return sample
    return np.where(f >= 768, f, f ^ 7), np.stack([m[:, 0] ^ 7, ((m[:, 1] - 64) ^ 7) + 64], axis=1), p, z


def train(net, buffer, steps, rng, batch=256, lr=LEARNING_RATE, average=None):
    """`average`: a second network that follows this one slowly. Single steps are noisy; the
    average of many is steadier and plays better."""
    lp = lv = 0.0
    for _ in range(steps):
        rows = [mirror(s) if rng.random() < 0.5 else s for s in rng.choices(buffer, k=batch)]
        x = np.array([r[0] for r in rows], dtype=np.int32)
        sizes = np.array([len(r[1]) for r in rows])
        flat = np.concatenate([np.asarray(r[1], dtype=np.int32) for r in rows])
        starts = np.concatenate([[0], np.cumsum(sizes)[:-1]])
        a, b = net.train_step(x, flat[:, 0], flat[:, 1], np.concatenate([r[2] for r in rows]),
                              np.repeat(np.arange(batch), sizes), starts, np.array([r[3] for r in rows], dtype=np.float32), lr)
        lp, lv = lp + a, lv + b
        if average is not None:
            for k, w in average.p.items():
                w += AVERAGE * (net.p[k] - w)
    return lp / steps, lv / steps


def _match(args):
    """One game, a against b (b None = random mover).
    Returns a's score (1, 0.5 or 0) and how much material a was ahead at the end."""
    a, b, sims, seed = args
    g, r = np.random.default_rng(seed), random.Random(seed)
    A, B = Net.load(a), Net.load(b) if b else None
    a_white = seed % 2 == 0
    board, counts, score = Board(), {}, 0.5
    for ply in range(240):
        if os.path.exists(STOP):
            return None
        moves = legal(board)
        if not moves:
            if in_check(board):
                score = 1.0 if (board.side_to_move == 'black') == a_white else 0.0
            break
        if board.halfmove_clock >= 100 or counts.get(board.hash, 0) >= 2 or is_insufficient_material(board):
            break
        counts[board.hash] = counts.get(board.hash, 0) + 1
        net = A if (board.side_to_move == 'white') == a_white else B
        if net is None:
            m = r.choice(moves)
        else:
            m, _ = think(net, board, counts, sims, g, 1.0 if ply < 6 else 0.0)
        board.make_move(m)
    return score, material(board) * (1 if a_white else -1)


def arena(pool, a, b, games=20, sims=60, seed=0):
    out = pool.map(_match, [(a, b, sims, seed + i) for i in range(games)], chunksize=1)
    if None in out:
        return None
    r = [s for s, _ in out]
    return {"win": r.count(1.0), "draw": r.count(0.5), "loss": r.count(0.0),
            "lead": round(sum(d for _, d in out) / games, 1)}


def best_gen(hist):
    """The version to play with: the last one that beat the best before it."""
    return next((g["gen"] for g in reversed(hist) if g.get("best", True)), hist[-1]["gen"])


def gen_path(i):
    return os.path.join(GENERATIONS, f"gen_{i:04d}.npz")


class Status:
    """Tells the web app what the trainer is doing."""

    def __init__(self, minutes, gen, total):
        self.data = {"phase": "starting", "started": time.time(), "ends": time.time() + minutes * 60,
                     "gen": gen, "games": total, "rounds": 0, "last": None}

    def set(self, **kw):
        self.data.update(kw, updated=time.time())
        write_json(STATUS, self.data, tries=60)


def _stop_with_parent():
    """Started by the web app, which touches a file every two seconds while it lives. When
    that stops for a while, finish. Several misses in a row are needed, so waking a
    sleeping laptop is not mistaken for the app having closed.

    (Watching a pipe from the app would be simpler, but on Windows a pending read on
    standard input freezes every worker process while it starts.)"""
    def watch():
        misses = 0
        while misses < 5:
            time.sleep(2)
            try:
                misses = misses + 1 if time.time() - os.path.getmtime(ALIVE) > 10 else 0
            except OSError:
                misses += 1
        open(STOP, "w").close()
    threading.Thread(target=watch, daemon=True).start()


def save_latest(net, path):
    """Written beside the old file and swapped in, so being killed cannot damage it."""
    net.save(path + ".new.npz", full=True)
    os.replace(path + ".new.npz", path)


def main():
    ap = argparse.ArgumentParser()
    cores = os.cpu_count() or 2
    ap.add_argument("--minutes", type=float, default=60)
    ap.add_argument("--games", type=int, default=96, help="self-play games per generation")
    ap.add_argument("--sims", type=int, default=96)
    ap.add_argument("--workers", type=int, default=max(1, cores - (1 if cores > 2 else 0)))
    ap.add_argument("--test-every", type=int, default=20, help="play the best version every N rounds")
    ap.add_argument("--from-app", action="store_true", help="stop when the web app closes")
    a = ap.parse_args()
    os.makedirs(GENERATIONS, exist_ok=True)
    os.makedirs(STATE, exist_ok=True)
    for name in os.listdir(STATE):
        if name == "stop" or name.startswith("live_") or name.endswith(".tmp"):
            try:
                os.remove(os.path.join(STATE, name))
            except OSError:
                if name == "stop":
                    raise
    if a.from_app:
        _stop_with_parent()
        if hasattr(os, "nice"):
            os.nice(10)                       # the person playing comes first
    # latest.npz learns, player.npz (its running average) plays
    latest, player, bufp, metap = (os.path.join(STATE, n) for n in ("latest.npz", "player.npz", "games.pkl", "progress.json"))
    hist = json.load(open(HISTORY)) if os.path.exists(HISTORY) else []
    meta, buffers, avg = {}, [], None
    if os.path.exists(metap) and os.path.exists(latest) and os.path.exists(player):
        meta = json.load(open(metap))
    if meta and meta["gen"] >= (hist[-1]["gen"] if hist else 0):       # carry on where training stopped
        gen, total, net, avg = meta["gen"], meta["games"], Net.load(latest), Net.load(player)
        if os.path.exists(bufp):
            with open(bufp, "rb") as f:
                buffers = pickle.load(f)
    elif hist:                                # start from the best saved version
        gen, total = hist[-1]["gen"], hist[-1]["games"]
        net = Net.load(gen_path(best_gen(hist)))
    else:
        net, gen, total = Net(), 0, 0
        net.save(gen_path(0))
        hist = [{"gen": 0, "games": 0, "best": True}]
        write_json(HISTORY, hist, tries=60)
    if not meta or avg is None:
        avg = net.copy()
    save_latest(net, latest)
    save_latest(avg, player)
    worse, tested = meta.get("worse", 0), meta.get("tested", hist[-1]["gen"])
    positions = sum(len(b) for b in buffers)
    status = Status(a.minutes, gen, total)
    status.set(positions=positions, needed=FIRST_POSITIONS, best=best_gen(hist))
    rng, start = random.Random(time.time()), time.time()
    stopped = lambda: os.path.exists(STOP)

    def remember():
        write_json(metap, {"gen": gen, "games": total, "worse": worse, "tested": tested}, tries=60)

    def save_games():
        with open(bufp + ".tmp", "wb") as f:
            pickle.dump(buffers, f, pickle.HIGHEST_PROTOCOL)
        os.replace(bufp + ".tmp", bufp)

    def examine(pool):
        """Play the best version so far. Only a better one replaces it. None if stopped."""
        nonlocal net, avg, worse, tested
        best = best_gen(hist)
        status.set(phase="testing", best=best)
        candidate = os.path.join(STATE, "candidate.npz")
        avg.save(candidate)
        v = arena(pool, candidate, gen_path(best), games=TEST_GAMES, seed=rng.randrange(10 ** 6) * 2)
        if not v:
            return
        score = (v["win"] + v["draw"] / 2) / TEST_GAMES
        rec = {"gen": gen, "games": total, "vs": best, "vs_best": v, "best": score >= TEST_SCORE}
        if rec["best"]:
            avg.save(gen_path(gen))           # the file first, then the record that points to it
            hist.append(rec)
            write_json(HISTORY, hist, tries=60)
        worse, tested = worse + 1 if score < 0.45 else 0, gen
        back = worse >= 2
        if back:                              # clearly worse twice running: a wrong turn, so go back
            net, avg, worse = Net.load(gen_path(best)), Net.load(gen_path(best)), 0
            save_latest(net, latest)
            save_latest(avg, player)
        remember()
        status.set(best=best_gen(hist), test={**rec, "back": back})
        print("  tested:", rec, "going back to the best" if back else "", flush=True)

    with mp.Pool(a.workers) as pool:
        while time.time() - start < a.minutes * 60 and not stopped():
            t0 = time.time()
            per = max(1, a.games // a.workers)
            status.set(phase="playing")
            out = pool.map(self_play, [(player, per, a.sims, rng.randrange(2 ** 31), (w, gen + 1)) for w in range(a.workers)], chunksize=1)
            if None in out:
                break
            fresh = [s for smp, _ in out for s in smp]
            ends = {k: sum(e[k] for _, e in out) for k in ("mate", "draw", "limit", "plies")}
            gen, total = gen + 1, total + per * a.workers
            buffers.append(fresh)
            positions += len(fresh)
            while positions - len(buffers[0]) >= KEEP_POSITIONS:
                positions -= len(buffers.pop(0))
            t1, lp, lv = time.time(), 0.0, 0.0
            learned = positions >= FIRST_POSITIONS
            if learned:
                status.set(phase="learning")
                lp, lv = train(net, [s for b in buffers for s in b], max(1, len(fresh) * 3 // 256), rng, average=avg)
                save_latest(net, latest)
                save_latest(avg, player)
            else:
                tested = gen                  # nothing new to test yet
            remember()
            if gen % 4 == 0:                  # large, so not every round
                save_games()
            status.set(gen=gen, games=total, rounds=status.data["rounds"] + 1, positions=positions,
                       last={"mate": ends["mate"], "draw": ends["draw"], "limit": ends["limit"]})
            print(f"gen {gen}: {total} games so far, {ends['mate']} mates {ends['draw']} draws {ends['limit']} at the limit, "
                  + (f"policy {lp:.2f} value {lv:.3f}" if learned else f"collecting, {positions} positions")
                  + f", played {t1 - t0:.0f}s trained {time.time() - t1:.0f}s", flush=True)
            if gen - tested >= a.test_every:
                examine(pool)
        if not stopped() and gen - tested >= 3:
            examine(pool)
        save_games()
        status.set(phase="stopped" if stopped() else "done")


if __name__ == "__main__":
    main()
