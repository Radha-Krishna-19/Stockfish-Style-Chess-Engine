"""
Small, exact tactical questions the coach and the bots ask about a position:
who wins a capture sequence, what is hanging, how many pieces aim at a king.
None of this searches; it reads the board.
"""
from engine.board import WHITE, BLACK
from engine.movegen import (BISHOP_DELTAS, KING_DELTAS, KNIGHT_DELTAS, ROOK_DELTAS,
                            generate_legal_captures, in_check, on_board)

VALUE = {'P': 100, 'N': 320, 'B': 330, 'R': 500, 'Q': 900, 'K': 10000}
NAME = {'P': 'pawn', 'N': 'knight', 'B': 'bishop', 'R': 'rook', 'Q': 'queen', 'K': 'king'}


def other(side):
    return BLACK if side == WHITE else WHITE


def side_of(piece):
    return None if piece == '.' else WHITE if piece.isupper() else BLACK


def attacks_from(grid, r, c):
    """Squares the piece on (r, c) attacks (occupied by either colour, or empty)."""
    p = grid[r][c]
    up = p.upper()
    out = []
    if up == 'P':
        d = -1 if p == 'P' else 1
        return [(r + d, c + dc) for dc in (-1, 1) if on_board(r + d, c + dc)]
    if up in 'NK':
        for dr, dc in (KNIGHT_DELTAS if up == 'N' else KING_DELTAS):
            if on_board(r + dr, c + dc):
                out.append((r + dr, c + dc))
        return out
    for dr, dc in {'B': BISHOP_DELTAS, 'R': ROOK_DELTAS, 'Q': KING_DELTAS}[up]:
        nr, nc = r + dr, c + dc
        while on_board(nr, nc):
            out.append((nr, nc))
            if grid[nr][nc] != '.':
                break
            nr, nc = nr + dr, nc + dc
    return out


def attackers(grid, sq, side):
    """Squares of `side`'s pieces attacking sq, cheapest piece first."""
    r, c = sq
    found = []
    white = side == WHITE

    def add(nr, nc, kinds):
        p = grid[nr][nc]
        if p != '.' and p.isupper() == white and p.upper() in kinds:
            found.append((VALUE[p.upper()], (nr, nc)))

    d = 1 if white else -1
    for dc in (-1, 1):
        if on_board(r + d, c + dc):
            add(r + d, c + dc, 'P')
    for dr, dc in KNIGHT_DELTAS:
        if on_board(r + dr, c + dc):
            add(r + dr, c + dc, 'N')
    for deltas, kinds in ((BISHOP_DELTAS, 'BQ'), (ROOK_DELTAS, 'RQ')):
        for dr, dc in deltas:
            nr, nc = r + dr, c + dc
            if on_board(nr, nc):
                add(nr, nc, 'K')
            while on_board(nr, nc):
                if grid[nr][nc] != '.':
                    add(nr, nc, kinds)
                    break
                nr, nc = nr + dr, nc + dc
    found.sort(key=lambda x: x[0])
    return [s for _, s in found]


def exchange(grid, sq, side):
    """Static exchange evaluation: what `side` gains by capturing on sq when both
    sides keep recapturing with their cheapest piece and may stop at any time."""
    target = grid[sq[0]][sq[1]]
    if target == '.':
        return 0
    att = attackers(grid, sq, side)
    if not att:
        return 0
    fr = att[0]
    mover = grid[fr[0]][fr[1]]
    if mover.upper() == 'K' and attackers(grid, sq, other(side)):
        return 0
    return max(0, _take(grid, fr, sq, side))


def _take(grid, fr, sq, side):
    target, mover = grid[sq[0]][sq[1]], grid[fr[0]][fr[1]]
    grid[fr[0]][fr[1]], grid[sq[0]][sq[1]] = '.', mover
    gain = VALUE.get(target.upper(), 0) - exchange(grid, sq, other(side))
    grid[fr[0]][fr[1]], grid[sq[0]][sq[1]] = mover, target
    return gain


def captured_value(board, move):
    p = board.piece_at(move.to_sq)
    if p != '.':
        return VALUE[p.upper()]
    if board.piece_at(move.from_sq).upper() == 'P' and move.to_sq == board.en_passant:
        return VALUE['P']
    return 0


def capture_gain(board, move):
    """Net material from playing this capture and letting the square settle."""
    if board.piece_at(move.to_sq) == '.':
        return captured_value(board, move)
    return _take(board.grid, move.from_sq, move.to_sq, board.side_to_move)


def best_capture(board):
    """(gain, move) of the capture that wins the side to move the most, using legal
    captures only, so pinned pieces and checks are respected."""
    best = (0, None)
    for m in generate_legal_captures(board):
        g = capture_gain(board, m)
        if g > best[0]:
            best = (g, m)
    return best


def threat_if_passed(board):
    """What the opponent could simply take if the side to move did nothing."""
    if in_check(board):
        return 0, None
    board.make_null_move()
    try:
        return best_capture(board)
    finally:
        board.unmake_null_move()


def king_zone(board, side):
    """The king's square, its neighbours, and one more rank in front of it."""
    k = board.find_king(side)
    if k is None:
        return set()
    f = -1 if side == WHITE else 1
    rows = {k[0] - 1, k[0], k[0] + 1, k[0] + 2 * f}
    return {(r, c) for r in rows for c in (k[1] - 1, k[1], k[1] + 1) if on_board(r, c)}


def king_attack(board, attacker):
    """The coach's attack meter. Pieces of `attacker` aiming at the enemy king's zone,
    against the pieces guarding it, plus the pawns in front of the king."""
    grid, defender = board.grid, other(attacker)
    zone = king_zone(board, defender)
    kr, kc = board.find_king(defender)
    att, dfn, idle = [], [], []
    for r in range(8):
        for c in range(8):
            p = grid[r][c]
            if p == '.' or p.upper() in 'PK':
                continue
            hits = any(s in zone for s in attacks_from(grid, r, c))
            if side_of(p) == attacker:
                (att if hits or (r, c) in zone else idle).append((r, c))
            elif (r, c) in zone or (hits and max(abs(r - kr), abs(c - kc)) <= 3):
                dfn.append((r, c))
    f = -1 if defender == WHITE else 1
    pawn = 'P' if defender == WHITE else 'p'
    shield = sum(1 for dc in (-1, 0, 1) for dr in (f, 2 * f)
                 if on_board(kr + dr, kc + dc) and grid[kr + dr][kc + dc] == pawn)
    return {"attackers": att, "defenders": dfn, "idle": idle, "shield": min(3, shield)}
