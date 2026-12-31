"""The coach, the opening book and the bots."""
import random

import pytest

from engine import bots, coach, openings
from engine.board import Board
from engine.movegen import generate_legal_captures, generate_legal_moves, is_capture
from engine.search import Search
from engine.tactics import exchange, king_attack

OPERA = "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8"
OPERA_END = OPERA + " Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7"
ALIEN = "Caro-Kann: Alien Gambit"


def after(sans):
    b = Board()
    for s in sans.split():
        b.make_move(openings._parse_san(b, s))
    return b


def judged(sans, san, seconds=0.8):
    b = after(sans)
    return coach.review(b, openings._parse_san(b, san), coach.Analysis(b, seconds), seconds)


# ---- verdicts
def test_morphys_queen_sacrifice_is_sound():
    r = judged(OPERA_END, "Qb8+")
    assert r["label"] == "brilliant" and r["sacrifice"] == "sound" and "queen" in r["text"]


def test_missing_a_forced_mate_says_so():
    r = judged(OPERA_END, "Qxe6+")
    assert r["label"] == "miss" and "Qb8+" in r["text"]


def given(sans, san, lines, score):
    b = after(sans)
    m = openings._parse_san(b, san)
    an = coach.Given(b, [(openings._parse_san(b, s).uci(), cp, []) for s, cp in lines], 20)
    an.played(m, score)
    return coach.review(b, m, an, 0)["label"]


def test_the_signs_great_miss_forced_and_plain_best():
    quiet = "e4 e5 Nf3 Nc6"
    assert given(quiet, "Bb5", [("Bb5", 40), ("Bc4", 30)], 40) == "best"
    assert given(quiet, "Bb5", [("Bb5", 40), ("Bc4", -200)], 40) == "great"          # the only move that holds
    assert given(quiet, "Bc4", [("Bb5", 400), ("d4", 300)], 20) == "miss"            # a win was there
    assert given(quiet, "Bc4", [("Bb5", 40), ("d4", 30)], -400) == "blunder"
    assert given("e4 e5 Nf3 Nc6 Bb5 a6 Bxc6", "dxc6", [("dxc6", 0), ("bxc6", -200)], 0) == "best"   # only taking back
    assert given("e4 f6 Qh5+", "g6", [("g6", -60)], -60) == "forced"


def test_giving_a_bishop_away_is_not_praised():
    r = judged("e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6", "Bxf7+")
    assert r["label"] in ("mistake", "blunder") and r["sacrifice"] == "loose" and "attack" in r["text"]


def test_hanging_the_king_is_a_blunder_with_the_reason():
    r = judged("e4 e5 Qh5", "Ke7")
    assert r["label"] == "blunder" and "Qxe5#" in r["text"]


def test_best_move_loses_nothing_and_scores_are_whites():
    b = after("e4 e5 Nf3 Nc6 Bc4 Nd4 d3 Qh4")
    an = coach.Analysis(b, 0.5)
    r = coach.review(b, an.best, an)
    assert r["loss"] == 0 and r["best_san"] == "Nxh4" and r["score_after"] > 500


# ---- before the move
def test_look_gives_hints_from_vague_to_exact():
    b = after("e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7 Nf3 Bg4")
    out = coach.look(b, coach.Analysis(b, 0.8), Search())
    assert out["best_san"] == "Ne5+" and "forks" in out["hints"][2]["text"]
    assert "Ne5" not in out["hints"][0]["text"] and out["hints"][1]["square"] == "f3"


def test_look_warns_about_a_threat():
    b = after("e4 c6 Bc4 d5")
    out = coach.look(b, coach.Analysis(b, 0.5), Search())
    assert out["threat"]["san"] == "dxc4"


def test_attack_meter_counts_pieces_on_the_king():
    a = king_attack(after(OPERA_END), "white")
    assert len(a["attackers"]) == 3


# ---- tactics
def test_exchange_counts_recaptures():
    b = Board.from_fen("4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1")
    assert exchange(b.grid, (3, 4), "white") == 0            # knight takes a defended pawn
    b = Board.from_fen("4k3/8/8/4p3/8/5N2/8/4K3 w - - 0 1")
    assert exchange(b.grid, (3, 4), "white") == 100


def test_capture_generator_matches_the_full_one():
    rng = random.Random(3)
    for _ in range(12):
        b = Board()
        for _ in range(60):
            legal = generate_legal_moves(b)
            if not legal:
                break
            assert set(generate_legal_captures(b)) == {m for m in legal if is_capture(b, m)}
            b.make_move(rng.choice(legal))


