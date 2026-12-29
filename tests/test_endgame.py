"""Regression tests from a real game in which the coach's hints turned a win into a draw.

White was winning. The engine called 47.Rxb2 best, although it lets the b-pawn queen, and
then suggested the same checks until the game was drawn by repetition."""
from engine.board import Board
from engine.coach import Analysis, review
from engine.evaluate import evaluate
from engine.movegen import generate_legal_moves
from engine.search import Search

BEFORE_47 = "6k1/6pp/R7/Np6/5P2/2p3P1/1r5P/1R3K2 w - - 0 47"
AFTER_47 = "6k1/6pp/R7/Np6/5P2/6P1/1p5P/5K2 w - - 0 48"


def move(board, uci):
    return next(m for m in generate_legal_moves(board) if m.uci() == uci)


def test_the_losing_capture_is_not_called_best():
    b = Board.from_fen(BEFORE_47)
    an = Analysis(b, 1.0)
    assert an.best.uci() != "b1b2" and an.score > 300
    assert review(b, move(b, "b1b2"), an, 1.0)["label"] == "blunder"


def test_a_pawn_about_to_queen_is_not_scored_as_a_win_for_the_other_side():
    assert Analysis(Board.from_fen(AFTER_47), 1.0).score < 100


def test_a_winning_side_does_not_repeat():
    b = Board.from_fen("7k/8/8/8/8/8/R7/K7 w - - 0 1")
    seen = {b.hash: 1}
    for uci in ("a2b2", "h8g8", "b2a2", "g8h8"):
        b.make_move(move(b, uci))
        seen[b.hash] = seen.get(b.hash, 0) + 1
    an = Analysis(b, 0.6, seen=seen)
    child = b.copy()
    child.make_move(an.best)
    assert an.score > 300 and child.hash not in seen
    r = review(b, move(b, "a2b2"), an, 0.6)
    assert r["label"] == "blunder" and "repeats the position" in r["text"]


def test_a_losing_side_takes_the_draw():
    b = Board.from_fen("7k/8/8/8/8/8/r7/7K w - - 0 1")
    b2 = b.copy()
    b2.make_move(move(b2, "h1g1"))
    best, info = Search().find_best_move(b, 0.4, 6, seen={b2.hash})
    assert best.uci() == "h1g1" and info["score"] == 0


def test_passed_pawns_grow_as_they_advance():
    far, near = (evaluate(Board.from_fen(f"4k3/8/{r}/4K3 w - - 0 1")) for r in ("8/8/8/P7/8", "P7/8/8/8/8"))
    assert near > far + 50


def test_quiescence_sees_a_promotion():
    s = Search()
    s._begin(Board(), 1, 1)
    b = Board.from_fen("8/P5k1/8/8/8/8/8/K7 w - - 0 1")
    assert s.quiescence(b, float("-inf"), float("inf")) > 700


def test_advice_is_never_shallower_than_four():
    sharp = "r3kb1r/ppp1pppp/5n2/3p1b2/3q1P2/P1NP1Q2/1PP3PP/R1B1KB1R b KQkq - 1 9"
    an = Analysis(Board.from_fen(sharp), 0.8)
    assert an.depth >= 4 and an.best.uci() != "e7e5"
