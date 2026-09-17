from engine.board import Board
from engine.notation import parse_san, to_san, all_legal_with_san


def test_uci_and_san_round_trip_opening():
    board = Board()
    move = parse_san(board, "e4")
    assert move.uci() == "e2e4"
    assert to_san(board, move) == "e4"


def test_long_algebraic_also_accepted():
    board = Board()
    move = parse_san(board, "e2e4")
    assert move.uci() == "e2e4"


def test_disambiguation_when_two_knights_can_reach_square():
    # Knights on b1 and d1 can both reach c3 -> needs file disambiguation.
    board = Board.from_fen("4k3/8/8/8/8/8/8/1N1NK3 w - - 0 1")
    sans = {san for _, san in all_legal_with_san(board)}
    assert "Nbc3" in sans
    assert "Ndc3" in sans


def test_check_and_mate_symbols():
    board = Board()
    for san_in in ["f3", "e5", "g4"]:
        board.make_move(parse_san(board, san_in))
    move = parse_san(board, "Qh4")
    san = to_san(board, move)
    assert san == "Qh4#"
