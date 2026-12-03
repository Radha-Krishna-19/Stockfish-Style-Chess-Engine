"""Does the search actually find chess? Small, known tactics with one right answer."""
import pytest
from engine.board import Board
from engine.movegen import generate_legal_moves
from engine.search import Search

def best(fen, seconds=3.0):
    board = Board.from_fen(fen)
    move, info = Search().find_best_move(board, time_limit_s=seconds)
    return move, info


def test_finds_back_rank_mate():
    move, _ = best("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1")
    assert move.uci() == "a1a8"


def test_takes_the_free_queen():
    move, _ = best("4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1")
    assert move.uci() == "d1d5"


def test_does_not_stalemate_when_winning():
    """White (K+Q vs K) has moves that stalemate; the engine must avoid every one of them."""
    fen = "7k/8/5K2/8/8/8/8/6Q1 w - - 0 1"
    board = Board.from_fen(fen)
    move, _ = Search().find_best_move(board, time_limit_s=2.0)
    board.make_move(move)
    from engine.movegen import in_check
    assert generate_legal_moves(board) or in_check(board), "stalemated a won position"


def test_finds_mate_in_two():
    # King and rook against king: mate in two with correct play.
    fen = "7k/8/5K2/8/8/8/8/R7 w - - 0 1"
    board = Board.from_fen(fen)
    search = Search()
    move, info = search.find_best_move(board, time_limit_s=4.0)
    board.make_move(move)
    replies = generate_legal_moves(board)
    # After the best move every black reply must allow mate in 1 (or be mate already).
    assert replies
    for reply in replies:
        board.make_move(reply)
        mates = []
        for m in generate_legal_moves(board):
            board.make_move(m)
            mates.append(not generate_legal_moves(board) and _checked(board))
            board.unmake_move()
        board.unmake_move()
        assert any(mates), f"no mate in 1 after {move.uci()} {reply.uci()}"


def _checked(board):
    from engine.movegen import in_check
    return in_check(board)


def test_returns_none_when_checkmated():
    board = Board.from_fen("R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1")
    move, info = Search().find_best_move(board, time_limit_s=1.0)
    assert move is None and info["reason"] == "checkmate"


def test_a_forced_move_is_played_instantly():
    board = Board.from_fen("7k/8/8/8/8/8/6q1/7K w - - 0 1")
    legal = generate_legal_moves(board)
    assert len(legal) == 1
    move, info = Search().find_best_move(board, time_limit_s=5.0)
    assert move == legal[0] and info.get("forced")


def test_respects_the_time_limit():
    import time
    board = Board()
    t = time.time()
    Search().find_best_move(board, time_limit_s=1.0)
    assert time.time() - t < 2.5


def test_transposition_table_saves_work():
    """Same position, same depth: a warm table visits fewer nodes than a cold one."""
    board = Board.from_fen("r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10")
    cold = Search()
    cold.find_best_move(board, time_limit_s=30, max_depth=3)
    cold_nodes = cold.nodes
    warm_nodes = []
    cold.find_best_move(board, time_limit_s=30, max_depth=3)
    warm_nodes.append(cold.nodes)
    assert warm_nodes[0] < cold_nodes


def test_search_never_changes_the_callers_board_even_when_time_runs_out():
    """Regression: a timeout used to leave the searched board half-played."""
    from engine.board import Board
    from engine.search import Search
    b = Board.from_fen("4k3/8/8/8/8/8/8/3QK3 w - - 0 1")
    before = (b.to_fen(), b.hash, [row[:] for row in b.grid])
    Search().find_best_move(b, time_limit_s=0.4, max_depth=6)
    assert (b.to_fen(), b.hash, b.grid) == before
