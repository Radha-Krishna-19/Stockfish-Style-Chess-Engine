"""
Static evaluation. Always returns a score in centipawns from White's point
of view (positive = good for White); search.py negates it for the side to
move (standard negamax convention).
"""
from engine.board import WHITE, BLACK
from engine.movegen import generate_legal_moves, square_attacked_by

PIECE_VALUES = {'P': 100, 'N': 320, 'B': 330, 'R': 500, 'Q': 900, 'K': 0}

PAWN_TABLE = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5, 5, 10, 25, 25, 10, 5, 5],
    [0, 0, 0, 20, 20, 0, 0, 0],
    [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -20, -20, 10, 10, 5],
    [0, 0, 0, 0, 0, 0, 0, 0],
]
KNIGHT_TABLE = [
    [-50, -40, -30, -30, -30, -30, -40, -50],
    [-40, -20, 0, 5, 5, 0, -20, -40],
    [-30, 5, 10, 15, 15, 10, 5, -30],
    [-30, 0, 15, 20, 20, 15, 0, -30],
    [-30, 5, 15, 20, 20, 15, 5, -30],
    [-30, 0, 10, 15, 15, 10, 0, -30],
    [-40, -20, 0, 0, 0, 0, -20, -40],
    [-50, -40, -30, -30, -30, -30, -40, -50],
]
BISHOP_TABLE = [
    [-20, -10, -10, -10, -10, -10, -10, -20],
    [-10, 5, 0, 0, 0, 0, 5, -10],
    [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 0, 10, 10, 10, 10, 0, -10],
    [-10, 5, 5, 10, 10, 5, 5, -10],
    [-10, 0, 5, 10, 10, 5, 0, -10],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-20, -10, -10, -10, -10, -10, -10, -20],
]
ROOK_TABLE = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [5, 10, 10, 10, 10, 10, 10, 5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [0, 0, 0, 5, 5, 0, 0, 0],
]
QUEEN_TABLE = [
    [-20, -10, -10, -5, -5, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 5, 5, 5, 0, -10],
    [-5, 0, 5, 5, 5, 5, 0, -5],
    [0, 0, 5, 5, 5, 5, 0, -5],
    [-10, 5, 5, 5, 5, 5, 0, -10],
    [-10, 0, 5, 0, 0, 0, 0, -10],
    [-20, -10, -10, -5, -5, -10, -10, -20],
]
KING_TABLE_MID = [
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-20, -30, -30, -40, -40, -30, -30, -20],
    [-10, -20, -20, -20, -20, -20, -20, -10],
    [20, 20, 0, 0, 0, 0, 20, 20],
    [20, 30, 10, 0, 0, 10, 30, 20],
]
KING_TABLE_END = [
    [-50, -40, -30, -20, -20, -30, -40, -50],
    [-30, -20, -10, 0, 0, -10, -20, -30],
    [-30, -10, 20, 30, 30, 20, -10, -30],
    [-30, -10, 30, 40, 40, 30, -10, -30],
    [-30, -10, 30, 40, 40, 30, -10, -30],
    [-30, -10, 20, 30, 30, 20, -10, -30],
    [-30, -30, 0, 0, 0, 0, -30, -30],
    [-50, -30, -30, -30, -30, -30, -30, -50],
]

TABLES = {'P': PAWN_TABLE, 'N': KNIGHT_TABLE, 'B': BISHOP_TABLE, 'R': ROOK_TABLE, 'Q': QUEEN_TABLE}

CHECKMATE_SCORE = 100000


def is_endgame(board):
    queens = sum(1 for r in board.grid for p in r if p in 'Qq')
    minors_majors = sum(1 for r in board.grid for p in r if p.upper() in 'NBRQ')
    return queens == 0 or minors_majors <= 4


def piece_square_value(piece, r, c, endgame):
    is_w = piece.isupper()
    up = piece.upper()
    row = r if is_w else 7 - r
    if up == 'K':
        table = KING_TABLE_END if endgame else KING_TABLE_MID
    else:
        table = TABLES.get(up)
        if table is None:
            return 0
    val = table[row][c]
    return val if is_w else -val


def pawn_structure_penalty(board, is_white_side):
    grid = board.grid
    pawn_char = 'P' if is_white_side else 'p'
    files = [[] for _ in range(8)]
    for r in range(8):
        for c in range(8):
            if grid[r][c] == pawn_char:
                files[c].append(r)
    penalty = 0
    for i, ranks in enumerate(files):
        if len(ranks) > 1:
            penalty += 15 * (len(ranks) - 1)  # doubled
        if ranks:
            has_neighbor = (i > 0 and files[i - 1]) or (i < 7 and files[i + 1])
            if not has_neighbor:
                penalty += 15 * len(ranks)  # isolated
    return penalty


# What a passed pawn is worth by how many squares it still has to go (index 1 = one step
# from queening). The endgame column is larger: fewer pieces are left to stop it.
PASSED_MID = [0, 90, 55, 32, 18, 10, 6]
PASSED_END = [0, 210, 120, 68, 38, 22, 14]


