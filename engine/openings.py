"""
Opening book: why the bots do not play the same opening every game.

An alpha-beta search is deterministic, so from the start position it finds the same
"best" first move every time. Human opponents vary, and so should these. Each line below
is a real, named opening. A bot follows any line whose positions match the board, picked
at random but weighted by its taste, and avoids the openings it played recently.

Positions are looked up by Zobrist hash without the en passant square, so transpositions
(the same position reached in a different move order) stay in the book.
"""
import random

from engine.board import Board, ZOBRIST_EP_FILE
from engine.movegen import generate_legal_moves
from engine.notation import to_san

# name | moves that define the opening | how it usually continues | tags
# tags: sharp, solid, gambit (a gambit is also sharp); "white"/"black" says whose opening it is
# when that is not simply the side that plays the last defining move
_LINES = """
Italian Game | e4 e5 Nf3 Nc6 Bc4 | Bc5 c3 Nf6 d3 d6 O-O O-O | solid
Evans Gambit | e4 e5 Nf3 Nc6 Bc4 Bc5 b4 | Bxb4 c3 Ba5 d4 exd4 O-O | gambit
Two Knights Defence | e4 e5 Nf3 Nc6 Bc4 Nf6 | d3 Be7 O-O O-O Re1 d6 | solid
Two Knights: Fried Liver Attack | e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 | Kxf7 Qf3+ Ke6 Nc3 | gambit
Two Knights: Main Line | e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 | Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 | sharp
Scotch Game | e4 e5 Nf3 Nc6 d4 exd4 Nxd4 | Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 | sharp
Scotch Gambit | e4 e5 Nf3 Nc6 d4 exd4 Bc4 | Nf6 e5 d5 Bb5 Ne4 Nxd4 | gambit
Goring Gambit | e4 e5 Nf3 Nc6 d4 exd4 c3 | dxc3 Nxc3 Bb4 Bc4 d6 | gambit
Ruy Lopez | e4 e5 Nf3 Nc6 Bb5 | a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 | solid
Ruy Lopez: Berlin Defence | e4 e5 Nf3 Nc6 Bb5 Nf6 | O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 | solid
Ruy Lopez: Exchange | e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 | dxc6 O-O f6 d4 exd4 | solid
Four Knights Game | e4 e5 Nf3 Nc6 Nc3 Nf6 | Bb5 Bb4 O-O O-O d3 d6 | solid
Vienna Game | e4 e5 Nc3 | Nf6 f4 d5 fxe5 Nxe4 Nf3 | sharp
King's Gambit Accepted | e4 e5 f4 exf4 | Nf3 g5 h4 g4 Ne5 Nf6 | gambit white
King's Gambit Declined | e4 e5 f4 Bc5 | Nf3 d6 c3 Nf6 d4 exd4 cxd4 | sharp
Danish Gambit | e4 e5 d4 exd4 c3 | dxc3 Bc4 cxb2 Bxb2 d5 Bxd5 Nf6 | gambit
Petrov Defence | e4 e5 Nf3 Nf6 | Nxe5 d6 Nf3 Nxe4 d4 d5 | solid
Philidor Defence | e4 e5 Nf3 d6 | d4 exd4 Nxd4 Nf6 Nc3 Be7 | solid
Sicilian Defence | e4 c5 | Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 | sharp
Sicilian: Najdorf | e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 | Bg5 e6 f4 Be7 Qf3 Qc7 | sharp
Sicilian: Dragon | e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 | Be3 Bg7 f3 O-O Qd2 Nc6 | sharp
Sicilian: Sveshnikov | e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 | Ndb5 d6 Bg5 a6 Na3 b5 | sharp
Sicilian: Alapin | e4 c5 c3 | d5 exd5 Qxd5 d4 Nf6 Nf3 | solid
Sicilian: Smith-Morra Gambit | e4 c5 d4 cxd4 c3 | dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 | gambit
Closed Sicilian | e4 c5 Nc3 | Nc6 g3 g6 Bg2 Bg7 d3 d6 | solid
French Defence | e4 e6 | d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 | sharp
French: Winawer | e4 e6 d4 d5 Nc3 Bb4 | e5 c5 a3 Bxc3+ bxc3 Ne7 | sharp
French: Advance | e4 e6 d4 d5 e5 | c5 c3 Nc6 Nf3 Qb6 | solid
Caro-Kann Defence | e4 c6 | d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 | solid
Caro-Kann: Advance | e4 c6 d4 d5 e5 | Bf5 Nf3 e6 Be2 c5 | solid
Scandinavian Defence | e4 d5 | exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 | solid
Alekhine Defence | e4 Nf6 | e5 Nd5 d4 d6 Nf3 Bg4 | sharp
Pirc Defence | e4 d6 d4 Nf6 Nc3 g6 | f4 Bg7 Nf3 O-O Bd3 | sharp
Modern Defence | e4 g6 | d4 Bg7 Nc3 d6 Be3 a6 | sharp
Queen's Gambit Declined | d4 d5 c4 e6 | Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 | solid
Queen's Gambit Accepted | d4 d5 c4 dxc4 | Nf3 Nf6 e3 e6 Bxc4 c5 | solid
Slav Defence | d4 d5 c4 c6 | Nf3 Nf6 Nc3 dxc4 a4 Bf5 | solid
Albin Countergambit | d4 d5 c4 e5 | dxe5 d4 Nf3 Nc6 g3 | gambit
London System | d4 d5 Bf4 | Nf6 e3 e6 Nf3 c5 c3 Nc6 | solid
London System | d4 Nf6 Bf4 | e6 e3 c5 Nf3 d5 c3 | solid
Blackmar-Diemer Gambit | d4 d5 e4 | dxe4 Nc3 Nf6 f3 exf3 Nxf3 | gambit
King's Indian Defence | d4 Nf6 c4 g6 Nc3 Bg7 | e4 d6 Nf3 O-O Be2 e5 O-O | sharp
Grunfeld Defence | d4 Nf6 c4 g6 Nc3 d5 | cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 | sharp
Nimzo-Indian Defence | d4 Nf6 c4 e6 Nc3 Bb4 | e3 O-O Bd3 d5 Nf3 c5 | solid
Queen's Indian Defence | d4 Nf6 c4 e6 Nf3 b6 | g3 Ba6 b3 Bb4+ Bd2 Be7 | solid
Benoni Defence | d4 Nf6 c4 c5 d5 | e6 Nc3 exd5 cxd5 d6 e4 g6 | sharp
Benko Gambit | d4 Nf6 c4 c5 d5 b5 | cxb5 a6 bxa6 Bxa6 Nc3 d6 | gambit
Budapest Gambit | d4 Nf6 c4 e5 | dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ | gambit
Dutch Defence | d4 f5 | g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O | sharp
Dutch: Staunton Gambit | d4 f5 e4 | fxe4 Nc3 Nf6 Bg5 Nc6 | gambit
Trompowsky Attack | d4 Nf6 Bg5 | Ne4 Bf4 d5 e3 | sharp
English Opening | c4 e5 | Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 | solid
English: Symmetrical | c4 c5 | Nf3 Nf6 Nc3 Nc6 g3 g6 | solid
Reti Opening | Nf3 d5 c4 | e6 g3 Nf6 Bg2 Be7 O-O O-O | solid
King's Indian Attack | Nf3 d5 g3 | Nf6 Bg2 e6 O-O Be7 d3 O-O | solid
Bird's Opening | f4 | d5 Nf3 Nf6 e3 g6 | sharp
Bird: From's Gambit | f4 e5 | fxe5 d6 exd6 Bxd6 Nf3 | gambit
Caro-Kann: Alien Gambit | e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 e6 Bd3 Bd6 O-O Rf8 Re1 Kg8 Ne5 | gambit
Caro-Kann: Alien Gambit | e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 Bg4 Ne5+ Ke8 Nxg4 Nxg4 Qxg4 | gambit
Caro-Kann: Alien Gambit | e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 c5 Bc4+ | gambit
Caro-Kann: Martian Gambit | e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng5 Bg6 N1f3 h6 Ne6 | fxe6 Ne5 | gambit
Halloween Gambit | e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5 | Nxe5 d4 Ng6 e5 Ng8 Bc4 | gambit
Petrov: Cochrane Gambit | e4 e5 Nf3 Nf6 Nxe5 d6 Nxf7 | Kxf7 d4 | gambit
Petrov: Stafford Gambit | e4 e5 Nf3 Nf6 Nxe5 Nc6 | Nxc6 dxc6 d3 Bc5 | gambit
Two Knights: Traxler Counterattack | e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5 | Nxf7 Bxf2+ Kxf2 Nxe4+ Kg1 Qh4 | gambit
Latvian Gambit | e4 e5 Nf3 f5 | Nxe5 Qf6 d4 d6 Nc4 fxe4 | gambit
Englund Gambit | d4 e5 | dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ | gambit
Sicilian: Wing Gambit | e4 c5 b4 | cxb4 a3 | gambit
Larsen's Opening | b3 | e5 Bb2 Nc6 e3 Nf6 | solid
"""

