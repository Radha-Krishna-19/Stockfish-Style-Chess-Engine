"""
Openings explained move by move: what each move is for, every common answer, and what to do about it.

A lesson is a text file (see danish.txt) plus a .json next to it with what tools/build_lessons.py measured:
Stockfish's score after each move, and how often people of each rating choose each answer (Maia).
Openings without a lesson yet still show their lines, without the words.
"""
import functools
import json
import os

from engine.board import Board
from engine.movegen import generate_legal_moves
from engine.notation import to_san

_DIR = os.path.dirname(os.path.abspath(__file__))
RATINGS = (1100, 1300, 1500, 1700, 1900)


def parse(path):
    """(the @ lines, the moves): each move is {san, up, ask, name, words, arrows, same}, `up` the index of the move before."""
    head, nodes, stack = {}, [], []
    with open(path, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            line = line.rstrip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("@"):
                k, _, v = line[1:].partition(" ")
                head[k] = v
                continue
            depth = len(line) - len(line.lstrip(" "))
            if depth > len(stack):
                raise ValueError(f"{path}:{n}: indented too far")
            move, name, words, more = ([x.strip() for x in line.split("|")] + ["", "", ""])[:4]
            same = more[2:].split() if more.startswith("=>") else None
            stack[depth:] = [len(nodes)]
            nodes.append({"san": move.rstrip("? "), "up": stack[depth - 1] if depth else None, "ask": move.endswith("?"), "name": name or None,
                          "words": words, "arrows": [] if same else more.split(), "same": same})
    return head, nodes


def _play(nodes):
    """Add uci and fen to every move. Raises if one is not legal."""
    boards = []
    for x in nodes:
        b = (boards[x["up"]] if x["up"] is not None else Board()).copy()
        legal = generate_legal_moves(b)
        move = next((m for m in legal if to_san(b, m, legal) == x["san"]), None)
        if move is None:
            raise ValueError(f"{x['san']} is not possible here")
        b.make_move(move)
        boards.append(b)
        x["uci"], x["fen"] = move.uci(), b.to_fen()
    return nodes


def line_of(nodes, i):
    """The moves up to and including node i, in SAN."""
    out = []
    while i is not None:
        out.append(nodes[i]["san"])
        i = nodes[i]["up"]
    return out[::-1]


def _files():
    return [os.path.join(_DIR, f) for f in sorted(os.listdir(_DIR)) if f.endswith(".txt")]


@functools.lru_cache(maxsize=1)
def written():
    """{name: lesson} for every opening with a lesson."""
    out = {}
    for path in _files():
        head, nodes = parse(path)
        _play(nodes)
        try:
            with open(path[:-4] + ".json", encoding="utf-8") as f:
                seen = json.load(f)
        except OSError:
            seen = {}
        at = {" ".join(line_of(nodes, i)): i for i in range(len(nodes))}
        for line, i in at.items():
            m = seen.get(line, {})
            x = nodes[i]
            x["score"], x["share"] = m.get("score"), m.get("share")
            if x["same"]:
                x["same"] = at[" ".join(x["same"])]
        out[head["name"]] = {**head, "words": True, "nodes": nodes}
    return out


def leaves(nodes):
    """The index of the last move of every line."""
    inner = {x["up"] for x in nodes}
    return [i for i in range(len(nodes)) if i not in inner]


def _plain(name, side):
    """The lines of an opening nobody has written about yet."""
    from engine import openings, romantic
    lines, note, against = [], "", None
    for s, _, title, versus, define, more, _, text in romantic.rows():
        if title == name:
            lines.append([*define, *more])
            note, against, side = note or text, versus, s
    if not lines:
        c = openings.course(name)
        if c is None:
            return None
        return _from_course(name, side, c)
    nodes, seen = [], {}
    for sans in lines:
        up = None
        for s in sans:
            k = (up, s)
            if k not in seen:
                seen[k] = len(nodes)
                nodes.append({"san": s, "up": up, "ask": False, "name": None, "words": "", "arrows": [], "same": None, "score": None, "share": None})
            up = seen[k]
    return {"name": name, "side": side, "idea": note, "words": False, "nodes": _play(nodes)}


def _from_course(name, side, c, most=400):
    """Every line of a course from the opening book, as one tree."""
    from engine import openings
    nodes = []

    def walk(board, up, depth, before):
        k = openings.key(board)
        if k in before or depth > 24:
            return
        for uci in sorted(c.moves.get(k, ())):
            if len(nodes) >= most:
                return
            legal = generate_legal_moves(board)
            m = next((x for x in legal if x.uci() == uci), None)
            if m is None:
                continue
            b = board.copy()
            b.make_move(m)
            nodes.append({"san": to_san(board, m, legal), "up": up, "ask": False, "name": None, "words": "", "arrows": [], "same": None, "score": None,
                          "share": None, "uci": uci, "fen": b.to_fen()})
            walk(b, len(nodes) - 1, depth + 1, before | {k})
    walk(Board(), None, 0, frozenset())
    return {"name": name, "side": side, "idea": openings.NOTES.get(name, ""), "words": False, "nodes": nodes}


@functools.lru_cache(maxsize=64)
def lesson(name, side="white"):
    """Everything about one opening, or None."""
    return written().get(name) or _plain(name, side)


def practice_lines():
    """For playing an opening out: {name: [line, ...]}, only lines that reach what the opening is about."""
    return {name: [line_of(x["nodes"], i) for i in leaves(x["nodes"])] for name, x in written().items()}