def passed_pawns(board, endgame):
    """Score for pawns that no enemy pawn can stop, White positive."""
    grid = board.grid
    white, black = [], []
    for r in range(1, 7):
        row = grid[r]
        for c in range(8):
            if row[c] == 'P':
                white.append((r, c))
            elif row[c] == 'p':
                black.append((r, c))
    if not white and not black:
        return 0
    table = PASSED_END if endgame else PASSED_MID
    score = 0
    pieces_w = pieces_b = 0
    kings = {}
    if endgame:
        for r in range(8):
            for c in range(8):
                p = grid[r][c]
                if p in 'NBRQ':
                    pieces_w += 1
                elif p in 'nbrq':
                    pieces_b += 1
                elif p == 'K' or p == 'k':
                    kings[p] = (r, c)
    for mine, theirs, sign, step, foe_king, foe_pieces, foe_side in (
            (white, black, 1, -1, 'k', pieces_b, BLACK), (black, white, -1, 1, 'K', pieces_w, WHITE)):
        for r, c in mine:
            if any(abs(ec - c) <= 1 and (er - r) * step > 0 for er, ec in theirs):
                continue
            to_go = r if step == -1 else 7 - r
            value = table[to_go]
            if grid[r + step][c] != '.':
                value = value * 3 // 5                        # blockaded
            elif endgame and not foe_pieces and foe_king in kings:
                # rule of the square: a lone king too far away never catches the pawn
                kr, kc = kings[foe_king]
                goal = 0 if step == -1 else 7
                reach = max(abs(kr - goal), abs(kc - c)) - (1 if board.side_to_move == foe_side else 0)
                if reach > to_go:
                    value += 450
            score += sign * value
    return score


def mop_up(board, material):
    """With a decisive lead and few pieces left, push the lone king to the edge and bring
    ours closer. This is how a won endgame turns into mate instead of shuffling."""
    if abs(material) < 300:
        return 0
    loser, winner = ('k', 'K') if material > 0 else ('K', 'k')
    where = {}
    for r in range(8):
        for c in range(8):
            if board.grid[r][c] in 'Kk':
                where[board.grid[r][c]] = (r, c)
    if len(where) < 2:
        return 0
    (lr, lc), (wr, wc) = where[loser], where[winner]
    edge = max(3 - lr, lr - 4) + max(3 - lc, lc - 4)
    near = 14 - (abs(lr - wr) + abs(lc - wc))
    return (8 * edge + 4 * near) * (1 if material > 0 else -1)


def king_safety_score(board, is_white_side):
    king_char = 'K' if is_white_side else 'k'
    king_sq = None
    for r in range(8):
        for c in range(8):
            if board.grid[r][c] == king_char:
                king_sq = (r, c)
                break
        if king_sq:
            break
    if king_sq is None:
        return 0
    kr, kc = king_sq
    shield = 0
    pawn_char = 'P' if is_white_side else 'p'
    direction = -1 if is_white_side else 1
    for dc in (-1, 0, 1):
        nr, nc = kr + direction, kc + dc
        if 0 <= nr < 8 and 0 <= nc < 8 and board.grid[nr][nc] == pawn_char:
            shield += 1
    return shield * 10


def evaluate(board):
    """Absolute score (centipawns, White positive)."""
    grid = board.grid
    endgame = is_endgame(board)
    score = 0
    material = 0
    for r in range(8):
        for c in range(8):
            piece = grid[r][c]
            if piece == '.':
                continue
            base = PIECE_VALUES.get(piece.upper(), 0)
            material += base if piece.isupper() else -base
            score += piece_square_value(piece, r, c, endgame)

    score += material
    score += passed_pawns(board, endgame)
    if endgame:
        score += mop_up(board, material)
    score -= pawn_structure_penalty(board, True)
    score += pawn_structure_penalty(board, False)
    score += king_safety_score(board, True)
    score -= king_safety_score(board, False)

    # Cheap mobility proxy: count squares attacked from current side without
    # a full move generation for the opponent (keeps eval fast in the hot path).
    white_mobility = _pseudo_mobility(board, True)
    black_mobility = _pseudo_mobility(board, False)
    score += 3 * (white_mobility - black_mobility)

    return score


def _pseudo_mobility(board, is_white_side):
    from engine.movegen import KNIGHT_DELTAS, BISHOP_DELTAS, ROOK_DELTAS, KING_DELTAS, on_board, is_own
    grid = board.grid
    side_flag = is_white_side
    count = 0
    for r in range(8):
        for c in range(8):
            p = grid[r][c]
            if p == '.' or p.isupper() != side_flag:
                continue
            up = p.upper()
            if up == 'N':
                for dr, dc in KNIGHT_DELTAS:
                    nr, nc = r + dr, c + dc
                    if on_board(nr, nc) and (grid[nr][nc] == '.' or grid[nr][nc].isupper() != side_flag):
                        count += 1
            elif up in ('B', 'R', 'Q'):
                deltas = {'B': BISHOP_DELTAS, 'R': ROOK_DELTAS, 'Q': KING_DELTAS}[up]
                for dr, dc in deltas:
                    nr, nc = r + dr, c + dc
                    while on_board(nr, nc):
                        if grid[nr][nc] == '.':
                            count += 1
                        else:
                            if grid[nr][nc].isupper() != side_flag:
                                count += 1
                            break
                        nr += dr
                        nc += dc
    return count
