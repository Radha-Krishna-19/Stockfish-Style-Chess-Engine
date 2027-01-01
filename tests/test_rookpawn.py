"""Rook and pawn against rook: the exact tables, and the lessons that rest on them."""
import pytest
from fastapi.testclient import TestClient

from engine import rookpawn
from engine.board import Board
from engine.endgame_lessons import LESSONS
from engine.movegen import generate_legal_moves
from engine.notation import to_san
from web.server import app

client = TestClient(app)


def moves_that_hold(fen):
    b = Board.from_fen(fen)
    legal = generate_legal_moves(b)
    won, keep = rookpawn.choices(b)
    return won, {to_san(b, m, legal) for m in keep}


@pytest.mark.parametrize("fen,won", [
    ("1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", True),                 # Lucena
    ("4k3/R7/8/3KP3/8/8/8/1r6 b - - 0 1", False),                 # Philidor
    ("8/6R1/8/3r4/7k/8/2KP4/8 b - - 0 1", True),                  # Stockfish needs a while to see this one
    ("3r4/8/6k1/8/3P4/3K4/8/5R2 w - - 0 1", True),                # cut off by two files
    ("3r4/8/5k2/8/3P4/3K4/8/4R3 w - - 0 1", False),               # by one file: not enough
])
def test_known_positions(fen, won):
    assert rookpawn.choices(Board.from_fen(fen))[0] is won


def test_colours_and_wings_do_not_matter():
    assert rookpawn.choices(Board.from_fen("2r5/R7/8/8/8/8/1p6/1k1K4 b - - 0 1"))[0] is True      # Black has the pawn
    assert rookpawn.choices(Board.from_fen("4K1k1/4P3/8/8/8/8/7r/5R2 w - - 0 1"))[0] is True


def test_the_short_side_has_one_move():
    assert moves_that_hold("5k2/R7/5K2/5P2/8/8/8/5r2 b - - 0 1") == (False, {"Kg8"})


def test_giving_the_rook_away_does_not_hold():
    won, keep = moves_that_hold("4k3/R7/4K3/4P3/8/8/8/4r3 b - - 0 1")
    assert not won and keep == {"Kd8", "Kf8"}                      # not Rxe5+, which just loses the rook


@pytest.mark.parametrize("lesson", LESSONS, ids=lambda x: x["id"])
def test_every_lesson_move_keeps_the_result(lesson):
    b = Board.from_fen(lesson["fen"])
    assert b.side_to_move == lesson["side"]
    want = lesson["goal"] == "win"
    for san, _ in lesson["demo"]:
        legal = generate_legal_moves(b)
        move = next(m for m in legal if to_san(b, m, legal) == san)
        if rookpawn.known(b):
            won, keep = rookpawn.choices(b)
            assert won is want and move in keep, san
        b.make_move(move)


def test_the_api_answers_and_finds_a_testing_move():
    r = client.post("/api/rook-endgame", json={"fen": "4k3/7R/1r6/3KP3/8/8/8/8 w - - 0 1", "test": True}).json()
    assert r["known"] and not r["won"] and r["strong"] == "white" and r["test"] in r["keep"]
    assert client.post("/api/rook-endgame", json={"fen": "8/8/8/4k3/8/8/4K3/8 w - - 0 1"}).json() == {"known": False}
    assert client.post("/api/rook-endgame", json={"fen": "nonsense"}).status_code == 400


def test_lessons_and_practice_are_served():
    r = client.get("/api/endgame-lessons").json()
    assert [x["id"] for x in r["lessons"]] == [x["id"] for x in LESSONS] and all(len(x["moves"]) == len(x["words"]) for x in r["lessons"])
    for name in ("win", "hold", "save"):
        x = client.post("/api/endgame-practice", json={"set": name}).json()
        assert x["goal"] == ("win" if name == "win" else "draw") and generate_legal_moves(Board.from_fen(x["fen"]))
