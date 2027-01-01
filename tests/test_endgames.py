"""The mating tables, checked against what has long been known and by playing them out."""
import random

import pytest

from engine import endgames as eg
from engine.board import Board


def b(fen):
    return Board.from_fen(fen)


def test_longest_mates_match_the_known_numbers():
    for kind, moves in (("q", 10), ("r", 16), ("bb", 19), ("bn", 33)):
        longest = max(x for x in eg.table(kind) if x != eg.NO)            # with the lone king to move
        assert moves - 1 <= longest // 2 <= moves
    assert set(eg.table("nn")) == {0, eg.NO}                              # two knights: only if it is already mate


@pytest.mark.parametrize("kind", ["q", "r", "bb", "bn"])
def test_perfect_play_mates_in_exactly_the_promised_number(kind):
    rng = random.Random(7)
    for _ in range(3):
        board = eg.start(kind, rng)
        promised = eg.status(board)["mate_in"]
        for n in range(1, promised + 1):
            board.make_move(rng.choice(eg.attack(board)[1]))
            if eg.over(board):
                break
            board.make_move(eg.defend(board, rng))
            assert eg.status(board)["mate_in"] == promised - n
        assert eg.over(board) == "mate" and n == promised


def test_the_king_takes_what_it_is_given_and_stalemate_is_seen():
    board = b("8/8/8/8/8/2k5/2R5/K7 b - - 0 1")
    board.make_move(eg.defend(board))
    assert eg.over(board) == "lost"
    assert eg.over(b("k7/2Q5/8/8/8/8/8/K7 b - - 0 1")) == "stalemate"


def test_two_knights_start_from_a_blunder_and_bishop_and_knight_name_the_right_corner():
    for s in range(5):
        assert eg.status(eg.start("nn", random.Random(s)))["mate_in"] == 1
    assert "a8 or h1" in eg.advice(b("8/8/8/3k4/8/3K4/3NB3/8 w - - 0 1"))[1].replace("h1 or a8", "a8 or h1")


def test_endpoint_plays_a_whole_mate():
    from fastapi.testclient import TestClient

    from web.server import app
    c = TestClient(app)
    s = c.post("/api/endgame", json={"kind": "r", "near": 6}).json()
    for _ in range(s["mate_in"]):
        board = b(s["fen"])
        board.make_move(next(m for m in eg.attack(board)[1]))
        s = c.post("/api/endgame", json={"fen": board.to_fen()}).json()
    assert s["over"] == "mate"
    assert c.post("/api/endgame", json={}).status_code == 400
    assert c.post("/api/endgame", json={"fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"}).status_code == 400
