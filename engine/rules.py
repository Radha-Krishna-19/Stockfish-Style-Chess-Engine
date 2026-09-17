"""
Game-end detection beyond plain checkmate/stalemate: insufficient material
and threefold repetition. Kept separate from movegen.py because repetition
needs a history of positions, which is the caller's (UI's) concern, not the
move generator's.
"""
from engine.movegen import generate_legal_moves, in_check

ONGOING = None
CHECKMATE = 'checkmate'
STALEMATE = 'stalemate'
DRAW_FIFTY_MOVE = 'draw_fifty_move'
DRAW_INSUFFICIENT_MATERIAL = 'draw_insufficient_material'
DRAW_REPETITION = 'draw_repetition'


def is_insufficient_material(board):
    pieces = [p for row in board.grid for p in row if p != '.']
    non_king = [p for p in pieces if p.upper() != 'K']
    if not non_king:
        return True  # K vs K
    if len(non_king) == 1 and non_king[0].upper() in ('N', 'B'):
        return True  # K+minor vs K
    if len(non_king) == 2 and all(p.upper() == 'B' for p in non_king):
        # K+B vs K+B is a draw only if the bishops are on the same color complex
        bishop_squares = []
        for r in range(8):
            for c in range(8):
                if board.grid[r][c].upper() == 'B':
                    bishop_squares.append((r + c) % 2)
        if len(bishop_squares) == 2 and bishop_squares[0] == bishop_squares[1]:
            return True
    return False


def game_result(board, position_hash_counts=None):
    """Returns None if the game is ongoing, else one of the module-level
    result constants above. `position_hash_counts` is an optional dict of
    {zobrist_hash: occurrences} maintained by the caller for repetition
    detection (Board.hash already folds in side-to-move/castling/en-passant,
    so equal hashes reliably mean equal positions for this purpose)."""
    if not generate_legal_moves(board):
        return CHECKMATE if in_check(board) else STALEMATE
    if board.halfmove_clock >= 100:
        return DRAW_FIFTY_MOVE
    if is_insufficient_material(board):
        return DRAW_INSUFFICIENT_MATERIAL
    if position_hash_counts and position_hash_counts.get(board.hash, 0) >= 3:
        return DRAW_REPETITION
    return ONGOING


def winner_side(board, result):
    """For CHECKMATE, the side to move has been mated -> the other side won."""
    if result == CHECKMATE:
        return 'black' if board.side_to_move == 'white' else 'white'
    return None