# What to expect, for the openings that give material away. Shown before you learn one.
NOTES = {
    "Caro-Kann: Alien Gambit": "You give a knight for a pawn on move 6 to drag the king out. Black is better with perfect play, but few players find it. After 7.Nf3, watch for Ne5+.",
    "Caro-Kann: Martian Gambit": "A knight lands on e6 and the king is stuck in the middle. Unsound on paper, awkward to face.",
    "Two Knights: Fried Liver Attack": "A knight for a pawn and a king hunt in the centre. One of the sacrifices that really is dangerous.",
    "Two Knights: Traxler Counterattack": "Black ignores the threat to f7 and attacks the white king instead. Wild for both sides.",
    "Halloween Gambit": "A whole knight for a pawn centre that chases Black's knights away. Unsound, but it asks hard questions.",
    "Petrov: Cochrane Gambit": "A knight for two pawns and an exposed king. You play for a long attack, not a quick mate.",
    "Petrov: Stafford Gambit": "One pawn for fast development and traps. If White knows it, White is simply better.",
    "Evans Gambit": "One pawn to win time for a big centre. A sound, classic attacking gambit.",
    "King's Gambit Accepted": "A pawn to open the f-file towards the king. Your own king gets airy too.",
    "Danish Gambit": "Two pawns for two bishops pointing at the king. Play fast or the pawns will tell.",
    "Englund Gambit": "A pawn for one good trap. If White sees it, Black is just worse.",
}


