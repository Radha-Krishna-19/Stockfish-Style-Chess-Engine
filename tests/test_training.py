"""The training sets must be playable: a wrong square in the data is a puzzle nobody can solve."""
import re
from pathlib import Path

import pytest

pytest.importorskip("fastapi")
from fastapi.testclient import TestClient

from engine.board import Board
from engine.movegen import generate_legal_moves
from web import server

client = TestClient(server.app)


def walk(board, moves):
    for u in moves:
        board.make_move(next(m for m in generate_legal_moves(board) if m.uci() == u))
    return board


@pytest.mark.parametrize("name", ["puzzles", "sacrifices"])
def test_puzzle_lines_are_legal(name):
    rows = server._training_set(name)
    assert len(rows) > 500
    for _, fen, moves, rating, _ in rows[::25]:
        assert len(moves.split()) % 2 == 0 and 300 < rating < 3500
        walk(Board.from_fen(fen), moves.split())


def test_traps_have_a_better_move_than_the_sacrifice():
    rows = server._training_set("traps")
    assert len(rows) >= 150
    for _, fen, trap, best, line, tempting, best_cp, trap_cp in rows[::5]:
        b = Board.from_fen(fen)
        assert {trap, best} <= {m.uci() for m in generate_legal_moves(b)} and trap != best
        assert best_cp - trap_cp >= 220 and tempting >= 0.06
        walk(b, [trap] + line.split())


def test_tal_games_are_legal_and_ask_on_his_turn():
    games = client.get("/api/train/tal").json()["games"]
    assert len(games) >= 18 and len({g["id"] for g in games}) == len(games)
    for g in games:
        walk(Board(), g["moves"])
        assert 1 <= len(g["moments"]) <= 6
        for ply, kind, loss, *_ in g["moments"]:
            assert (ply % 2 == 0) == (g["side"] == "white") and kind in ("sacrifice", "key") and loss >= 0
        assert any(m[1] == "sacrifice" for m in g["moments"])


def test_next_puzzle_is_near_your_rating_and_new():
    seen = []
    for _ in range(5):
        p = client.post("/api/train/next", json={"set": "puzzles", "rating": 1500, "seen": seen}).json()
        assert abs(p["rating"] - 1500) < 150 and p["id"] not in seen
        seen.append(p["id"])
    kinds = {client.post("/api/train/next", json={"set": "tal", "rating": 1300}).json()["kind"] for _ in range(40)}
    assert kinds == {"line", "trap"}
    assert client.post("/api/train/next", json={"set": "../secret"}).status_code == 422


def test_sharp_openings_are_legal():
    js = Path(__file__).parent.parent / "web/frontend/src/lib/tal.js"
    lines = re.findall(r"\['(?:[^'\\]|\\.)+', '(white|black)', '([^']+)'\]", js.read_text(encoding="utf-8"))
    assert len(lines) >= 12
    for _, line in lines:
        assert client.post("/api/san-to-uci", json={"san": line.split()}).status_code == 200, line
