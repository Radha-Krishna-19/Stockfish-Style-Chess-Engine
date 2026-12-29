"""
Board representation and make/unmake move logic.

The board is an 8x8 list of lists. board[0] is the 8th rank (black's back
rank), board[7] is the 1st rank (white's back rank); board[r][0] is the
a-file. Empty squares are '.'. White pieces are uppercase, black lowercase.

This module owns *pseudo-legal* move application only (no legality/check
filtering -- that lives in movegen.py, which is the only place that needs
to know what "legal" means). Board exposes make_move()/unmake_move() as an
in-place pair with an undo stack, which is what makes deep search fast
(no deepcopy per node).
"""
import random

WHITE, BLACK = 'white', 'black'

START_FEN_ROWS = [
    ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
    ['p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
    ['.', '.', '.', '.', '.', '.', '.', '.'],
    ['.', '.', '.', '.', '.', '.', '.', '.'],
    ['.', '.', '.', '.', '.', '.', '.', '.'],
    ['.', '.', '.', '.', '.', '.', '.', '.'],
    ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
    ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'],
]

PIECES = "PNBRQKpnbrqk"

random.seed(20260917)  # deterministic zobrist table -> reproducible TT behaviour
ZOBRIST_PIECE = {p: [[random.getrandbits(64) for _ in range(8)] for _ in range(8)] for p in PIECES}
ZOBRIST_SIDE = random.getrandbits(64)
ZOBRIST_CASTLE = {k: random.getrandbits(64) for k in ('K', 'Q', 'k', 'q')}
ZOBRIST_EP_FILE = [random.getrandbits(64) for _ in range(8)]


class Move:
    """A single move. Stored as from/to squares plus optional promotion piece."""
    __slots__ = ("from_sq", "to_sq", "promotion")

    def __init__(self, from_sq, to_sq, promotion=None):
        self.from_sq = from_sq
        self.to_sq = to_sq
        self.promotion = promotion  # e.g. 'Q'/'q', or None

    def __eq__(self, other):
        return (isinstance(other, Move) and self.from_sq == other.from_sq and
                self.to_sq == other.to_sq and self.promotion == other.promotion)

    def __hash__(self):
        return hash((self.from_sq, self.to_sq, self.promotion))

    def __repr__(self):
        return f"Move({self.from_sq}->{self.to_sq}{',' + self.promotion if self.promotion else ''})"

    def uci(self):
        """Long algebraic notation, e.g. 'e2e4' or 'e7e8q'."""
        f = square_to_uci(self.from_sq)
        t = square_to_uci(self.to_sq)
        promo = self.promotion.lower() if self.promotion else ""
        return f + t + promo


def square_to_uci(sq):
    r, c = sq
    return "abcdefgh"[c] + str(8 - r)


def uci_to_square(s):
    c = "abcdefgh".index(s[0])
    r = 8 - int(s[1])
    return (r, c)


class Board:
    def __init__(self):
        self.grid = [row[:] for row in START_FEN_ROWS]
        self.side_to_move = WHITE
        self.castling_rights = {'K': True, 'Q': True, 'k': True, 'q': True}
        self.en_passant = None  # square a pawn can be captured onto, or None
        self.halfmove_clock = 0
        self.fullmove_number = 1
        self._undo_stack = []
        self._null_undo_stack = []
        self.hash = self._compute_hash()

    # ---------------------------------------------------------------- utils
    def copy(self):
        b = Board.__new__(Board)
        b.grid = [row[:] for row in self.grid]
        b.side_to_move = self.side_to_move
        b.castling_rights = dict(self.castling_rights)
        b.en_passant = self.en_passant
        b.halfmove_clock = self.halfmove_clock
        b.fullmove_number = self.fullmove_number
        b._undo_stack = []
        b._null_undo_stack = []
        b.hash = self.hash
        return b

    def piece_at(self, sq):
        return self.grid[sq[0]][sq[1]]

    def is_white(self, piece):
        return piece != '.' and piece.isupper()

    def enemy_side(self):
        return BLACK if self.side_to_move == WHITE else WHITE

    def _compute_hash(self):
        h = 0
        for r in range(8):
            for c in range(8):
                p = self.grid[r][c]
                if p != '.':
                    h ^= ZOBRIST_PIECE[p][r][c]
        if self.side_to_move == BLACK:
            h ^= ZOBRIST_SIDE
        for k, v in self.castling_rights.items():
            if v:
                h ^= ZOBRIST_CASTLE[k]
        if self.en_passant:
            h ^= ZOBRIST_EP_FILE[self.en_passant[1]]
        return h

    # ------------------------------------------------------------- make/unmake
    def make_move(self, move):
        """Apply move in place. Pushes undo info so unmake_move() can reverse it.
        Caller is responsible for only calling this with pseudo-legal moves."""
        grid = self.grid
        fr, fc = move.from_sq
        tr, tc = move.to_sq
        piece = grid[fr][fc]
        captured = grid[tr][tc]
        prev_castling = dict(self.castling_rights)
        prev_ep = self.en_passant
        prev_halfmove = self.halfmove_clock
        prev_hash = self.hash
        is_ep_capture = False
        rook_move = None  # (from, to) of a castling rook, for undo

        h = self.hash
        # remove moving piece from origin
        h ^= ZOBRIST_PIECE[piece][fr][fc]

        # en passant capture: the captured pawn is not on the destination square
        if piece.upper() == 'P' and self.en_passant == move.to_sq and captured == '.':
            is_ep_capture = True
            cap_r = tr + 1 if piece == 'P' else tr - 1
            captured = grid[cap_r][tc]
            h ^= ZOBRIST_PIECE[captured][cap_r][tc]
            grid[cap_r][tc] = '.'

        if captured != '.' and not is_ep_capture:
            h ^= ZOBRIST_PIECE[captured][tr][tc]

        # castling: move the rook too
        if piece.upper() == 'K' and abs(tc - fc) == 2:
            row = fr
            if tc == 6:  # kingside
                rook_move = ((row, 7), (row, 5))
            else:  # queenside
                rook_move = ((row, 0), (row, 3))
            (rfr, rfc), (rtr, rtc) = rook_move
            rook = grid[rfr][rfc]
            h ^= ZOBRIST_PIECE[rook][rfr][rfc]
            grid[rfr][rfc] = '.'
            grid[rtr][rtc] = rook
            h ^= ZOBRIST_PIECE[rook][rtr][rtc]

        placed = move.promotion if move.promotion else piece
        grid[fr][fc] = '.'
        grid[tr][tc] = placed
        h ^= ZOBRIST_PIECE[placed][tr][tc]

        # castling rights bookkeeping
        for k, v in self.castling_rights.items():
            if v:
                h ^= ZOBRIST_CASTLE[k]
        if piece == 'K':
            self.castling_rights['K'] = False
            self.castling_rights['Q'] = False
        elif piece == 'k':
            self.castling_rights['k'] = False
            self.castling_rights['q'] = False
        if (fr, fc) == (7, 7) or (tr, tc) == (7, 7):
            self.castling_rights['K'] = False
        if (fr, fc) == (7, 0) or (tr, tc) == (7, 0):
            self.castling_rights['Q'] = False
        if (fr, fc) == (0, 7) or (tr, tc) == (0, 7):
            self.castling_rights['k'] = False
        if (fr, fc) == (0, 0) or (tr, tc) == (0, 0):
            self.castling_rights['q'] = False
        for k, v in self.castling_rights.items():
            if v:
                h ^= ZOBRIST_CASTLE[k]

        # en passant target square bookkeeping
        if prev_ep:
            h ^= ZOBRIST_EP_FILE[prev_ep[1]]
        new_ep = None
        if piece.upper() == 'P' and abs(tr - fr) == 2:
            new_ep = ((fr + tr) // 2, fc)
            h ^= ZOBRIST_EP_FILE[new_ep[1]]
        self.en_passant = new_ep

        if piece.upper() == 'P' or captured != '.':
            self.halfmove_clock = 0
        else:
            self.halfmove_clock += 1

        if self.side_to_move == BLACK:
            self.fullmove_number += 1

        h ^= ZOBRIST_SIDE
        self.side_to_move = self.enemy_side()
        self.hash = h

        self._undo_stack.append({
            'move': move, 'piece': piece, 'captured': captured,
            'is_ep_capture': is_ep_capture, 'rook_move': rook_move,
            'prev_castling': prev_castling, 'prev_ep': prev_ep,
            'prev_halfmove': prev_halfmove, 'prev_hash': prev_hash,
        })

    def unmake_move(self):
        info = self._undo_stack.pop()
        move = info['move']
        grid = self.grid
        fr, fc = move.from_sq
        tr, tc = move.to_sq
        piece = info['piece']

        grid[fr][fc] = piece
        grid[tr][tc] = '.'

        if info['is_ep_capture']:
            cap_r = tr + 1 if piece == 'P' else tr - 1
            grid[cap_r][tc] = info['captured']
        elif info['captured'] != '.':
            grid[tr][tc] = info['captured']

        if info['rook_move']:
            (rfr, rfc), (rtr, rtc) = info['rook_move']
            rook = grid[rtr][rtc]
            grid[rtr][rtc] = '.'
            grid[rfr][rfc] = rook

        self.castling_rights = info['prev_castling']
        self.en_passant = info['prev_ep']
        self.halfmove_clock = info['prev_halfmove']
        self.side_to_move = self.enemy_side()
        if self.side_to_move == BLACK:
            self.fullmove_number -= 1
        self.hash = info['prev_hash']

    # ------------------------------------------------------------ null move
    # A "null move" is search jargon, not a chess rule: it means "pass the
    # turn without moving anything", which is illegal in real chess but a
    # deliberately unsound trick search uses to prune (see search.py's
    # null-move pruning). It only ever touches side-to-move and the en
    # passant square, so it's cheap and trivially reversible.
    def make_null_move(self):
        prev_ep = self.en_passant
        h = self.hash
        if prev_ep:
            h ^= ZOBRIST_EP_FILE[prev_ep[1]]
        h ^= ZOBRIST_SIDE
        self.en_passant = None
        self.side_to_move = self.enemy_side()
        self.hash = h
        self._null_undo_stack.append(prev_ep)

    def unmake_null_move(self):
        prev_ep = self._null_undo_stack.pop()
        h = self.hash
        h ^= ZOBRIST_SIDE
        if prev_ep:
            h ^= ZOBRIST_EP_FILE[prev_ep[1]]
        self.side_to_move = self.enemy_side()
        self.en_passant = prev_ep
        self.hash = h

    # ------------------------------------------------------------------ misc
    def find_king(self, side):
        target = 'K' if side == WHITE else 'k'
        for r in range(8):
            row = self.grid[r]
            for c in range(8):
                if row[c] == target:
                    return (r, c)
        return None

    @classmethod
    def from_fen(cls, fen):
        b = cls.__new__(cls)
        parts = fen.strip().split()
        rows = parts[0].split('/')
        grid = []
        for row in rows:
            expanded = []
            for ch in row:
                if ch.isdigit():
                    expanded.extend(['.'] * int(ch))
                else:
                    expanded.append(ch)
            grid.append(expanded)
        b.grid = grid
        b.side_to_move = WHITE if (len(parts) < 2 or parts[1] == 'w') else BLACK
        cr_str = parts[2] if len(parts) > 2 else '-'
        b.castling_rights = {k: (k in cr_str) for k in "KQkq"}
        ep = parts[3] if len(parts) > 3 else '-'
        b.en_passant = uci_to_square(ep) if ep != '-' else None
        b.halfmove_clock = int(parts[4]) if len(parts) > 4 else 0
        b.fullmove_number = int(parts[5]) if len(parts) > 5 else 1
        b._undo_stack = []
        b._null_undo_stack = []
        b.hash = b._compute_hash()
        return b

    def to_fen(self):
        rows = []
        for row in self.grid:
            empty = 0
            s = ""
            for cell in row:
                if cell == '.':
                    empty += 1
                else:
                    if empty:
                        s += str(empty)
                        empty = 0
                    s += cell
            if empty:
                s += str(empty)
            rows.append(s)
        position = '/'.join(rows)
        stm = 'w' if self.side_to_move == WHITE else 'b'
        cr = self.castling_rights
        cr_str = ''.join(k for k in "KQkq" if cr.get(k)) or '-'
        ep_str = square_to_uci(self.en_passant) if self.en_passant else '-'
        return f"{position} {stm} {cr_str} {ep_str} {self.halfmove_clock} {self.fullmove_number}"
