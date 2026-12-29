"""
Fully legal move generation.

Pseudo-legal moves are generated per-piece, then filtered: any move that
could expose the mover's own king is played on the board and checked. This is the piece the original project was missing:
it only ever generated pseudo-legal moves, which allowed "moving into
check" as a legal move.
"""
from engine.board import Move, WHITE, BLACK

KNIGHT_DELTAS = [(-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1)]
BISHOP_DELTAS = [(-1, -1), (-1, 1), (1, -1), (1, 1)]
ROOK_DELTAS = [(-1, 0), (1, 0), (0, -1), (0, 1)]
KING_DELTAS = BISHOP_DELTAS + ROOK_DELTAS


def on_board(r, c):
    return 0 <= r < 8 and 0 <= c < 8


def is_white_piece(p):
    return p != '.' and p.isupper()


def is_black_piece(p):
    return p != '.' and p.islower()


def is_own(p, side):
    return is_white_piece(p) if side == WHITE else is_black_piece(p)


def is_enemy(p, side):
    return is_black_piece(p) if side == WHITE else is_white_piece(p)


def square_attacked_by(board, sq, attacker_side):
    """Is square `sq` attacked by any piece belonging to attacker_side?"""
    grid = board.grid
    r, c = sq

    pawn_dir = 1 if attacker_side == WHITE else -1  # white pawns attack "upward" (toward row-1)
    pawn_char = 'P' if attacker_side == WHITE else 'p'
    for dc in (-1, 1):
        nr, nc = r + pawn_dir, c + dc
        if on_board(nr, nc) and grid[nr][nc] == pawn_char:
            return True

    knight_char = 'N' if attacker_side == WHITE else 'n'
    for dr, dc in KNIGHT_DELTAS:
        nr, nc = r + dr, c + dc
        if on_board(nr, nc) and grid[nr][nc] == knight_char:
            return True

    bishop_chars = ('B', 'Q') if attacker_side == WHITE else ('b', 'q')
    for dr, dc in BISHOP_DELTAS:
        nr, nc = r + dr, c + dc
        while on_board(nr, nc):
            sq2 = grid[nr][nc]
            if sq2 != '.':
                if sq2 in bishop_chars:
                    return True
                break
            nr += dr
            nc += dc

    rook_chars = ('R', 'Q') if attacker_side == WHITE else ('r', 'q')
    for dr, dc in ROOK_DELTAS:
        nr, nc = r + dr, c + dc
        while on_board(nr, nc):
            sq2 = grid[nr][nc]
            if sq2 != '.':
                if sq2 in rook_chars:
                    return True
                break
            nr += dr
            nc += dc

    king_char = 'K' if attacker_side == WHITE else 'k'
    for dr, dc in KING_DELTAS:
        nr, nc = r + dr, c + dc
        if on_board(nr, nc) and grid[nr][nc] == king_char:
            return True

    return False


def in_check(board, side=None):
    side = side or board.side_to_move
    king_sq = board.find_king(side)
    if king_sq is None:
        return True
    enemy = BLACK if side == WHITE else WHITE
    return square_attacked_by(board, king_sq, enemy)


def _pseudo_legal_moves(board):
    grid = board.grid
    side = board.side_to_move
    moves = []
    forward = -1 if side == WHITE else 1
    start_rank = 6 if side == WHITE else 1
    promo_rank = 0 if side == WHITE else 7
    promo_pieces = "QRBN" if side == WHITE else "qrbn"
    pawn_char = 'P' if side == WHITE else 'p'

    for r in range(8):
        for c in range(8):
            p = grid[r][c]
            if not is_own(p, side):
                continue
            up = p.upper()

            if up == 'P':
                nr = r + forward
                if on_board(nr, c) and grid[nr][c] == '.':
                    if nr == promo_rank:
                        for promo in promo_pieces:
                            moves.append(Move((r, c), (nr, c), promo))
                    else:
                        moves.append(Move((r, c), (nr, c)))
                        nr2 = r + 2 * forward
                        if r == start_rank and grid[nr2][c] == '.':
                            moves.append(Move((r, c), (nr2, c)))
                for dc in (-1, 1):
                    nc = c + dc
                    if not on_board(nr, nc):
                        continue
                    target = grid[nr][nc]
                    if is_enemy(target, side):
                        if nr == promo_rank:
                            for promo in promo_pieces:
                                moves.append(Move((r, c), (nr, nc), promo))
                        else:
                            moves.append(Move((r, c), (nr, nc)))
                    elif board.en_passant == (nr, nc):
                        moves.append(Move((r, c), (nr, nc)))

            elif up == 'N':
                for dr, dc in KNIGHT_DELTAS:
                    nr, nc = r + dr, c + dc
                    if on_board(nr, nc) and not is_own(grid[nr][nc], side):
                        moves.append(Move((r, c), (nr, nc)))

            elif up in ('B', 'R', 'Q'):
                deltas = {'B': BISHOP_DELTAS, 'R': ROOK_DELTAS, 'Q': KING_DELTAS}[up]
                for dr, dc in deltas:
                    nr, nc = r + dr, c + dc
                    while on_board(nr, nc):
                        target = grid[nr][nc]
                        if target == '.':
                            moves.append(Move((r, c), (nr, nc)))
                        else:
                            if is_enemy(target, side):
                                moves.append(Move((r, c), (nr, nc)))
                            break
                        nr += dr
                        nc += dc

            elif up == 'K':
                for dr, dc in KING_DELTAS:
                    nr, nc = r + dr, c + dc
                    if on_board(nr, nc) and not is_own(grid[nr][nc], side):
                        moves.append(Move((r, c), (nr, nc)))

    moves.extend(_castling_moves(board, side))
    return moves


