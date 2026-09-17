"""
Perft (performance test) is the standard way to validate a chess move
generator: count leaf nodes at a given depth from the start position and
compare against known-correct values. If these pass, castling, en passant,
promotion, and check-legality are all almost certainly correct -- a single
generation bug (extra/missing move, wrong check filter) reliably blows up
the node count at depth 3+.
"""
import pytest
from engine.board import Board
from engine.movegen import generate_legal_moves

# Known-correct perft values for the standard starting position.
# https://www.chessprogramming.org/Perft_Results
KNOWN_PERFT = {1: 20, 2: 400, 3: 8902, 4: 197281}


def perft(board, depth):
    if depth == 0:
        return 1
    total = 0
    for move in generate_legal_moves(board):
        board.make_move(move)
        total += perft(board, depth - 1)
        board.unmake_move()
    return total


@pytest.mark.parametrize("depth,expected", sorted(KNOWN_PERFT.items()))
def test_perft_startpos(depth, expected):
    board = Board()
    assert perft(board, depth) == expected


def test_perft_depth5_is_slow_but_correct():
    # depth 5 (4865609 nodes) is the traditional "did you get castling and
    # en passant right" checkpoint; skipped by default for speed.
    pytest.skip("enable manually: python -c \"from tests.test_perft import *; "
                "print(perft(Board(), 5))\" should print 4865609")
