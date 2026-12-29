"""
Iterative-deepening negamax with alpha-beta / PVS, quiescence search, a
Zobrist-keyed transposition table, killer moves, history heuristic,
null-move pruning, late move reductions, and aspiration windows -- the
same family of techniques classical (pre-NNUE) Stockfish search is built
from, scaled down to what's practical in pure Python.

Public entry point: Search.find_best_move(board, time_limit_s, on_info=...)
"""
import time
from engine.board import WHITE
from engine.movegen import generate_legal_moves, generate_forcing_moves, is_capture, in_check
from engine.evaluate import evaluate, CHECKMATE_SCORE

MATE_THRESHOLD = CHECKMATE_SCORE - 1000
MAX_QUIESCENCE_DEPTH = 6

TT_EXACT, TT_LOWER, TT_UPPER = 0, 1, 2

PIECE_ORDER_VALUE = {'P': 1, 'N': 3, 'B': 3, 'R': 5, 'Q': 9, 'K': 20}

NULL_MOVE_MIN_DEPTH = 3
NULL_MOVE_REDUCTION = 2

LMR_MIN_DEPTH = 3
LMR_MIN_MOVE_INDEX = 3  # don't reduce any of the first few moves searched


class TimeUp(Exception):
    pass


def has_non_pawn_material(board, side):
    """King+pawn endgames are where null-move pruning is unsound (zugzwang:
    a side can be forced into a worse position by having to move at all, so
    "assume passing is at least as good as any move" stops holding). Skip
    null-move pruning whenever the side to move has nothing but king and
    pawns."""
    is_white = side == WHITE
    for row in board.grid:
        for p in row:
            if p == '.' or p.isupper() != is_white:
                continue
            if p.upper() not in ('P', 'K'):
                return True
    return False


