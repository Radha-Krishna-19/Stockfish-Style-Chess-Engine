"""
A romantic repertoire: a gambit or a sacrifice against nearly everything.

The choice of openings follows Witty Alien's video "Romantic Opening Repertoire for White
and Black" (youtu.be/zmGrC6HLC1U). The lines were written out again here and every move was
checked with Stockfish; where a line in the video loses by force to one good answer, the
strongest attacking move from the same position stands instead.

name | against | moves that define it | how it goes on | pace | note
pace "fast": only for bullet and blitz, because a calm opponent refutes it.
Lines with the same name belong to one opening. A learner has one move in each position.
"""
import functools

WHITE = """
Alien Gambit | Caro-Kann | e4 c6 d4 d5 Nd2 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 Bg4 Ne5+ Kg8 Bc4+ Kh7 Qd3+ | fast | A knight for a pawn, to drag the king out on move 6. Bring everyone: Nf3, Bd3, castle, Re1, Ne5. With best play Black is better, but the natural 7...Bg4 already loses.
Alien Gambit | Caro-Kann | e4 c6 d4 d5 Nd2 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 Bf5 Ne5+ Kg8 Bc4+ e6 g4 b5 Bb3 Be4 Bxe6+ Kh7 g5 Bxh1 g6#
Alien Gambit | Caro-Kann | e4 c6 d4 d5 Nd2 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 Nbd7 Bd3 e6 O-O Bd6 Re1 Re8 Ne5+ Bxe5 dxe5 Nd5 Qh5+ Kg8 Bxh6
Alien Gambit | Caro-Kann | e4 c6 d4 d5 Nd2 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 e6 Bd3 Bd6 O-O Rf8 Re1 Kg8 Ne5
Alien Gambit | Caro-Kann | e4 c6 d4 d5 Nd2 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 c5 Bc4+ e6 O-O
Martian Gambit | Caro-Kann with 4...Bf5 | e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Ng5 Bg6 N1f3 h6 Ne6 | fxe6 Ne5 Bh7 Bc4 Nf6 Bxe6 Qxd4 Bf7+ | fast | A knight on e6 jams Black's whole position. Ne5 and Bc4 follow, and the king stays in the middle. Unsound on paper, awful to face with the clock running.
Martian Gambit | Caro-Kann with 4...Bf5 | e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Ng5 Bg6 N1f3 h6 Ne6 | fxe6 Ne5 Bh7 Bc4 Nd7 Qe2 Nxe5 dxe5
Martian Gambit | Caro-Kann with 4...Bf5 | e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Ng5 Bg6 N1f3 h6 Ne6 | fxe6 Ne5 Bh7 Bc4 Qd6 O-O
Smith-Morra Gambit | Sicilian | e4 c5 d4 cxd4 c3 | dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O a6 Re1 b5 Nd5 exd5 exd5+ | any | One pawn for quick development and open lines. Sound enough for any game. Remember the knight sacrifice on d5 when Black's king is still in the middle.
Smith-Morra Gambit | Sicilian | e4 c5 d4 cxd4 c3 | dxc3 Nxc3 Nc6 Nf3 e6 Bc4 a6 O-O Nf6 e5 Ng4 Qe2
Smith-Morra Gambit | Sicilian | e4 c5 d4 cxd4 c3 | dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7 Rd1
Smith-Morra Gambit | Sicilian | e4 c5 d4 cxd4 c3 | d3 Bxd3 Nc6 c4 d6 Nc3 g6 h3 Bg7 Nf3 Nf6 O-O O-O Be3
Smith-Morra Gambit | Sicilian | e4 c5 d4 cxd4 c3 | Nf6 e5 Nd5 Nf3 Nc6 Bc4 Nb6 Bb3
Smith-Morra Gambit | Sicilian | e4 c5 d4 cxd4 c3 | d5 exd5 Qxd5 cxd4 Nc6 Nf3 Bg4 Nc3
Leonhardt Gambit | Scandinavian | e4 d5 exd5 Qxd5 Nc3 Qa5 b4 | Qxb4 Rb1 Qa5 Rb5 Qa6 Nf3 c6 Rg5 Qb6 Bc4 | any | A pawn to chase the queen around while your pieces come out. The rook swings along the fifth rank to g5.
Leonhardt Gambit | Scandinavian | e4 d5 exd5 Qxd5 Nc3 Qa5 b4 | Qxb4 Rb1 Qd6 d4 Nf6 Nf3 a6 Bc4
Bonjour Gambit | French, Rubinstein | e4 e6 d4 d5 Nd2 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 Nbd7 Bd3 Bd6 O-O Re8 Re1 Kg8 Ne5 Bxe5 dxe5 | fast | The Alien Gambit against the French. Same setup: Bd3, castle, Re1, Ne5. Black has a whole knight more, so keep this for fast games.
Bongcloud Attack | French, Tarrasch | e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 f4 c5 c3 Nc6 Ndf3 | cxd4 cxd4 Qb6 Bd3 Nxd4 Nxd4 Qxd4 Nf3 Qb6 Ke2 Be7 Be3 Qd8 h4 O-O Qc2 | fast | You give the d4 pawn for space and a lead, then play Ke2 so that Be3 hits the queen. It is as cheeky as it looks.
Bongcloud Attack | French, Tarrasch | e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 f4 c5 c3 Nc6 Ndf3 | cxd4 cxd4 Qb6 Bd3 Nxd4 Nxd4 Qxd4 Nf3 Qb6 Ke2 Nc5 Be3
Danish Gambit | 1...e5 | e4 e5 d4 exd4 c3 | dxc3 Bc4 cxb2 Bxb2 d5 Bxd5 Nf6 Nc3 Nxd5 Nxd5 | fast | Two pawns for two bishops aimed at the king. Great in bullet; in slower games 5...d5 gives the pawns back and the fun is over.
Danish Gambit | 1...e5 | e4 e5 d4 exd4 c3 | dxc3 Bc4 cxb2 Bxb2 Nf6 Nc3 Nc6 Nf3 d6 Qb3
Danish Gambit | 1...e5 | e4 e5 d4 exd4 c3 | dxc3 Bc4 cxb2 Bxb2 Bb4+ Nc3 Nf6 Ne2
Danish Gambit | 1...e5 | e4 e5 d4 exd4 c3 | d5 exd5 Qxd5 cxd4 Nc6 Nf3 Bg4 Be2
Modern: h4 Attack | Modern, 1...g6 | e4 g6 h4 | Bg7 h5 gxh5 Nc3 Nf6 e5 Ng4 d4 d6 Rxh5 dxe5 Rg5 exd4 Rxg4 Bxg4 Qxg4 dxc3 Qxg7 | any | The pawn on g6 is a hook, so the h-pawn runs at it. Nc3 first, to stop ...d5, then the rook joins along the fifth rank. Perfectly playable.
Modern: h4 Attack | Modern, 1...g6 | e4 g6 h4 | Bg7 h5 gxh5 Nc3 d6 d4 Nf6 Be2
Modern: h4 Attack | Modern, 1...g6 | e4 g6 h4 | h5 d4 Bg7 Nc3 d6 Nf3
Modern: h4 Attack | Modern, 1...g6 | e4 g6 h4 | Nf6 e5 Nh5 d4 d6 Bc4
Owen: a4 Attack | Owen, 1...b6 | e4 b6 a4 | Bb7 Nc3 e6 Nf3 Bb4 e5 a5 d4 | any | The a-pawn asks b6 a question and makes room for the rook. Sound, and nobody prepares for it.
Alekhine: Rook Swing | Alekhine | e4 Nf6 e5 Nd5 c4 Nb6 a4 | a5 Ra3 e6 c5 Bxc5 Qg4 | any | Chase the knight, push the a-pawn, then swing the rook along the third rank. When 6...e6 attacks it, c5 and Qg4 hit g7.
Alekhine: Rook Swing | Alekhine | e4 Nf6 e5 Nd5 c4 Nb6 a4 | a5 Ra3 d6 exd6 exd6 Re3+ Be7
Alekhine: Rook Swing | Alekhine | e4 Nf6 e5 Nd5 c4 Nb6 a4 | d5 c5 N6d7 d4
Alekhine: Rook Swing | Alekhine | e4 Nf6 e5 Nd5 c4 Nb6 a4 | d6 a5 N6d7 exd6
"""
# Against the Scandinavian he also plays this one, but only in bullet. It starts differently
# from the Leonhardt Gambit, so it is learned on its own.
ALONE = """
Viking Gambit | Scandinavian, bullet | e4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 Bg4 Ne5+ Kg8 Nxg4 | fast | The Alien Gambit without d4 and c6, which is one move worse for you. Bullet only; otherwise play the Leonhardt.
Viking Gambit | Scandinavian, bullet | e4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 | Kxf7 Nf3 Nc6 Bc4+ e6 O-O
"""
BLACK = """
Elephant Gambit | 1.e4 e5 2.Nf3 | e4 e5 Nf3 d5 | exd5 e4 Nd4 Qxd5 Nb3 Qe5 Nc3 Nf6 Be2 Nc6 O-O Bd6 g3 Bh3 Re1 O-O-O | any | Strike in the centre on move 2, then ...e4 kicks the knight. The queen on e5 stops d4. White is only a little better with best play.
Elephant Gambit | 1.e4 e5 2.Nf3 | e4 e5 Nf3 d5 | exd5 e4 Ng1 Qxd5 Nc3 Qe5 Qe2 Nf6 d3 Bb4
Elephant Gambit | 1.e4 e5 2.Nf3 | e4 e5 Nf3 d5 | exd5 e4 Qe2 Nf6 d3 Qxd5 Nfd2 Nc6 dxe4 Qe5
Elephant Gambit | 1.e4 e5 2.Nf3 | e4 e5 Nf3 d5 | exd5 e4 Ne5 Qxd5 d4 exd3 Nxd3 Nc6
Elephant Gambit | 1.e4 e5 2.Nf3 | e4 e5 Nf3 d5 | Nxe5 dxe4 Bc4 Qg5 Bxf7+ Ke7 d4 Qxg2 Rf1 Bh3
Elephant Gambit | 1.e4 e5 2.Nf3 | e4 e5 Nf3 d5 | Nxe5 dxe4 d4 Nd7 Nc4 Ngf6
Elephant Gambit | 1.e4 e5 2.Nf3 | e4 e5 Nf3 d5 | d4 exd4 e5 Nc6 Nxd4 Nxd4 Qxd4
Miles Defence | King's Gambit | e4 e5 f4 Nc6 Nf3 f5 | exf5 e4 Ne5 Nf6 d4 d6 Nxc6 bxc6 | any | Answer a gambit with a gambit. ...e4 comes next, and it is White who struggles to castle. About equal.
Miles Defence | King's Gambit | e4 e5 f4 Nc6 Nf3 f5 | exf5 e4 Qe2 Qe7 Nd4 Nxd4
Miles Defence | King's Gambit | e4 e5 f4 Nc6 Nf3 f5 | d3 d6 Nc3 Nf6
Miles Defence | King's Gambit | e4 e5 f4 Nc6 | fxe5 Qh4+ g3 Qxe4+ Qe2 Qxh1
Vienna: ...d5 | Vienna | e4 e5 Nc3 Nf6 f4 d5 | fxe5 Nxe4 Nf3 Be7 d4 O-O | any | The one opening he could not make romantic. Meet f4 with ...d5 and put a knight on e4: simply good chess.
Vienna: ...d5 | Vienna | e4 e5 Nc3 Nf6 | Bc4 Nxe4 Qh5 Nd6 Bb3 Be7
Englund: Alien Gift | 1.d4 | d4 e5 dxe5 d6 | exd6 Bxd6 Nf3 Nc6 e3 Bg4 Be2 Qd7 O-O O-O-O h3 Bxh3 gxh3 Qxh3 | fast | A pawn for open lines. If White castles and plays h3, take it: two pawns and the king's shelter for a bishop. Too risky for slow games.
Englund: Alien Gift | 1.d4 | d4 e5 dxe5 d6 | exd6 Bxd6 Nf3 Nc6 e4 Qe7 Nc3 Nf6
Englund: Alien Gift | 1.d4 | d4 e5 dxe5 d6 | Nf3 Nc6 Bf4 Bg4 Nbd2 dxe5 Nxe5 Nxe5 Bxe5 Qe7 Bg3 O-O-O
English: ...d5 Gambit | 1.c4 | c4 d5 cxd5 c6 | dxc6 Nxc6 Nc3 e5 d3 Nf6 | any | A pawn for the centre and faster pieces. Take back with the knight; giving a second pawn with ...e5 costs too much.
English: ...d5 Gambit | 1.c4 | c4 d5 cxd5 c6 | e4 cxd5 exd5 Nf6 Nc3 Nxd5
English: ...d5 Gambit | 1.c4 | c4 d5 | d4 e5 dxe5 d4 Nf3 Nc6
Herrstrom Gambit | 1.Nf3 | Nf3 g5 | Nxg5 e5 Nf3 e4 Nd4 c5 Nb3 a5 a4 d5 | fast | Give the g-pawn to chase the knight and take the centre, with the g-file open for your rook. Outrageous, and only for fast games.
Herrstrom Gambit | 1.Nf3 | Nf3 g5 | Nxg5 e5 Nh3 d5 g3 Nc6
Herrstrom Gambit | 1.Nf3 | Nf3 g5 | d4 g4 Ne5 d6 Nd3 Bg7 e3 Nf6
Benko: ...h5 Attack | 1.g3 | g3 h5 | Bg2 h4 gxh4 Nc6 Nc3 e5 d3 Rxh4 | any | The h-pawn runs at the hook on g3, as your h4 does against the Modern. Close to equal.
Benko: ...h5 Attack | 1.g3 | g3 h5 | Nf3 h4 Nxh4 e5 Nf3 e4 Nd4 c5
Benko: ...h5 Attack | 1.g3 | g3 h5 | h3 e5 Bg2 d5 d3 Nc6
Larsen: ...a5 Attack | 1.b3 | b3 a5 | a4 Ra6 Bb2 Rh6 e4 e6 | any | The a-pawn makes room, and the rook swings over the sixth rank to the king's side.
Larsen: ...a5 Attack | 1.b3 | b3 a5 | Bb2 a4 bxa4 Nf6 e3 e6 c4 Nc6
Van 't Kruijs: Stonewall | 1.e3 | e3 f5 | d4 Nf6 Nf3 e6 Be2 d5 O-O Bd6 b3 O-O Bb2 Ne4 | any | Pawns on f5, e6 and d5, bishop on d6, knight to e4 or g4: everything points at the king.
"""
ALL = {"white": "Everything for White", "black": "Everything for Black"}
PREFIX = "Romantic: "
# how often "Everything" brings each first move, roughly as real opponents do (the rest count 1)
OFTEN = {"e2e4": 5, "d2d4": 4, "c2c4": 1.5, "g1f3": 1.5, "e7e5": 4, "c7c5": 4, "e7e6": 2, "c7c6": 2, "d7d5": 2}


def rows():
    """[(side, mixed in with the rest?, name, against, defining sans, later sans, pace, note)]"""
    out = []
    for side, mixed, text in (("white", True, WHITE), ("white", False, ALONE), ("black", True, BLACK)):
        for raw in text.strip().splitlines():
            x = [p.strip() for p in raw.split(" | ")] + ["", ""]
            out.append((side, mixed, PREFIX + x[0], x[1], x[2].split(), x[3].split(), x[4], x[5]))
    return _with_lessons(out)


@functools.lru_cache(maxsize=1)
def _taught():
    from engine import lessons
    return lessons.practice_lines()


def _with_lessons(out):
    """An opening with a written lesson is practised with the lines of that lesson."""
    done, whole = set(), []
    for row in out:
        side, mixed, name, against, define, _, pace, note = row
        if name not in _taught():
            whole.append(row)
        elif name not in done:
            done.add(name)
            lines = [x[len(define):] for x in _taught()[name] if x[:len(define)] == define]
            whole += [(side, mixed, name, against, define, more, pace if not i else "", note if not i else "") for i, more in enumerate(lines)]
    return whole
