"""Tests for the web API (FastAPI). The engine itself is tested elsewhere (perft, search)."""
import pytest
from fastapi.testclient import TestClient

from web.server import app, START_FEN

client = TestClient(app)


def test_health():
    assert client.get("/api/health").json() == {"status": "ok"}


def test_start_position_has_20_moves():
    r = client.post("/api/position", json={}).json()
    assert len(r["legal"]) == 20 and r["turn"] == "white" and r["result"] is None


def test_moves_are_replayed_and_named():
    r = client.post("/api/position", json={"moves": ["e2e4", "e7e5", "g1f3"]}).json()
    assert r["san"] == ["e4", "e5", "Nf3"] and r["turn"] == "black"


def test_illegal_move_is_rejected():
    assert client.post("/api/position", json={"moves": ["e2e5"]}).status_code == 400


def test_bad_fen_is_rejected():
    assert client.post("/api/position", json={"fen": "not a fen"}).status_code == 400


def test_fools_mate_is_checkmate_for_black():
    r = client.post("/api/position", json={"moves": ["f2f3", "e7e5", "g2g4", "d8h4"]}).json()
    assert (r["result"], r["winner"]) == ("checkmate", "black")
    assert r["legal"] == []


def test_stalemate():
    r = client.post("/api/position", json={"fen": "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"}).json()
    assert r["result"] == "stalemate" and r["winner"] is None


def test_bestmove_returns_a_legal_move_and_the_new_position():
    r = client.post("/api/bestmove", json={"moves": ["e2e4"], "level": "beginner"}).json()
    before = client.post("/api/position", json={"moves": ["e2e4"]}).json()
    assert r["move"] in before["legal"]
    assert r["turn"] == "white" and r["san"][-1] == r["move_san"]


def test_score_is_from_whites_point_of_view():
    # White has an extra queen. Whoever is to move, the score must be clearly positive.
    for side in ("w", "b"):
        r = client.post("/api/bestmove", json={"fen": f"4k3/8/8/8/8/8/8/3QK3 {side} - - 0 1", "level": "beginner"})
        assert r.json()["score_cp"] > 500


def test_engine_takes_a_mate_in_one():
    # Back-rank mate: Ra8#
    fen = "6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1"
    r = client.post("/api/bestmove", json={"fen": fen, "level": "casual"}).json()
    assert r["move"] == "a1a8" and r["result"] == "checkmate"


def test_bestmove_on_finished_game_is_409():
    moves = ["f2f3", "e7e5", "g2g4", "d8h4"]
    assert client.post("/api/bestmove", json={"moves": moves}).status_code == 409


def test_unknown_level_and_huge_movetime_are_rejected():
    assert client.post("/api/bestmove", json={"level": "god"}).status_code == 400
    assert client.post("/api/bestmove", json={"movetime_ms": 60000}).status_code == 422


def test_too_many_moves_are_rejected():
    assert client.post("/api/position", json={"moves": ["e2e4"] * 601}).status_code == 422


def test_metrics_exposed():
    client.post("/api/bestmove", json={"level": "beginner"})
    body = client.get("/api/metrics").text
    assert "chess_searches_total" in body and "chess_search_seconds_bucket" in body


def test_start_fen_constant_matches_engine_start():
    assert client.post("/api/position", json={"fen": START_FEN}).json()["fen"].startswith("rnbqkbnr/pppppppp")
