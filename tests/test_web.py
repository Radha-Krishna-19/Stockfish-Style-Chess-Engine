"""Tests for the web API (FastAPI). The engine itself is tested elsewhere (perft, search)."""
import json
import os
import subprocess
import sys
import time

import pytest
from fastapi.testclient import TestClient

from web import server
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


# ---- coach, bots, openings, Zero
def test_position_lists_every_fen_and_the_opening():
    r = client.post("/api/position", json={"moves": ["e2e4", "c7c6"]}).json()
    assert len(r["fens"]) == 3 and r["opening"] == "Caro-Kann Defence"


def test_board_without_kings_or_with_a_bad_row_is_rejected():
    for fen in ("8/8/8/8/8/8/8/8 w - - 0 1", "9/8/8/8/8/8/8/K6k w - - 0 1"):
        assert client.post("/api/position", json={"fen": fen}).status_code == 400


def test_bot_reply_comes_with_a_review():
    r = client.post("/api/bestmove", json={"moves": ["e2e4"], "bot": "pip"}).json()
    assert r["review"]["uci"] == r["move"] and r["review"]["label"] == "book"


def test_unknown_bot_and_opening_are_rejected():
    assert client.post("/api/bestmove", json={"bot": "nobody"}).status_code == 400
    assert client.post("/api/bestmove", json={"bot": "pip", "opening": "nothing"}).status_code == 400


def test_opening_lesson_points_at_the_next_move_and_notices_leaving():
    alien = "Caro-Kann: Alien Gambit"
    look = client.post("/api/coach/look", json={"moves": ["e2e4", "c7c6"], "opening": alien, "movetime_ms": 200}).json()
    assert [n["san"] for n in look["lesson"]["next"]] == ["d4"]
    off = client.post("/api/coach/review", json={"moves": ["e2e4", "c7c6", "f1c4"], "opening": alien, "movetime_ms": 200}).json()
    assert off["off_line"][0]["san"] == "d4"
    on = client.post("/api/coach/review", json={"moves": ["e2e4", "c7c6", "d2d4"], "opening": alien, "movetime_ms": 200}).json()
    assert on["off_line"] is None and on["label"] == "book"


def test_review_needs_a_legal_last_move():
    assert client.post("/api/coach/review", json={"moves": []}).status_code == 400
    assert client.post("/api/coach/review", json={"moves": ["e2e5"]}).status_code == 400


def test_opening_catalogue_and_bots():
    names = {o["name"]: o for o in client.get("/api/openings").json()}
    assert names["Caro-Kann: Alien Gambit"]["side"] == "white" and len(names) > 50
    assert len(client.get("/api/bots").json()) == 5


def test_zero_plays_a_legal_move():
    if not client.get("/api/zero").json()["generations"]:
        pytest.skip("Zero has not been trained in this checkout")
    r = client.post("/api/zero/move", json={"moves": ["e2e4"], "sims": 20}).json()
    assert r["move"] and r["turn"] == "white" and -1 <= r["value"] <= 1
    assert client.post("/api/zero/move", json={"gen": 99998}).status_code == 400


# ---- training Zero from the page
def test_training_can_only_be_started_from_this_computer(monkeypatch):
    started = []
    monkeypatch.setattr(server.subprocess, "Popen", lambda *a, **k: started.append(a))
    url = "/api/zero/training/start"
    assert client.post(url, json={}, headers={"origin": "https://evil.example"}).status_code == 403
    assert client.post(url, json={}, headers={"host": "evil.example"}).status_code == 403
    monkeypatch.setenv("ZERO_TRAINING", "0")
    assert client.post(url, json={}).status_code == 403
    assert client.post("/api/zero/training/stop", json={}).status_code == 403
    assert client.get("/api/zero/training").json()["allowed"] is False
    assert not started


def test_training_starts_once_shows_its_games_and_reports_a_crash(monkeypatch, tmp_path):
    class Fake:
        returncode, pid = None, 0

        def poll(self):
            return self.returncode

    fake = Fake()
    monkeypatch.setattr(server, "_TRAIN_DIR", str(tmp_path))
    monkeypatch.setattr(server, "_trainer", None)
    monkeypatch.setattr(server.subprocess, "Popen", lambda *a, **k: fake)
    assert client.post("/api/zero/training/start", json={"minutes": 5}).status_code == 200
    assert client.post("/api/zero/training/start", json={"minutes": 5}).status_code == 409
    game = {"id": "3-0-0", "moves": ["e2e4"], "fen": "x", "values": [0], "end": None}
    for worker, rnd in ((0, 3), (1, 3), (2, 2)):               # the last file is from an older round
        (tmp_path / f"live_{worker}.json").write_text(json.dumps({"round": rnd, "done": 1, "of": 48, "games": [game], "finished": []}))
    live = client.get("/api/zero/training").json()
    assert live["running"] and live["of"] == 96 and live["done"] == 2 and len(live["games"]) == 2
    fake.returncode = 1
    after = client.get("/api/zero/training").json()
    assert not after["running"] and after["status"]["phase"] == "failed"