def _castling_moves(board, side):
    grid = board.grid
    moves = []
    rights = board.castling_rights
    enemy = BLACK if side == WHITE else WHITE
    if side == WHITE:
        row, king_flag, queen_flag = 7, 'K', 'Q'
    else:
        row, king_flag, queen_flag = 0, 'k', 'q'

    king_home = (row, 4)
    if board.grid[row][4] != ('K' if side == WHITE else 'k'):
        return moves
    if square_attacked_by(board, king_home, enemy):
        return moves

    if rights.get(king_flag) and grid[row][5] == '.' and grid[row][6] == '.' and grid[row][7] == ('R' if side == WHITE else 'r'):
        if not square_attacked_by(board, (row, 5), enemy) and not square_attacked_by(board, (row, 6), enemy):
            moves.append(Move((row, 4), (row, 6)))

    if rights.get(queen_flag) and grid[row][1] == '.' and grid[row][2] == '.' and grid[row][3] == '.' and grid[row][0] == ('R' if side == WHITE else 'r'):
        if not square_attacked_by(board, (row, 3), enemy) and not square_attacked_by(board, (row, 2), enemy):
            moves.append(Move((row, 4), (row, 2)))

    return moves


def _filter_legal(board, moves):
    """Drop moves that leave the mover's own king in check.

    Playing a move to test it is slow, so it is only done when the move could matter: the
    king itself moves, we are in check, it is en passant (two pawns leave one rank), or
    the piece stands on a line with its own king and so might be pinned. Any other move
    cannot expose the king. Perft checks that this shortcut is exact."""
    side = board.side_to_move
    king = board.find_king(side)
    if king is None:
        return []
    kr, kc = king
    must_test = in_check(board, side)
    legal = []
    for m in moves:
        r, c = m.from_sq
        if not (must_test or (r, c) == king or r == kr or c == kc or abs(r - kr) == abs(c - kc)
                or m.to_sq == board.en_passant):
            legal.append(m)
            continue
        board.make_move(m)
        if not in_check(board, side):
            legal.append(m)
        board.unmake_move()
    return legal


def generate_legal_moves(board):
    """All fully legal moves for the side to move."""
    return _filter_legal(board, _pseudo_legal_moves(board))


def generate_legal_captures(board):
    """Legal captures only."""
    return _filter_legal(board, [m for m in _pseudo_legal_moves(board) if is_capture(board, m)])


def generate_forcing_moves(board):
    """Captures and queen promotions: all that quiescence search looks at. Promotions
    matter as much as captures; leaving them out hides a pawn about to queen."""
    return _filter_legal(board, [m for m in _pseudo_legal_moves(board)
                                 if (m.promotion in 'Qq' if m.promotion else is_capture(board, m))])


def is_capture(board, move):
    if board.piece_at(move.to_sq) != '.':
        return True
    piece = board.piece_at(move.from_sq)
    return piece.upper() == 'P' and move.to_sq == board.en_passant


def game_state(board):
    """Returns one of: 'checkmate', 'stalemate', 'draw_fifty', 'ongoing'."""
    moves = generate_legal_moves(board)
    if not moves:
        return 'checkmate' if in_check(board) else 'stalemate'
    if board.halfmove_clock >= 100:
        return 'draw_fifty'
    return 'ongoing'
