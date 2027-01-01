"""The review explains itself: reasons, lines and patterns that are really on the board."""
from engine import coach
from engine.board import Board
from engine.explain import _balance, explain, pattern
from engine.movegen import generate_legal_moves

TRAXLER = "e2e4 e7e5 f1c4 g8f6 g1f3 b8c6 f3g5 f8c5 g5f7 c5f2 e1f2 f6e4 f2g1 d8h4 g2g3 e4g3 f7h8 c6d4 c4f7 e8e7".split()


def mv(board, uci):
    return next(m for m in generate_legal_moves(board) if m.uci() == uci)


def after(moves, fen=None):
    b = Board.from_fen(fen) if fen else Board()
    for u in moves:
        b.make_move(mv(b, u))
    return b


def told(board, uci, before, now=None, taken=None):
    move, was = mv(board, uci), coach.Given(board, before, 20)
    nxt = board.copy()
    nxt.make_move(move)
    then = coach.Given(nxt, now, 20) if now else None
    was.played(move, -now[0][1] if now else 100000)
    row = coach.review(board, move, was)
    out = explain(board, move, row, was, then)
    if out["want"] and taken:
        nxt.make_move(mv(nxt, out["want"]))
        out = explain(board, move, row, was, then, coach.Given(nxt, taken, 20))
    return row, out


def test_stepping_out_of_check_is_not_a_sacrifice():
    b = after(TRAXLER[:-1])
    assert coach.offer(b, mv(b, "e8e7")) == (0, None)        # the knight on g3 was hanging already


def test_a_sacrifice_is_seen_behind_a_piece_that_already_hangs():
    b = after(TRAXLER[:15])
    offered, taker = coach.offer(b, mv(b, "e4g3"))           # the rook on h8 hangs too
    assert offered >= coach.SACRIFICE and taker.uci() == "h2g3"


def test_patterns():
    assert pattern(Board.from_fen("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1"), mv(Board.from_fen("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1"), "a1a8"))[0] == "back_rank"
    b = Board.from_fen("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1")
    assert pattern(b, mv(b, "d5c7"))[0] == "fork"
    b = Board.from_fen("4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1")
    assert pattern(b, mv(b, "f1b5"))[0] == "pin"
    b = Board.from_fen("4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1")
    assert pattern(b, mv(b, "e4c5"))[0] == "discovered_check"
    b = Board.from_fen("4k3/8/8/8/8/8/8/R3K3 w Q - 0 1")
    assert pattern(b, mv(b, "e1c1")) is None                 # castling moves a rook too


def test_balance_names_the_right_side():
    b = Board.from_fen("4k3/8/8/8/8/8/PPP5/RN2K3 w - - 0 1")
    assert _balance(b, "white") == _balance(b, "black") == "White has a rook, a knight and three pawns more. "


def test_a_brilliant_move_shows_what_happens_if_it_is_taken():
    b = Board.from_fen("4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 0")
    row, out = told(b, "b3b8", [("b3b8", 99996, ["b3b8", "d7b8", "d1d8"])], [("d7b8", -99998, ["d7b8", "d1d8"])], [("d1d8", 99998, ["d1d8"])])
    assert row["label"] == "brilliant"
    assert "is checkmate" in " ".join(out["points"])
    assert [m["san"] for m in out["lines"][0]["moves"]] == ["Nxb8", "Rd8#"] and out["lines"][0]["end"] == "Checkmate."
    assert out["pattern"]["key"] == "back_rank"


def test_a_blunder_names_the_piece_it_loses():
    b = Board.from_fen("4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1")
    row, out = told(b, "f3e5", [("f3d4", 250, ["f3d4"])], [("d6e5", 300, ["d6e5"])])
    assert row["label"] in ("blunder", "mistake", "miss")
    assert "not safe on e5" in out["points"][0] and out["pattern"]["key"] == "hanging"


def test_endpoint_rejects_nonsense():
    from fastapi.testclient import TestClient

    from web.server import app
    c = TestClient(app)
    line = {"lines": [{"uci": "e2e4", "score": 20, "pv": ["e2e4"]}], "depth": 10}
    assert c.post("/api/coach/explain", json={"moves": [], "before": line}).status_code == 400
    r = c.post("/api/coach/explain", json={"moves": ["e2e4"], "before": line, "now": {"lines": [{"uci": "e7e5", "score": -20, "pv": ["e7e5"]}], "depth": 10}})
    assert r.status_code == 200 and r.json()["points"] and r.json()["row"]["san"] == "e4"


def test_a_tricky_move_is_one_that_people_answer_wrongly():
    b = after(["e2e4", "c7c6", "d2d4", "d7d5"])
    row = {"label": "good", "loss": 4.0}
    assert coach.may_be_tricky(row, 10) and not coach.may_be_tricky({"label": "best", "loss": 0}, 10)
    people = {"b1c3": 0.5, "e4d5": 0.3, "e4e5": 0.15}
    assert not coach.tricky(dict(row), b, people, {"b1c3": 20, "e4d5": 10, "e4e5": 25}, 1500)     # every answer is fine
    assert not coach.tricky(dict(row), b, people, {"b1c3": 20}, 1500)                              # too little is known
    assert coach.tricky(row, b, people, {"b1c3": -150, "e4d5": -200, "e4e5": 30}, 1500)
    assert row["label"] == "tricky" and row["tricky"] == {"share": 0.84, "rating": 1500, "bait": "Nc3", "answer": "e5"}