def test_stop_ends_even_a_frozen_trainer(monkeypatch, tmp_path):
    """On Windows the trainer once hung at start and ignored the Stop button."""
    monkeypatch.setattr(server, "_TRAIN_DIR", str(tmp_path))
    monkeypatch.setattr(server, "_trainer", None)
    monkeypatch.setattr(server, "STOP_GRACE_S", 0.5)
    real = subprocess.Popen
    frozen = [sys.executable, "-c", "import time; time.sleep(600)"]
    monkeypatch.setattr(server.subprocess, "Popen", lambda args, **k: real(frozen if "zero.train" in args else args, **k))
    client.post("/api/zero/training/start", json={"minutes": 5})
    assert client.get("/api/zero/training").json()["running"]
    client.post("/api/zero/training/stop", json={})
    for _ in range(60):
        after = client.get("/api/zero/training").json()
        if not after["running"]:
            break
        time.sleep(0.25)
    assert not after["running"] and after["status"]["phase"] == "stopped"


@pytest.mark.skipif(not os.environ.get("CI"), reason="starts the real trainer; run on GitHub, on Windows too")
def test_real_training_shows_games_and_stops(monkeypatch):
    monkeypatch.setattr(server, "_trainer", None)
    client.post("/api/zero/training/start", json={"minutes": 5})
    for _ in range(180):
        live = client.get("/api/zero/training").json()
        if live["games"] and len(live["games"][0]["moves"]) > 2:
            break
        time.sleep(0.5)
    assert live["games"], open(os.path.join(server._TRAIN_DIR, "train.log")).read()
    client.post("/api/zero/training/stop", json={})
    for _ in range(80):
        if not client.get("/api/zero/training").json()["running"]:
            return
        time.sleep(0.25)
    pytest.fail("the trainer did not stop")


# ---- another move order into the opening being learned
ALIEN = "Caro-Kann: Alien Gambit"


def test_nd2_is_as_good_as_nc3_in_the_alien_gambit():
    game = ["e2e4", "c7c6", "d2d4", "d7d5", "b1d2"]
    r = client.post("/api/coach/review", json={"moves": game, "opening": ALIEN, "movetime_ms": 100}).json()
    assert r["off_line"] is None and r["label"] == "book"
    paths = [("/api/bestmove", {"bot": "otto"})]
    if client.get("/api/zero").json()["generations"]:
        paths.append(("/api/zero/move", {"sims": 10}))
    for path, extra in paths:
        assert client.post(path, json={"moves": game, "opening": ALIEN, "variations": False, **extra}).json()["move"] == "d5e4"
    off = client.post("/api/coach/review", json={"moves": game[:4] + ["f1d3"], "opening": ALIEN, "movetime_ms": 100}).json()
    assert off["off_line"]


def test_zero_follows_the_opening_you_are_learning():
    if not client.get("/api/zero").json()["generations"]:
        pytest.skip("Zero has not been trained in this checkout")
    game = "e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6 g5f7 e8f7".split()
    for i in range(1, len(game), 2):
        r = client.post("/api/zero/move", json={"moves": game[:i], "opening": ALIEN, "variations": False}).json()
        assert r["move"] == game[i], i
    assert client.post("/api/zero/move", json={"moves": ["e2e4"], "opening": "nope"}).status_code == 400



def test_zero_does_not_blunder_in_a_lesson():
    if not client.get("/api/zero").json()["generations"]:
        pytest.skip("Zero has not been trained in this checkout")
    game = "e2e4 e7e6 b1c3 d7d5 d2d4 g8f6 e4e5".split()             # Zero once answered 4...Ke7
    for _ in range(3):
        r = client.post("/api/zero/move", json={"moves": game, "opening": "Italian Game", "sims": 40}).json()
        assert r["move"] in ("f6d7", "f6e4", "f6g8")


def test_training_positions_can_be_chosen_by_length_kind_and_phase():
    for deep in (2, 4, 6):
        p = client.post("/api/train/next", json={"set": "puzzles", "rating": 1200, "deep": deep}).json()
        assert p["kind"] == "line" and len(p["moves"]) == 2 * deep
    for kind in ("line", "trap"):
        assert client.post("/api/train/next", json={"set": "tal", "kind": kind}).json()["kind"] == kind
    for phase in ("opening", "middlegame", "endgame"):
        assert client.post("/api/train/next", json={"set": "puzzles", "phase": phase}).json()["phase"] == phase
