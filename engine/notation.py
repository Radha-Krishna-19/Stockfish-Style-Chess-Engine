"""
Algebraic notation, built entirely on our own move generator (no
python-chess dependency). to_san() renders a legal move in standard
algebraic notation given the position it's played from; parse_san() goes
the other way by generating all legal moves, rendering each to SAN, and
matching against the user's (whitespace/case/check-symbol tolerant) input.
"""
from engine.board import square_to_uci
from engine.movegen import generate_legal_moves, is_capture, in_check

FILES = "abcdefgh"


def _disambiguation(board, moves, move):
    """Return the file/rank/both needed to disambiguate `move` among same
    piece-type moves to the same destination square."""
    piece = board.piece_at(move.from_sq)
    same = [m for m in moves if m.to_sq == move.to_sq and m != move and
            board.piece_at(m.from_sq) == piece]
    if not same:
        return ""
    same_file = any(m.from_sq[1] == move.from_sq[1] for m in same)
    same_rank = any(m.from_sq[0] == move.from_sq[0] for m in same)
    from_uci = square_to_uci(move.from_sq)
    if not same_file:
        return from_uci[0]
    if not same_rank:
        return from_uci[1]
    return from_uci


def to_san(board, move, legal_moves=None):
    """Render `move` (legal in `board`'s current position) as SAN. Must be
    called BEFORE the move is played."""
    legal_moves = legal_moves if legal_moves is not None else generate_legal_moves(board)
    piece = board.piece_at(move.from_sq)
    up = piece.upper()

    if up == 'K' and abs(move.to_sq[1] - move.from_sq[1]) == 2:
        san = "O-O" if move.to_sq[1] == 6 else "O-O-O"
    else:
        capture = is_capture(board, move)
        dest = square_to_uci(move.to_sq)
        if up == 'P':
            san = (FILES[move.from_sq[1]] + "x" + dest) if capture else dest
            if move.promotion:
                san += "=" + move.promotion.upper()
        else:
            san = up + _disambiguation(board, legal_moves, move) + ("x" if capture else "") + dest

    board.make_move(move)
    if in_check(board):
        san += "#" if not generate_legal_moves(board) else "+"
    board.unmake_move()
    return san


def all_legal_with_san(board):
    """List of (move, san) pairs for the current position."""
    moves = generate_legal_moves(board)
    return [(m, to_san(board, m, moves)) for m in moves]


def parse_san(board, text):
    """Parse user input against the legal moves of the current position.
    Accepts SAN ('Nf3', 'exd5', 'O-O', 'e8=Q') and long algebraic
    ('e2e4', 'e7e8q'), case-insensitive, tolerant of trailing +/#/!/?."""
    cleaned = text.strip().replace("0-0-0", "O-O-O").replace("0-0", "O-O")
    stripped = cleaned.rstrip("+#!? ")

    pairs = all_legal_with_san(board)
    for move, san in pairs:
        san_bare = san.rstrip("+#")
        if san == stripped or san_bare == stripped or san.upper() == stripped.upper() or san_bare.upper() == stripped.upper():
            return move

    # fall back to long algebraic (e2e4 / e7e8q)
    lower = stripped.lower()
    if len(lower) in (4, 5) and lower[0] in FILES and lower[2] in FILES:
        try:
            from_sq = (8 - int(lower[1]), FILES.index(lower[0]))
            to_sq = (8 - int(lower[3]), FILES.index(lower[2]))
        except (ValueError, IndexError):
            from_sq = to_sq = None
        if from_sq is not None:
            promo = lower[4].upper() if len(lower) == 5 else None
            for move, _ in pairs:
                if move.from_sq == from_sq and move.to_sq == to_sq:
                    if promo is None or (move.promotion and move.promotion.upper() == promo):
                        return move
    raise ValueError(f"'{text}' is not a legal move in this position")
