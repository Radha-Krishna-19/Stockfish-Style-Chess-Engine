"""Maia must read the published networks correctly: a wrong plane or a swapped layer still
gives legal moves, only silly ones. So these check that it plays like people do."""
import random

import pytest

pytest.importorskip("fastapi")
from fastapi.testclient import TestClient

from engine.board import Board
from engine.movegen import generate_legal_moves
from maia import player as maia
from web.server import app

client = TestClient(app)


def boards(moves, fen=None):
    b = Board.from_fen(fen) if fen else Board()
    out = [b.copy()]
    for u in moves.split():
        b.make_move(next(m for m in generate_legal_moves(b) if m.uci() == u))
        out.append(b.copy())
    return out


def top(rating, moves, n=1):
    return list(maia.predict(rating, boards(moves)))[:n]


@pytest.mark.parametrize("rating", maia.RATINGS)
def test_every_network_knows_how_people_open(rating):
    p = maia.predict(rating, boards(""))
    assert p["e2e4"] + p["d2d4"] > 0.7
    assert abs(sum(p.values()) - 1) < 1e-6


def test_both_colours_castle_and_recapture():
    assert "e1g1" in top(1500, "e2e4 e7e5 g1f3 b8c6 f1b5 g8f6")
    assert "e8g8" in top(1500, "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1 g8f6 d2d3", 3)
    assert top(1500, "e2e4 d7d5 e4d5") == ["d8d5"]


def test_promotes_to_a_queen():
    assert next(iter(maia.predict(1500, boards("", "8/P6k/8/8/8/8/8/K7 w - - 0 1"), False))) == "a7a8q"


def test_stronger_players_fall_for_less():
    # Scholar's mate: 1100s miss it more often than 1900s
    trap = boards("e2e4 e7e5 f1c4 b8c6 d1h5")
    safe = {"g7g6", "d8e7", "d8f6"}
    assert sum(maia.predict(1900, trap)[u] for u in safe) > sum(maia.predict(1100, trap)[u] for u in safe)


def test_games_differ():
    rng = random.Random(1)
    assert len({maia.choose(1500, boards("e2e4"), rng)[0] for _ in range(40)}) > 3


def test_opponents_avoid_shuffling_into_a_draw():
    shuffle = "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1"
    b = boards(shuffle)
    p = maia.predict(1500, b)
    q = maia.reluctant(p, b)
    assert q["f6g8"] < p["f6g8"] and abs(sum(q.values()) - 1) < 1e-9


def test_move_endpoint():
    r = client.post("/api/maia/move", json={"moves": ["e2e4"], "rating": 1100}).json()
    assert r["move"] in {m.uci() for m in generate_legal_moves(boards("e2e4")[-1])} and 0 <= r["doubt"] <= 1
    assert r["move"] in [u for u, _ in r["considered"]] or len(r["considered"]) == 8
    assert client.post("/api/maia/move", json={"rating": 1150}).status_code == 400
    mate = ["f2f3", "e7e5", "g2g4", "d8h4"]
    assert client.post("/api/maia/move", json={"moves": mate}).status_code == 409


def thought(*lines, depth=16):
    return {"depth": depth, "lines": [{"uci": pv[0], "score": s, "pv": list(pv)} for s, *pv in lines]}


ITALIAN = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "c6d4"]


def test_words_review_a_blunder_from_given_scores():
    r = client.post("/api/coach/words", json={
        "moves": ITALIAN + ["f3g5"], "rating": 1500, "before": thought((100, "e1g1", "d4f3")),
        "now": thought((600, "d8g5"))}).json()
    row = r["review"]
    assert row["label"] == "blunder" and "Qxg5" in row["text"] and row["best_san"] == "O-O"
    assert row["score_after"] == -600
    assert row["people"]["best"] > 0.05 > row["people"]["played"]


def test_words_look_with_hints_and_threat():
    r = client.post("/api/coach/words", json={
        "moves": ITALIAN, "look": True, "now": thought((100, "e1g1", "d4f3"), (90, "c2c3")),
        "threat": {"uci": "d4f3", "score": 200}}).json()["look"]
    assert r["best_san"] == "O-O" and len(r["hints"]) == 3 and r["score_cp"] == 100


def test_words_see_mate_and_reject_nonsense():
    mate = ["f2f3", "e7e5", "g2g4", "d8h4"]
    r = client.post("/api/coach/words", json={"moves": mate, "before": thought((99998, "d8h4"))}).json()["review"]
    assert r["label"] == "best" and "checkmate" in r["text"]
    bad = {"moves": [], "look": True, "now": thought((0, "e2e5"))}
    assert client.post("/api/coach/words", json=bad).status_code == 400


def test_replies_after_each_try():
    from fastapi.testclient import TestClient
    from web.server import app
    c = TestClient(app)
    r = c.post("/api/maia/replies", json={"moves": ["e2e4", "e7e5"], "rating": 1300, "tries": [[], ["g1f3"], ["f1c4", "b8c6", "d1h5"]]}).json()["replies"]
    assert len(r) == 3 and all(r)
    assert all(a[2] >= b[2] for x in r for a, b in zip(x, x[1:])) and sum(x[2] for x in r[0]) <= 1.001
    assert "Nc6" in [x[1] for x in r[1]]
    assert c.post("/api/maia/replies", json={"moves": ["f2f3", "e7e5", "g2g4"], "tries": [["d8h4"]]}).json()["replies"] == [[]]
    assert c.post("/api/maia/replies", json={"moves": [], "rating": 1300, "tries": [["e2e5"]]}).status_code == 400


def test_style_tells_weak_moves_from_strong_ones():
    from fastapi.testclient import TestClient
    from web.server import app
    c = TestClient(app)
    good = "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8".split()
    weak = "e2e4 e7e5 d1h5 g7g6 h5e5 d8e7 e5h8 g8f6".split()
    a, b = (c.post("/api/maia/style", json={"moves": m}).json() for m in (good, weak))
    assert a["white"] > 0 > b["white"]
    assert c.post("/api/maia/style", json={"moves": []}).json() == {"white": None, "black": None}
