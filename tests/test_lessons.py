"""The opening lessons: every move is possible, explained, measured, and the learner is never led astray."""
import pytest
from fastapi.testclient import TestClient

from engine import lessons, openings, romantic
from engine.board import Board
from web.server import app

client = TestClient(app)
WRITTEN = list(lessons.written().values())


@pytest.mark.parametrize("x", WRITTEN, ids=lambda x: x["name"])
def test_every_move_has_words_and_numbers(x):
    white = x["side"] == "white"
    kids = {}
    for i, n in enumerate(x["nodes"]):
        kids.setdefault(n["up"], []).append(i)
        assert n["words"], lessons.line_of(x["nodes"], i)
        assert n["score"] is not None, f"run tools/build_lessons.py: {lessons.line_of(x['nodes'], i)}"
    for up, those in kids.items():
        mine = ((len(lessons.line_of(x["nodes"], up)) if up is not None else 0) % 2 == 0) == white
        assert len({x["nodes"][i]["san"] for i in those}) == len(those)
        if mine:
            assert len(those) == 1, "the learner has one move in each position"
        elif len(those) > 1:
            assert all(x["nodes"][i]["name"] and x["nodes"][i]["share"] for i in those)


@pytest.mark.parametrize("x", WRITTEN, ids=lambda x: x["name"])
def test_arrows_and_jumps_are_right(x):
    for n in x["nodes"]:
        assert all(len(a) == 4 for a in n["arrows"])
        if n["same"] is not None:
            a, b = Board.from_fen(n["fen"]), Board.from_fen(x["nodes"][n["same"]]["fen"])
            assert openings.key(a) == openings.key(b), n["san"]


@pytest.mark.parametrize("x", WRITTEN, ids=lambda x: x["name"])
def test_no_line_leaves_the_learner_lost(x):
    sign = 1 if x["side"] == "white" else -1
    low = min(sign * n["score"] for n in x["nodes"])
    assert low > -110, low


def test_the_lesson_is_what_you_practise():
    taught = {" ".join(line) for line in lessons.practice_lines()["Romantic: Danish Gambit"]}
    rows = [r for r in romantic.rows() if r[2] == "Romantic: Danish Gambit"]
    assert len(rows) > 50 and all(" ".join(r[4] + r[5]) in taught for r in rows)
    assert rows[0][7] and not any(r[7] for r in rows[1:])


def test_the_london_is_practised_with_its_lesson():
    c = openings.course("London System")
    board, mine = Board(), 0
    for line in lessons.practice_lines()["London System"]:
        board = Board()
        for i, san in enumerate(line):
            if i % 2 == 0:
                mine += 1
                assert len(c.moves[openings.key(board)]) == 1, line[:i]
            board.make_move(openings._parse_san(board, san))
    assert mine > 500 and len(c.goal) > 5


def test_openings_without_words_still_show_their_lines():
    for name in ("Romantic: Alien Gambit", "Romantic: Elephant Gambit", "Italian Game", "Sicilian Defence: Najdorf Variation"):
        x = client.post("/api/opening-lesson", json={"name": name}).json()
        assert x["nodes"] and x["words"] is False, name
    assert client.post("/api/opening-lesson", json={"name": "No such thing"}).status_code == 404