class Line:
    __slots__ = ("id", "name", "tags", "sans", "ucis", "named_at")

    def __init__(self, idx, name, tags, sans, ucis, named_at):
        self.id, self.name, self.tags = idx, name, tags
        self.sans, self.ucis, self.named_at = sans, ucis, named_at


def key(board):
    """The board's hash, ignoring which pawn just moved two squares."""
    return board.hash ^ ZOBRIST_EP_FILE[board.en_passant[1]] if board.en_passant else board.hash


def _parse_san(board, san):
    legal = generate_legal_moves(board)
    want = san.rstrip("+#")
    for m in legal:
        if to_san(board, m, legal).rstrip("+#") == want:
            return m
    raise ValueError(f"book move {san} is not legal")


def _build():
    lines, moves_at, names = [], {}, {}
    for raw in _LINES.strip().splitlines():
        name, define, cont, tags = (x.strip() for x in raw.split("|"))
        define, cont = define.split(), cont.split()
        tags = set(tags.split())
        if "gambit" in tags:
            tags.add("sharp")
        board, ucis, sans = Board(), [], define + cont
        line = Line(len(lines), name, frozenset(tags), sans, ucis, len(define))
        for i, san in enumerate(sans):
            try:
                m = _parse_san(board, san)
            except ValueError as e:
                raise ValueError(f"{name}, move {i + 1}: {e}") from None
            moves_at.setdefault(key(board), []).append((m.uci(), line))
            ucis.append(m.uci())
            board.make_move(m)
            if i + 1 == len(define):
                names.setdefault(key(board), name)
        lines.append(line)
    return lines, moves_at, names


LINES, _MOVES_AT, _NAMES = _build()


def name_of(keys):
    """The most specific opening name reached by a game, given key() of its positions in order."""
    for h in reversed(keys):
        if h in _NAMES:
            return _NAMES[h]
    return None


def book_moves(board, only=None):
    """{uci: [lines]} the book knows here; `only` keeps the lines of one named opening."""
    out = {}
    for uci, line in _MOVES_AT.get(key(board), ()):
        if only is None or line.name == only:
            out.setdefault(uci, []).append(line)
    return out


def _family(name):
    return name.split(":")[0]


def pick(board, taste=None, recent=(), only=None, rng=random):
    """Choose a book move, or None when out of book.

    taste:  {tag: weight}, e.g. {"gambit": 4} for a bot that loves gambits.
    recent: opening names played lately, newest first; their lines become unlikely.
    only:   the opening the player asked to practise; followed for as long as it matches."""
    options = book_moves(board, only) if only else {}
    if not options:
        options = book_moves(board)
    if not options:
        return None
    taste = taste or {}
    seen = {}
    for age, name in enumerate(recent):
        seen.setdefault(name, age)
        seen.setdefault(_family(name), age)
    # Every move first gets its best line's weight, so a first move with thirty lines
    # behind it (1. e4) does not drown out one with three.
    weights = {}
    for uci, lines in options.items():
        scored = []
        for ln in lines:
            w = 1.0
            for tag in ln.tags:
                w *= taste.get(tag, 1.0)
            if ln.name in seen:
                w *= 0.04
            elif _family(ln.name) in seen:
                w *= 0.25
            scored.append(w)
        weights[uci] = (sum(scored) / len(scored)) * len(scored) ** 0.5
    ucis = list(weights)
    return rng.choices(ucis, [weights[u] for u in ucis])[0]


def catalogue():
    """For the menu: every opening once, with its first moves and character."""
    out = {}
    for ln in LINES:
        if ln.name in out:
            continue
        kind = "gambit" if "gambit" in ln.tags else "sharp" if "sharp" in ln.tags else "solid"
        moves = " ".join((f"{i // 2 + 1}.{s}" if i % 2 == 0 else s) for i, s in enumerate(ln.sans[:ln.named_at]))
        side = next((t for t in ("white", "black") if t in ln.tags), "white" if ln.named_at % 2 else "black")
        out[ln.name] = {"name": ln.name, "moves": moves, "kind": kind, "side": side, "note": NOTES.get(ln.name)}
    return sorted(out.values(), key=lambda o: o["name"])