# ---- openings and bots
def test_book_names_and_transpositions():
    b, hashes = Board(), []
    for s in "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7".split():
        b.make_move(openings._parse_san(b, s))
        hashes.append(openings.key(b))
    assert openings.name_of(hashes) == ALIEN and openings.name_of(hashes[:2]) == "Caro-Kann Defence"
    assert openings.book_moves(after("d4 e6 e4"))            # a French reached by another door


def test_bots_vary_their_openings():
    rng, seen = random.Random(1), set()
    for _ in range(30):
        seen.add(bots.choose(after("e4"), bots.BY_ID["professor"], rng=rng)[0].uci())
    assert len(seen) >= 5


def test_recent_openings_are_avoided():
    rng = random.Random(2)
    recent = [ln.name for ln in openings.LINES if ln.sans[:2] == ["e4", "e5"]]
    picks = [openings.pick(after("e4"), recent=recent, rng=rng) for _ in range(60)]
    assert picks.count("e7e5") < 12


def keys_of(sans):
    b, out = Board(), [openings.key(Board())]
    for s in sans:
        b.make_move(openings._parse_san(b, s))
        out.append(openings.key(b))
    return out


def test_learning_the_alien_gambit_the_opponent_plays_the_caro_kann():
    game = "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7".split()
    for i in range(1, len(game), 2):
        b = after(" ".join(game[:i]))
        keys = keys_of(game[:i])
        uci, _ = openings.respond(b, ALIEN, keys, variations=False)
        assert uci == openings._parse_san(b, game[i]).uci()


def test_bots_play_legal_moves_out_of_book():
    b = after("a4 h5 a5 h4 Ra3")
    for bot in bots.BOTS:
        move, _, booked = bots.choose(b, bot, movetime=0.3)
        assert not booked and move in generate_legal_moves(b)


# ---- sacrifices are only announced when they are real
def test_an_announced_sacrifice_is_named_by_the_hints():
    b = after(OPERA_END)
    out = coach.look(b, coach.Analysis(b, 0.8), Search())
    assert "sacrifice" in out["question"] or "mate" in out["question"]
    assert out["sacrifice"]["san"] == "Qb8+" and out["best_san"] == "Qb8+"
    assert out["hints"][1]["square"] == "b3" and out["hints"][2]["text"].startswith("Qb8+ offers the queen")
    assert out["hints"][2]["move"] == out["sacrifice"]["uci"]


@pytest.mark.parametrize("game", ["e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6", "e4 e5 Nf3 d6 Bc4 h6 O-O Nf6", "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7"])
def test_a_quiet_position_announces_no_sacrifice(game):
    b = after(game)
    out = coach.look(b, coach.Analysis(b, 1.0), Search())
    assert out["sacrifice"] is None and "sacrifice" not in out["question"]


# ---- lessons with every variation
def test_lesson_opponent_varies_but_only_with_good_moves():
    game = "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6".split()
    b, keys = after(" ".join(game[:7])), keys_of(game[:7])
    good = dict(openings.sensible(b))
    rng, seen = random.Random(4), set()
    for _ in range(80):
        seen.add(openings.respond(b, ALIEN, keys, rng=rng)[0])
    assert len(seen) >= 3 and "g8f6" in seen and all(u in good for u in seen)


def test_replies_already_faced_give_way_to_new_ones():
    b, keys = after("e4"), keys_of(["e4"])
    rng = random.Random(5)
    met = {"c7c6": 30}
    picks = [openings.respond(b, "Italian Game", keys, met={"e7e5": 30}, rng=rng)[0] for _ in range(60)]
    assert picks.count("e7e5") < 25 and len(set(picks)) >= 3
    assert openings.respond(b, ALIEN, keys, variations=False, met=met)[0] == "c7c6"      # the line itself is never skipped


def test_every_named_variation_can_be_learned():
    cat = openings.catalogue()
    assert len(cat) > 3100 and cat[0]["featured"]
    c = openings.course("Sicilian Defence: Najdorf Variation, English Attack")
    assert c.reached(c.goal) and openings.course("no such opening") is None


def test_theory_file_holds_only_legal_moves():
    rows = list(openings.theory().replies.items())
    for k, row in random.Random(6).sample(rows, 150):
        legal = {m.uci() for m in generate_legal_moves(Board.from_fen(k + " - 0 1"))}
        assert {x.split(":")[0] for x in row.split()} <= legal, k
