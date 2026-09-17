from engine.board import Board, Move
from engine.movegen import generate_legal_moves, in_check, square_attacked_by


def moves_uci(board):
    return {m.uci() for m in generate_legal_moves(board)}


def test_start_position_has_20_moves():
    board = Board()
    assert len(generate_legal_moves(board)) == 20


def test_cannot_move_into_check():
    # White king on e1, black rook on e8, nothing in between: Kd1 is legal,
    # but any king move that stays on the e-file, or a move that opens the
    # file, must be rejected.
    board = Board.from_fen("4r1k1/8/8/8/8/8/8/4K3 w - - 0 1")
    for m in generate_legal_moves(board):
        board.make_move(m)
        assert not in_check(board, 'white')
        board.unmake_move()


def test_pinned_piece_cannot_move_off_pin_line():
    # White king e1, white bishop e2 (pinned), black rook e8.
    board = Board.from_fen("4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1")
    bishop_moves = [m for m in generate_legal_moves(board) if m.from_sq == (6, 4)]
    assert bishop_moves == []  # any diagonal move would expose the king


def test_en_passant_capture_available():
    board = Board()
    for uci in ["e2e4", "a7a6", "e4e5", "d7d5"]:
        from engine.board import uci_to_square
        fr, to = uci_to_square(uci[:2]), uci_to_square(uci[2:])
        match = next(m for m in generate_legal_moves(board) if m.from_sq == fr and m.to_sq == to)
        board.make_move(match)
    assert "e5d6" in moves_uci(board)


def test_castling_kingside_available_when_clear():
    board = Board.from_fen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
    assert "e1g1" in moves_uci(board)
    assert "e1c1" in moves_uci(board)


def test_castling_blocked_through_check():
    # Black rook on f8 attacks f1, so white can't castle kingside (king
    # would pass through an attacked square) but queenside is fine.
    board = Board.from_fen("r4r1k/8/8/8/8/8/8/R3K2R w KQ - 0 1")
    ucis = moves_uci(board)
    assert "e1g1" not in ucis
    assert "e1c1" in ucis


def test_promotion_generates_all_four_pieces():
    board = Board.from_fen("8/4P3/8/8/8/8/8/4k1K1 w - - 0 1")
    promos = {m.promotion for m in generate_legal_moves(board) if m.from_sq == (1, 4)}
    assert promos == {'Q', 'R', 'B', 'N'}


def test_checkmate_has_no_legal_moves():
    # Fool's mate position.
    board = Board()
    from engine.notation import parse_san
    for san in ["f3", "e5", "g4", "Qh4"]:
        board.make_move(parse_san(board, san))
    assert generate_legal_moves(board) == []
    assert in_check(board)


def test_stalemate_has_no_legal_moves_but_not_in_check():
    board = Board.from_fen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
    assert generate_legal_moves(board) == []
    assert not in_check(board)
