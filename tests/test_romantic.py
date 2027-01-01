"""The romantic repertoire: every line is legal, and the learner never has two answers to learn."""
import random

from engine import openings, romantic
from engine.board import Board

WHOLE = {s: romantic.PREFIX + t for s, t in romantic.ALL.items()}


def test_every_line_is_legal_and_explained():
    names = {}
    for side, _, name, against, define, more, pace, note in romantic.rows():
        assert against and define and openings.course(name).keys
        if note:
            assert pace in ("any", "fast") and name not in names
            names[name] = side
    assert {r[2] for r in romantic.rows()} == set(names)


def test_the_learner_has_one_move_in_each_position():
    for side in ("white", "black"):
        seen = {}
        for s, mixed, name, _, define, more, _, _ in romantic.rows():
            if s != side or not mixed:
                continue
            b = Board()
            for i, san in enumerate(define + more):
                if (i % 2 == 0) == (side == "white"):
                    assert seen.setdefault(openings.key(b), san) == san, (name, i, san)
                b.make_move(openings._parse_san(b, san))


def test_everything_brings_each_defence_and_says_what_it_is():
    b = openings.Board()
    b.make_move(openings._parse_san(b, "e4"))
    keys = [openings.key(Board()), openings.key(b)]
    rng = random.Random(3)
    first = {openings.respond(b, WHOLE["white"], keys, rng=rng)[0] for _ in range(300)}
    assert {"c7c6", "c7c5", "d7d5", "e7e6", "e7e5", "g7g6", "b7b6", "g8f6"} <= first
    opening = {openings.respond(Board(), WHOLE["black"], keys[:1], variations=False, rng=rng)[0] for _ in range(200)}
    assert opening == {"e2e4", "d2d4", "c2c4", "g1f3", "g2g3", "b2b3", "e2e3"}
    for san in "c5 d4 cxd4 c3".split():
        b.make_move(openings._parse_san(b, san))
    assert "One pawn" in openings.note_of(WHOLE["white"], b)


def test_the_menu_lists_it_first_and_bots_do_not_use_it():
    menu = openings.catalogue()
    assert menu[0]["name"] == WHOLE["white"] and sum(o["kind"] == "romantic" for o in menu) == 2 + len({r[2] for r in romantic.rows()})
    assert not any(ln.name.startswith(romantic.PREFIX) for ln in openings.LINES)


def test_real_people_reach_the_opening_and_then_do_as_they_like():
    from fastapi.testclient import TestClient

    from web.server import app
    rng, morra = random.Random(5), romantic.PREFIX + "Smith-Morra Gambit"
    b, keys = Board(), [openings.key(Board())]
    for san in "e4 c5 d4 cxd4 c3".split():
        if san in ("c5", "cxd4"):
            assert 0.1 < sum(openings.human_may_stray(b, morra, keys, rng) for _ in range(500)) / 500 < 0.3
        b.make_move(openings._parse_san(b, san))
        keys.append(openings.key(b))
    assert openings.human_may_stray(b, morra, keys, rng)
    assert not openings.human_may_stray(b, WHOLE["black"], keys[:1]) and openings.human_may_stray(b, WHOLE["black"], keys[:4])
    c, seen = TestClient(app), set()
    for _ in range(40):
        r = c.post("/api/maia/move", json={"moves": ["e2e4", "c7c5", "d2d4", "c5d4", "c2c3"], "opening": morra, "people": True, "rating": 1100})
        seen.add(r.json()["move_san"])
    assert "dxc3" in seen and len(seen) > 2
