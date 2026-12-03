"""Perft on the five standard "hard" positions, not just the starting one.

The start position never involves castling through attacks, en passant discovered checks,
promotions with capture or pins along a rank. These positions exist to break exactly those.
Node counts come from https://www.chessprogramming.org/Perft_Results
"""
import pytest
from engine.board import Board
from engine.movegen import generate_legal_moves
from tests.test_perft import perft

POSITIONS = {
    "kiwipete": ("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
                 {1: 48, 2: 2039, 3: 97862}),
    "position3": ("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
                  {1: 14, 2: 191, 3: 2812, 4: 43238}),
    "position4": ("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
                  {1: 6, 2: 264, 3: 9467}),
    "position5": ("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
                  {1: 44, 2: 1486, 3: 62379}),
    "position6": ("r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",
                  {1: 46, 2: 2079, 3: 89890}),
}

CASES = [(name, depth, nodes)
         for name, (_, counts) in POSITIONS.items() for depth, nodes in counts.items()]


@pytest.mark.parametrize("name,depth,expected", CASES)
def test_perft_known_positions(name, depth, expected):
    board = Board.from_fen(POSITIONS[name][0])
    assert perft(board, depth) == expected


@pytest.mark.parametrize("name", POSITIONS)
def test_make_unmake_restores_everything(name):
    """After every move and its undo the board, rights and hash must be exactly as before."""
    fen = POSITIONS[name][0]
    board = Board.from_fen(fen)
    start_hash = board.hash
    for move in generate_legal_moves(board):
        board.make_move(move)
        board.unmake_move()
        assert board.to_fen() == fen
        assert board.hash == start_hash


@pytest.mark.parametrize("name", POSITIONS)
def test_incremental_hash_equals_a_fresh_hash(name):
    """The Zobrist hash is updated move by move; it must equal one computed from scratch,
    or the transposition table silently mixes up different positions."""
    board = Board.from_fen(POSITIONS[name][0])
    for move in generate_legal_moves(board)[:12]:
        board.make_move(move)
        assert board.hash == board._compute_hash()
        for reply in generate_legal_moves(board)[:6]:
            board.make_move(reply)
            assert board.hash == board._compute_hash()
            board.unmake_move()
        board.unmake_move()


def test_fen_round_trip():
    for fen, _ in POSITIONS.values():
        assert Board.from_fen(fen).to_fen() == fen