class Search:
    def __init__(self):
        self.tt = {}
        self.killer_moves = {}     # depth -> [move, move]
        self.history = {}          # (piece, to_sq) -> score
        self.nodes = 0
        self.start_time = 0.0
        self.time_limit = 4.0
        self.stop_requested = False
        self.scores_by_depth = {}  # depth -> score of the last find_best_move
        self.seen = frozenset()    # hashes of positions already reached in the real game
        self.path = []             # hashes on the line being searched
        self.ply_limit = 64

    # ------------------------------------------------------------- utilities
    def _begin(self, board, time_limit_s, depth):
        self.start_time = time.time()
        self.time_limit = time_limit_s
        self.stop_requested = False
        self.path = [board.hash]
        self.ply_limit = max(8, 2 * depth + 4)

    def _time_check(self):
        self.nodes += 1
        if self.nodes % 512 == 0:
            if self.stop_requested or (time.time() - self.start_time) > self.time_limit:
                raise TimeUp()

    def _score_move(self, board, move, depth, tt_move):
        if tt_move is not None and move == tt_move:
            return 1_000_000
        if move.promotion:
            return 110_000 if move.promotion in 'Qq' else -1
        if is_capture(board, move):
            victim = board.piece_at(move.to_sq)
            if victim == '.':  # en passant
                victim_val = PIECE_ORDER_VALUE['P']
            else:
                victim_val = PIECE_ORDER_VALUE.get(victim.upper(), 0)
            attacker_val = PIECE_ORDER_VALUE.get(board.piece_at(move.from_sq).upper(), 0)
            return 100_000 + victim_val * 10 - attacker_val
        killers = self.killer_moves.get(depth, ())
        if move in killers:
            return 90_000
        piece = board.piece_at(move.from_sq)
        return self.history.get((piece, move.to_sq), 0)

    def _ordered_moves(self, board, depth, tt_move):
        moves = generate_legal_moves(board)
        moves.sort(key=lambda m: self._score_move(board, m, depth, tt_move), reverse=True)
        return moves

    @staticmethod
    def _pawn_near_promotion(board, move):
        """After the move: did it put a pawn on its sixth or seventh rank?"""
        p, r = board.grid[move.to_sq[0]][move.to_sq[1]], move.to_sq[0]
        return (p == 'P' and r <= 2) or (p == 'p' and r >= 5)

    # --------------------------------------------------------------- search
    def quiescence(self, board, alpha, beta, qdepth=0):
        self._time_check()
        stand_pat = evaluate(board)
        if board.side_to_move != WHITE:
            stand_pat = -stand_pat

        if qdepth >= MAX_QUIESCENCE_DEPTH:
            return stand_pat
        if stand_pat >= beta:
            return beta
        if stand_pat > alpha:
            alpha = stand_pat

        captures = generate_forcing_moves(board)
        captures.sort(key=lambda m: self._score_move(board, m, -1, None), reverse=True)

        for move in captures:
            board.make_move(move)
            score = -self.quiescence(board, -beta, -alpha, qdepth + 1)
            board.unmake_move()
            if score >= beta:
                return beta
            if score > alpha:
                alpha = score
        return alpha

    def negamax(self, board, depth, alpha, beta, ply=0, allow_null=True):
        self._time_check()
        # Repeating a position (from the game or from this line) is worth a draw. Without
        # this a winning side happily gives the same checks for ever, and a losing side
        # does not see that perpetual check would save it.
        if ply > 0 and (board.hash in self.seen or board.hash in self.path or board.halfmove_clock >= 100):
            return 0, None
        side_in_check = in_check(board)
        # A check must be answered, so it does not use up depth. Otherwise a few checks are
        # enough to push a disaster (a pawn queening) just out of sight.
        if side_in_check and ply < self.ply_limit:
            depth += 1
        alpha_orig = alpha

        tt_entry = self.tt.get(board.hash)
        tt_move = None
        if tt_entry and tt_entry['depth'] >= depth:
            tt_move = tt_entry['move']
            if tt_entry['flag'] == TT_EXACT:
                return tt_entry['score'], tt_entry['move']
            elif tt_entry['flag'] == TT_LOWER:
                alpha = max(alpha, tt_entry['score'])
            elif tt_entry['flag'] == TT_UPPER:
                beta = min(beta, tt_entry['score'])
            if alpha >= beta:
                return tt_entry['score'], tt_entry['move']
        elif tt_entry:
            tt_move = tt_entry['move']

        if depth <= 0:
            return self.quiescence(board, alpha, beta), None

        # Null-move pruning: "what if I just passed my turn here?" If the
        # opponent still can't do anything about it (a shallow search of
        # the resulting position still fails high), this position is so
        # good that a real move would only fail high too -- skip searching
        # it properly and prune. Unsound in general (that's why it's a
        # "null" move, not a real one) but a large, well-established
        # practical speedup; the guards below are what keep it safe enough
        # to use (never while in check, never in a bare king+pawn endgame,
        # never twice in a row, never near mate scores).
        if (allow_null and depth >= NULL_MOVE_MIN_DEPTH and not side_in_check
                and abs(beta) < MATE_THRESHOLD
                and has_non_pawn_material(board, board.side_to_move)):
            board.make_null_move()
            reduced = depth - 1 - NULL_MOVE_REDUCTION
            null_score, _ = self.negamax(board, reduced, -beta, -beta + 1, ply + 1, allow_null=False)
            null_score = -null_score
            board.unmake_null_move()
            if null_score >= beta:
                return beta, None

        moves = self._ordered_moves(board, depth, tt_move)
        if not moves:
            if side_in_check:
                return -(CHECKMATE_SCORE - ply), None
            return 0, None

        best_move = moves[0]
        best_score = float('-inf')
        first = True
        self.path.append(board.hash)
        for idx, move in enumerate(moves):
            is_quiet = not is_capture(board, move) and move.promotion is None
            board.make_move(move)
            if first:
                score, _ = self.negamax(board, depth - 1, -beta, -alpha, ply + 1)
                score = -score
                first = False
            else:
                # Late move reduction: moves this far down a well-ordered
                # list are usually not the best one, so search them
                # shallower first and only pay for a full-depth re-search
                # if that shallow look says they might actually be good.
                # Never reduce captures/promotions, checking moves, or
                # anything while the side to move is already in check --
                # those are exactly the tactical moves a reduction could
                # cause the search to miss.
                reduction = 0
                if (depth >= LMR_MIN_DEPTH and idx >= LMR_MIN_MOVE_INDEX
                        and is_quiet and not self._pawn_near_promotion(board, move) and not side_in_check and not in_check(board)):
                    reduction = 2 if idx >= 10 else 1
                search_depth = max(depth - 1 - reduction, 0)

                score, _ = self.negamax(board, search_depth, -alpha - 1, -alpha, ply + 1)
                score = -score
                if reduction and score > alpha:
                    score, _ = self.negamax(board, depth - 1, -alpha - 1, -alpha, ply + 1)
                    score = -score
                if alpha < score < beta:
                    score, _ = self.negamax(board, depth - 1, -beta, -score, ply + 1)
                    score = -score
            board.unmake_move()

            if score > best_score:
                best_score = score
                best_move = move
            if best_score > alpha:
                alpha = best_score
            if alpha >= beta:
                if is_quiet:
                    ks = self.killer_moves.setdefault(depth, [])
                    if move not in ks:
                        ks.insert(0, move)
                        del ks[2:]
                    piece = board.piece_at(move.from_sq)
                    key = (piece, move.to_sq)
                    self.history[key] = self.history.get(key, 0) + depth * depth
                break

        self.path.pop()
        flag = TT_EXACT
        if best_score <= alpha_orig:
            flag = TT_UPPER
        elif best_score >= beta:
            flag = TT_LOWER
        self.tt[board.hash] = {'depth': depth, 'score': best_score, 'flag': flag, 'move': best_move}
        return best_score, best_move

    def find_best_move(self, board, time_limit_s=4.0, max_depth=64, on_info=None, seen=None):
        """Iterative deepening with aspiration windows. Returns (best_move,
        info_dict) or (None, info) if there are no legal moves. Calls
        on_info(depth, score, best_move, nodes, elapsed) after each
        completed depth, if provided. `seen` holds the hashes of positions already
        reached in the game, so that repeating one is scored as the draw it leads to."""
        if seen is not None:
            self.seen = frozenset(seen)
        self._begin(board, time_limit_s, 1)
        self.nodes = 0
        # Search a copy. When the clock runs out, TimeUp is raised in the middle of
        # the tree with moves still made on the board; searching the caller's own
        # board would leave it corrupted.
        board = board.copy()

        legal = generate_legal_moves(board)
        if not legal:
            return None, {'reason': 'checkmate' if in_check(board) else 'stalemate'}
        if len(legal) == 1:
            return legal[0], {'depth': 1, 'score': 0, 'nodes': 1, 'forced': True}

        best_move = legal[0]
        best_score = 0
        depth = 1
        self.scores_by_depth = {}
        aspiration_window = 25
        try:
            while depth <= max_depth:
                # Aspiration window: search a narrow band around the score
                # the previous, shallower depth found, instead of the full
                # (-inf, +inf) range. Most of the time the "real" score at
                # the next depth is close to the last one, so a narrow
                # window lets alpha-beta prune far more aggressively; when
                # it's wrong (the search "fails low" or "fails high" --
                # the true score lies outside the guessed band), widen
                # that one side to infinity and just search again.
                if depth <= 2:
                    alpha, beta = float('-inf'), float('inf')
                else:
                    alpha = best_score - aspiration_window
                    beta = best_score + aspiration_window

                self.ply_limit = max(8, 2 * depth + 4)
                while True:
                    self.path = []
                    score, move = self.negamax(board, depth, alpha, beta)
                    if score <= alpha and alpha != float('-inf'):
                        alpha = float('-inf')
                        continue
                    if score >= beta and beta != float('inf'):
                        beta = float('inf')
                        continue
                    break

                if move is not None:
                    best_move, best_score = move, score
                    self.scores_by_depth[depth] = score
                elapsed = time.time() - self.start_time
                if on_info:
                    on_info(depth, score, best_move, self.nodes, elapsed)
                if abs(score) >= MATE_THRESHOLD:
                    break
                if elapsed > self.time_limit * 0.6:
                    break
                depth += 1
        except TimeUp:
            pass

        return best_move, {
            'depth': depth,
            'score': best_score,
            'nodes': self.nodes,
            'elapsed': time.time() - self.start_time,
        }

    def score_move(self, board, move, depth, time_limit_s=1.0):
        """Score one chosen move, for the side playing it, as deeply as a full search of
        `depth` would. Comparing it with the best move's score *at the same depth* is what
        makes "how much did that move lose?" fair: scores from different depths drift.

        Returns (score, depth_reached). If time runs out it returns the deepest finished
        pass, and scores_by_depth[depth_reached] is the best move's score to compare with."""
        self._begin(board, time_limit_s, depth)
        after = board.copy()
        after.make_move(move)
        score, reached = None, 0
        try:
            for d in range(1, max(1, depth) + 1):
                child, _ = self.negamax(after, d - 1, float('-inf'), float('inf'), ply=1)
                score, reached = -child, d
        except TimeUp:
            pass
        if score is None:
            static = evaluate(after)
            score, reached = (static if board.side_to_move == WHITE else -static), 1
        return score, reached

    def candidates(self, board, best_score, margin, depth, time_limit_s=1.0):
        """Every legal move that scores within `margin` centipawns of the best one.
        The window's lower edge is the margin, so hopeless moves are refuted cheaply."""
        self._begin(board, time_limit_s, depth)
        floor = best_score - margin
        work = board.copy()
        found = []
        try:
            for move in self._ordered_moves(work, depth, None):
                work.make_move(move)
                child, _ = self.negamax(work, max(0, depth - 1), float('-inf'), -floor + 1, ply=1)
                work.unmake_move()
                if -child >= floor:
                    found.append((move, min(-child, best_score)))
        except TimeUp:
            pass
        found.sort(key=lambda x: -x[1])
        return found
