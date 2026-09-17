# Learning Notes: How This Chess Engine Works

This document exists so this project can actually teach something — to you
revisiting it in six months, or to anyone else reading the code. It walks
through every Python concept and every chess-programming algorithm used
here, explains *why* it's the right tool, and points at exactly where it
lives in the code. Read it alongside the source; it's written to be a
companion, not a replacement.

## Table of contents

1. [Board representation](#1-board-representation)
2. [Move generation: pseudo-legal vs. legal](#2-move-generation-pseudo-legal-vs-legal)
3. [Make / unmake vs. copying](#3-make--unmake-vs-copying)
4. [Zobrist hashing](#4-zobrist-hashing)
5. [Minimax, negamax, and alpha-beta pruning](#5-minimax-negamax-and-alpha-beta-pruning)
6. [Principal Variation Search](#6-principal-variation-search-pvs)
7. [Quiescence search and the horizon effect](#7-quiescence-search-and-the-horizon-effect)
8. [Move ordering: MVV-LVA, killers, history](#8-move-ordering-mvv-lva-killers-history)
9. [Null-move pruning](#9-null-move-pruning)
10. [Late move reductions (LMR)](#10-late-move-reductions-lmr)
11. [Transposition tables](#11-transposition-tables)
12. [Iterative deepening, time management & aspiration windows](#12-iterative-deepening-time-management--aspiration-windows)
13. [Evaluation function](#13-evaluation-function)
14. [Perft: how you actually verify a move generator](#14-perft-how-you-actually-verify-a-move-generator)
15. [The UCI-lite protocol & GUI/engine separation](#15-the-uci-lite-protocol--guiengine-separation)
16. [Python concepts used throughout](#16-python-concepts-used-throughout)
17. [Where the speed ceiling is](#17-where-the-speed-ceiling-is)
18. [Further reading](#18-further-reading)

---

## 1. Board representation

`engine/board.py` stores the position as an 8x8 list of lists of single
characters (`'P'`, `'n'`, `'.'` for empty, uppercase = white). This is the
simplest possible representation, and it's deliberately what this project
uses even though faster engines don't:

- **8x8 array** (this project): each square is a list index. Easy to read,
  easy to debug (`print(board.grid)` looks like a chessboard), easy to
  reason about. Cost: checking "is this piece attacked" or "generate all
  rook moves" means looping over squares/directions in Python, which is
  slow compared to bit tricks.
- **Bitboards** (what fast engines use): represent each piece type/color as
  a single integer, one bit per square. "All white pawns" is one integer.
  Move generation becomes bitwise AND/OR/shift operations instead of a
  loop over 64 squares. Python's integers are arbitrary-precision, so
  nothing stops a pure-Python engine from using this representation too —
  it's a genuine option for pushing this project's own speed further, not
  something that requires a different language. See [section 17](#17-where-the-speed-ceiling-is)
  for what that would actually involve.

Alongside the grid, `Board` tracks `side_to_move`, `castling_rights` (a
dict of the four booleans K/Q/k/q), `en_passant` (the capturable square, or
`None`), and move counters — this is the same information a FEN string
encodes (`Board.to_fen()` / `Board.from_fen()` convert between them).
[FEN](https://www.chessprogramming.org/Forsyth-Edwards_Notation) is the
standard way to serialize a chess position as text, which is why `to_fen()`
exists even though nothing in the UI needs it directly — it's a
lingua franca for testing, debugging, and talking to any other chess tool.

## 2. Move generation: pseudo-legal vs. legal

This is the single most important correctness concept in the whole
project, and it's the bug the original version of this project had: it
only generated **pseudo-legal** moves (moves that follow each piece's
movement pattern) and never checked whether playing them left your own
king in check. That means the old engine would happily let you "castle"
past an attacked square, or move a pinned piece off the pin line, or
capture with your king walking into check — all illegal in real chess.

`engine/movegen.py` fixes this with the standard two-phase approach:

1. `_pseudo_legal_moves()` generates every move that respects how each
   piece type moves, ignoring check entirely — a bishop move is generated
   if the diagonal is clear and lands on an empty or enemy square, full
   stop.
2. `generate_legal_moves()` takes each pseudo-legal move, actually plays
   it (`board.make_move(m)`), checks whether the mover's own king is now
   attacked (`in_check()`), and discards the move if so, before undoing it
   (`board.unmake_move()`).

```python
def generate_legal_moves(board):
    side = board.side_to_move
    legal = []
    for m in _pseudo_legal_moves(board):
        board.make_move(m)
        if not in_check(board, side):
            legal.append(m)
        board.unmake_move()
    return legal
```

This "try it and see" approach is simple and *correct*, which is why it's
worth using even though it's not the fastest possible method (faster
engines precompute pin lines and check-blocking squares instead of
replaying every move). Correctness first; `test_perft.py` and
`test_movegen.py` exist specifically to prove this logic is right — see
[section 14](#14-perft-how-you-actually-verify-a-move-generator).

**Special rules**, each with their own subtlety:

- **Castling** (`_castling_moves`): requires the king and rook haven't
  moved (`castling_rights`), the squares between them are empty, *and* the
  king isn't currently in check, doesn't pass through an attacked square,
  and doesn't land on one. Three separate checks, all commonly gotten
  wrong (the original project checked none of them).
- **En passant**: when a pawn moves two squares, `board.en_passant` records
  the square behind it for exactly one move. A pawn capturing there removes
  the *passed* pawn, not the piece on the destination square (there isn't
  one) — see the `is_ep_capture` branch in `Board.make_move`.
- **Promotion**: a pawn reaching the last rank must become a queen, rook,
  bishop, or knight — never stay a pawn. `Move.promotion` carries which.

## 3. Make / unmake vs. copying

The original project's `apply_move()` used `copy.deepcopy(board)` and
returned a brand-new board for every single move. That's simple to reason
about, but allocates a full new board object at every node the search
visits — with search visiting tens of thousands of nodes, that's tens of
thousands of allocations doing needless garbage-collector work.

`Board.make_move()` / `Board.unmake_move()` instead mutate the *same*
board in place and push an "undo record" (what was captured, what the
castling rights used to be, etc.) onto a stack:

```python
board.make_move(move)
... search deeper from this new position ...
board.unmake_move()   # exactly reverses make_move, back to the old position
```

This is how essentially every real chess engine works. It's more code (you
have to remember how to undo *every* side effect of a move — castling rook
movement, en passant captures, castling-rights changes) but it avoids
copying the board thousands of times during search — a major speedup, and
one of the more valuable "real engine" techniques carried over from
`main.py`'s original recursive-deepcopy style.

## 4. Zobrist hashing

To cache search results (see [transposition tables](#11-transposition-tables)),
you need a way to turn "this exact position" into a number you can use as a
dictionary key. Comparing full boards for equality on every lookup would be
slow; [Zobrist hashing](https://www.chessprogramming.org/Zobrist_Hashing)
solves this elegantly:

1. Generate one random 64-bit number for every (piece type, square)
   combination, plus one for "side to move is black", one per castling
   right, and one per en-passant file. This happens once, at import time,
   in `engine/board.py` (`ZOBRIST_PIECE`, `ZOBRIST_SIDE`, etc.) — seeded
   deterministically so the same run always gets the same table.
2. A position's hash is the XOR of the random numbers for everything
   currently true about it (every piece on its square, side to move, active
   castling rights, en passant file if any).
3. **The key trick**: XOR is its own inverse (`x ^ y ^ y == x`), so when a
   move changes the board, you don't recompute the hash from scratch — you
   XOR out what changed and XOR in what's new. `Board.make_move()` does
   exactly this incrementally, which is why the hash update is cheap even
   though it's happening on every single move in a deep search.

Different positions can (astronomically rarely) collide to the same hash,
but in practice this is the standard, battle-tested approach every real
engine uses for transposition tables.

## 5. Minimax, negamax, and alpha-beta pruning

**Minimax** is the foundational idea behind adversarial game search: at
your turn, pick the move that maximizes your score; at the opponent's turn,
assume they pick the move that *minimizes* your score (because it
maximizes theirs). Recursing this down to some depth and propagating scores
back up gives you the best move assuming both sides play optimally within
that depth.

**Negamax** is a cleaner way to *implement* the same idea, using the fact
that chess is a zero-sum game: instead of writing separate "maximize" and
"minimize" code paths, every node maximizes from its own side's
perspective, and just negates the score it gets back from the recursive
call:

```python
def negamax(board, depth, alpha, beta):
    if depth == 0:
        return evaluate_from_side_to_move_perspective(board)
    best = -infinity
    for move in legal_moves:
        make(move)
        score = -negamax(board, depth - 1, -beta, -alpha)  # note the negation
        unmake(move)
        best = max(best, score)
    return best
```

This is exactly the shape of `Search.negamax()` in `engine/search.py`. It's
why `evaluate()` in `engine/evaluate.py` always returns a score from
**White's** point of view, and `negamax` flips its sign for Black at the
leaf (`quiescence()`'s `if board.side_to_move != WHITE: stand_pat = -stand_pat`)
— negamax needs "positive = good for whoever's turn it is" at every level,
so a single absolute evaluation gets negated as needed rather than having
two different evaluation functions.

**Alpha-beta pruning** is what makes this fast enough to be useful: `alpha`
is the best score the maximizing side can already guarantee from moves
already searched; `beta` is the best the opponent can already guarantee.
The moment you find a move so good that `alpha >= beta`, you know the
opponent would never let the game reach this node in the first place (they
have a better option elsewhere), so you can stop looking at this node's
remaining moves entirely — a "beta cutoff". This alone typically lets a
search look twice as deep in the same time, without changing the answer
it would have found by brute force.

## 6. Principal Variation Search (PVS)

PVS is a refinement on top of alpha-beta, based on a simple bet: if your
move ordering is good (see [section 8](#8-move-ordering-mvv-lva-killers-history)),
the *first* move you try at each node is usually the best one. So:

1. Search the first move with a full `(alpha, beta)` window, as normal.
2. Search every subsequent move with a deliberately tiny "null window"
   (`-alpha-1, -alpha`) — just enough to prove "is this move better or
   worse than what I've already got", without spending effort finding out
   *how much* better. This null-window search is much faster.
3. If that quick search says "actually, this might be better than
   alpha" (i.e. it falls inside the real window), re-search it properly
   with the full window — the cheap check was wrong, so pay for an
   accurate answer this one time.

```python
if first:
    score = -negamax(board, depth - 1, -beta, -alpha)
else:
    score = -negamax(board, depth - 1, -alpha - 1, -alpha)  # null window
    if alpha < score < beta:
        score = -negamax(board, depth - 1, -beta, -score)  # re-search
```

When move ordering is good, most moves fail the cheap check quickly (they
really are worse) and you never pay for the expensive re-search — a
meaningful speedup for very little extra code, which is why real engines
almost universally use it.

## 7. Quiescence search and the horizon effect

If you just stop the search at a fixed depth and call `evaluate()`, you hit
the **horizon effect**: imagine the search stops right after your queen
captures a pawn, and evaluate() happily reports "I'm up a pawn!" — without
"seeing" that the opponent's very next move recaptures your queen. The
static evaluation has no idea a disaster is one ply beyond its horizon.

**Quiescence search** (`Search.quiescence()`) fixes this by not stopping
abruptly: once the main search reaches depth 0, it keeps searching, but
*only* capture moves (plus a depth cap, `MAX_QUIESCENCE_DEPTH`, as a safety
net against infinite capture chains), until the position is "quiet" — no
more profitable captures available. This is combined with a **stand-pat**
score: at each quiescence node, you first check whether just *stopping*
here (the static evaluation) already exceeds `beta` — meaning you don't
even need to consider capturing further, because you already have a
position too good for the opponent to allow.

## 8. Move ordering: MVV-LVA, killers, history

Alpha-beta's pruning power depends entirely on searching good moves first,
so a cutoff is found early — searching a random move order gets far less
pruning than searching best-guess-first. `Search._score_move()` combines
three well-established heuristics, and moves are sorted by this score
before the loop even starts:

- **MVV-LVA** ("Most Valuable Victim, Least Valuable Attacker"): among
  captures, try capturing a queen with a pawn before capturing a pawn with
  a queen — the former is almost always better, and it's a cheap heuristic
  to compute (just piece values) without doing any actual search.
- **Killer moves**: when a *non-capture* move causes a beta cutoff at some
  depth, it's remembered (`self.killer_moves[depth]`) and tried early the
  next time the search reaches that same depth in a *different* branch —
  the intuition being that a move which was strong enough to prune one
  branch is often strong in sibling branches too (a common tactical
  resource, e.g. a fork available from multiple positions).
- **History heuristic**: a running tally, across the *whole* search, of how
  often each `(piece, destination)` pair has caused a cutoff, weighted by
  `depth * depth` so cutoffs found deeper (more search effort validated
  them) count for more. This captures patterns killer moves miss because
  they're specific to one depth.
- **TT move**: if the transposition table already knows the best move from
  a previous, shallower search of this exact position, try that one first
  of all — it's usually still good, and often is genuinely the best move.

## 9. Null-move pruning

Alpha-beta and quiescence search cut down *which* moves get searched, but
null-move pruning cuts down entire *positions* before searching any move at
all. The idea (`has_non_pawn_material()` and the null-move block in
`Search.negamax()`): "what if the side to move just passed?" A pass is never
a real chess move (chess has no "pass"), but nothing stops the search from
trying it anyway — `Board.make_null_move()` flips `side_to_move` and clears
`en_passant` without moving a piece, and `unmake_null_move()` undoes exactly
that.

If, after handing the opponent a free tempo, a shallow search of the
resulting position *still* fails high (`>= beta`) — meaning even giving the
opponent an extra move doesn't stop this position from being great — then a
real move from here would fail high too, almost certainly. So the search
prunes the whole node immediately, without ever generating or trying a real
move, and returns `beta`.

This is unsound in general (that's the "null move" name — it isn't a legal
move, so reasoning from it isn't guaranteed correct) and can be flat-out
wrong in **zugzwang** positions: bare king-and-pawn endgames where *every*
move actually worsens your position, so "passing would be fine" doesn't
imply "any move is fine." `has_non_pawn_material()` guards exactly this case
by skipping null-move pruning whenever the side to move has nothing but king
and pawns. The other guards in the code (never while in check, never twice
in a row via `allow_null=False`, never near mate scores) rule out the other
ways a null move could give a nonsense answer. Despite the unsoundness, it's
one of the largest practical speedups available to an alpha-beta search,
which is why every serious engine (including real Stockfish) uses some form
of it.

## 10. Late move reductions (LMR)

Move ordering (section 8) means the first move tried at any node is usually
the best one, and later moves in the list are progressively less likely to
matter. Late move reductions act on that assumption directly: once several
moves have already been tried at a given node, later *quiet* (non-capture,
non-promotion) moves are searched at a **reduced depth** first — one or two
plies shallower than the rest of the search — instead of full depth.

Searching shallower is cheaper, and most of the time the reduced search
confirms the move isn't good enough to beat `alpha`, so the search moves on
having spent far less effort on a move that was never going to be chosen
anyway. The safety net is what makes this sound to use: if that cheap,
reduced search comes back *above* `alpha` — meaning "hm, this quiet move
might actually be good" — `Search.negamax()` re-searches it at full depth
before trusting the result. So a genuinely strong late move is never
mis-scored; it just occasionally costs two searches instead of one, which
is still far cheaper than every late move getting a full-depth search.

The reduction is skipped entirely for captures, promotions, and any move
made while either side is in check (`is_quiet`, `side_in_check`, and a
post-move `in_check()` check in the code) — exactly the tactical situations
where a shallow look is most likely to miss something real.

## 11. Transposition tables

Different move orders can reach the *same* position — 1.e4 e5 2.Nf3 and
1.Nf3 e5 2.e4 (transposed) leave an identical board. Without caching,
you'd re-search that position's entire subtree from scratch every time you
reach it. A **transposition table** (`self.tt`, keyed by the Zobrist hash
from section 4) remembers, for each position already searched: how deep it
was searched, what score resulted, and whether that score was exact or
just a bound.

That last point matters: because of alpha-beta, a stored score might not be
the position's *true* value — if the search failed low (score `<= alpha`
at the time) the true value could be even lower (an **upper bound**); if it
failed high (`score >= beta`, a cutoff), the true value could be even
higher (a **lower bound**). `TT_EXACT`/`TT_LOWER`/`TT_UPPER` in
`search.py` track which case applies, and a lookup only returns early when
that's still valid for the current `alpha`/`beta` window — otherwise it's
used only to seed move ordering (the TT move) and the search proceeds
properly.

## 12. Iterative deepening, time management & aspiration windows

Rather than picking one search depth and hoping it finishes in time,
`Search.find_best_move()` searches depth 1, then depth 2, then depth 3, and
so on, stopping when the time budget runs out (`TimeUp`, raised from
`_time_check()` which is checked periodically rather than after every
single node, to keep the overhead of checking the clock low).

This sounds wasteful — isn't depth 4 including all the work of depth 1-3
all over again? — but it isn't, for two reasons that matter more than the
seemingly-redundant work costs: (1) each depth is exponentially more
expensive than the last, so the "wasted" shallow searches are a tiny
fraction of total time; and (2) the *results* of the shallow searches
(especially the transposition table and the best move found) dramatically
improve move ordering for the next, deeper search — iterative deepening
usually finds a given depth *faster* than searching straight to that depth
would, because of this ordering benefit. It also means the engine always
has a legal, reasonably-good move ready to play the instant its time runs
out, at whatever depth it managed to complete.

Iterative deepening also enables **aspiration windows**, the last piece of
`find_best_move()`'s loop. A plain alpha-beta call at the start of a new
depth searches the full `(-infinity, +infinity)` range, but the score at
depth *N* is almost always close to whatever depth *N-1* just found — so
after depth 2, each search instead opens with a narrow window (`best_score
+/- 25` centipawns). A narrow window lets alpha-beta prune far more
aggressively than a wide one, because far fewer moves need to be proven
worse than the (tight) bounds.

The risk is that the guess is wrong: the true score might lie outside that
narrow band. The search can tell when this happens — it **fails low**
(returns a score `<= alpha`, meaning the position is worse than the window
assumed) or **fails high** (`>= beta`, better than assumed) — and
`find_best_move()`'s inner `while True` loop handles it by widening
whichever side failed out to infinity and searching again at the same
depth. Most depths need only the one narrow search; the occasional re-search
after a fail-low/fail-high still costs far less overall than always
searching the full window.

## 13. Evaluation function

Search tells you *how deep* to look; evaluation tells you *what "good"
means* once you stop looking. `engine/evaluate.py`'s `evaluate()` combines
several classic heuristics, added together into one centipawn score
(100 = one pawn's worth of advantage), always from White's perspective:

- **Material**: the standard rough piece values (pawn 100, knight 320,
  bishop 330, rook 500, queen 900) — bishops nudged slightly above knights,
  reflecting the (contested but widely used) chess wisdom that the bishop
  pair is usually a small edge.
- **Piece-square tables**: a fixed 8x8 table of bonuses/penalties per piece
  type, encoding "knights are worse on the rim, pawns want to advance,
  castled kings want to hide behind pawns" as plain numbers rather than
  code. Note the **king** gets two different tables — `KING_TABLE_MID`
  (stay safe behind pawns) and `KING_TABLE_END` (get active, kings are
  strong attacking pieces once queens are off) — `is_endgame()` picks which
  applies. This "tapered" idea (blending evaluation based on how much
  material is left) is a small but real step toward how much stronger
  engines evaluate positions.
- **Pawn structure**: doubled pawns (two pawns on the same file — they
  block each other) and isolated pawns (no friendly pawn on an adjacent
  file to defend them) are structural weaknesses, penalized in
  `pawn_structure_penalty()`.
- **King safety**: a cheap proxy — how many friendly pawns sit in the three
  squares in front of the king — rewarding an intact "pawn shield".
- **Mobility**: `_pseudo_mobility()` counts how many squares each side's
  pieces can reach (pseudo-legally, for speed — full legal mobility would
  need a much more expensive check-filtered generation at every leaf node).
  More available squares generally correlates with a more active,
  flexible position.

Every one of these is a *heuristic*: a reasonable, human-understandable
rule of thumb, not a proof of anything. Modern top engines (Stockfish's
NNUE, or Leela Chess Zero) replace this whole function with a neural
network trained on millions of positions, which captures far subtler
patterns than any hand-written formula — but a hand-written evaluation
like this one is exactly how chess engines worked for decades, and it's
far more transparent about *why* it thinks a position is good.

## 14. Perft: how you actually verify a move generator

["Perft"](https://www.chessprogramming.org/Perft) (**per**formance **t**est)
counts the number of leaf nodes reachable from a position after playing out
every legal move to a fixed depth — no pruning, no evaluation, just "how
many distinct games of exactly N half-moves exist from here". From the
standard starting position, these counts are known and published:

| depth | nodes |
|---|---|
| 1 | 20 |
| 2 | 400 |
| 3 | 8,902 |
| 4 | 197,281 |
| 5 | 4,865,609 |

`tests/test_perft.py` runs exactly this and asserts the counts match. This
matters because move generation bugs are notoriously easy to introduce and
easy to miss by eyeballing a few games — an en passant edge case, or a
castling-through-check bug, might only ever come up once in thousands of
positions. Perft counts diverge from the known values *immediately* once
you hit a position exercising the buggy rule, which is exactly why every
serious chess engine project runs it before trusting the move generator
for anything else. (This project's move generator passes perft to depth 4
in the test suite; depth 5 is provided as a manual check since pure-Python
recursion makes ~4.9M nodes slow to run on every test invocation.)

## 15. The UCI-lite protocol & GUI/engine separation

Real chess GUIs (Arena, Cutechess, lichess's local engine analysis) don't
link against an engine's source code — they launch it as a subprocess and
talk to it over stdin/stdout using the
[UCI protocol](https://www.chessprogramming.org/UCI): the GUI sends
`position ... ` and `go movetime ...`, the engine eventually prints
`bestmove ...`. Neither side needs to know or trust anything about how the
other is implemented internally.

`engine/protocol.py` implements a small subset of this (`uci`, `isready`,
`ucinewgame`, `position`, `go`, `stop`, `quit`), and `ui/engine_client.py`
is the GUI-side half, launching the engine as a `subprocess.Popen` and
reading its stdout on a background thread (`threading.Thread`) so the UI's
main loop never blocks waiting on the engine.

This isn't just protocol-following for its own sake — it's what keeps the
GUI's code honest about not reaching into the engine's internals, the same
way it wouldn't be able to for Stockfish or any other real engine (see
[README.md](README.md#architecture-why-a-protocol-not-a-library-call)).
It also means `engine_main.py` is independently useful on its own, from a
plain terminal, with no GUI involved at all.

## 16. Python concepts used throughout

A tour of the language features this project leans on, for anyone using it
to learn Python specifically:

- **Classes & `__slots__`**: `Move` (`engine/board.py`) uses
  `__slots__ = ("from_sq", "to_sq", "promotion")` instead of letting
  instances have an arbitrary `__dict__` — this is a memory/speed
  optimization that matters because millions of `Move` objects get created
  during a deep search.
- **Dunder methods**: `Move.__eq__` and `__hash__` are defined together
  (Python requires this pairing — an object used as a dict key or in a set
  needs both, and they must agree) so moves compare and hash by *value*
  (same from/to/promotion) rather than by object identity.
- **`classmethod`**: `Board.from_fen()` is a classmethod (`@classmethod`,
  first argument `cls`) because it's an alternative *constructor* — a
  different way to build a `Board` than `Board()`'s default starting
  position, which is the idiomatic pattern for "give me an instance, but
  built differently."
- **Custom exceptions for control flow**: `TimeUp` (`search.py`) isn't an
  error in the usual sense — it's a clean way to unwind an arbitrarily deep
  recursive call stack the instant the time budget expires, without every
  single recursive call needing to check and propagate a "should I stop?"
  return value.
- **Threading**: `ui/engine_client.py` reads the engine's stdout on a
  background `threading.Thread` (daemon, so it doesn't block program exit)
  and hands lines back through a thread-safe `queue.Queue`, which the main
  pygame loop drains with `poll_events()` every frame — a standard pattern
  for "do I/O off the main thread without blocking the UI".
  `engine/protocol.py` similarly runs the actual search on a thread so a
  `stop` command arriving on stdin can interrupt it.
- **`subprocess`**: launching the engine as its own OS process
  (`subprocess.Popen`) rather than importing it is what makes the
  UCI-lite protocol real rather than just an internal API — the GUI
  genuinely cannot see the engine's internals, exactly like it wouldn't be
  able to for Stockfish or any other real engine it might launch instead.
- **Closures / callbacks**: `find_best_move(..., on_info=...)` accepts a
  function to call after each completed depth; `engine/protocol.py` passes
  a small closure that formats and prints a UCI `info` line, and
  `play_console.py` passes a different one that just prints progress to the
  terminal — the search code doesn't need to know or care which.
- **Recursion**: `negamax()` and `quiescence()` are both recursive — each
  calls itself one ply deeper, which is the natural way to express "search
  a game tree" (an inherently recursive/branching structure) in code.
- **`collections.Counter`**: `ui/app.py` uses one to count how many times
  each position (by Zobrist hash) has occurred, for threefold-repetition
  detection — a `Counter` is just a `dict` defaulting missing keys to 0,
  which is exactly what an occurrence tally needs.
- **Context via composition, not inheritance**: `Search` is a plain class
  holding its transposition table/killers/history as instance state; the
  UI holds a `Game` object holding a `Board`; nothing in this codebase
  reaches for inheritance to share behavior — composition (objects holding
  other objects) covers everything needed here, which is usually the
  simpler choice.

## 17. Where the speed ceiling is

This engine reaches roughly depth 5-6 in a few seconds — plenty to play a
sane, tactically-aware game, but well short of what a highly optimized
engine reaches in the same time. Here's specifically *why*, in case you
want to push further, entirely still in Python:

- **The 8x8 array is the biggest cost.** Every move generated, every
  attack check, every evaluation walks a 64-element Python list of lists
  with real interpreter overhead per square. A **bitboard** representation
  (see section 1) fixes this without switching languages — Python's `int`
  is arbitrary-precision, so a 64-bit "occupancy" or "all white pawns" mask
  is just a plain Python integer, and move generation for sliding pieces
  becomes bitwise AND/OR/shift/count-bits operations instead of nested
  loops. This is a genuinely substantial (if involved) rewrite of
  `movegen.py` and `evaluate.py`, not a small tweak.
- **Per-move object allocation adds up.** Every `Move` object, every
  dict lookup in `killer_moves`/`history`/the transposition table costs
  real time at the millions-of-nodes scale a deep search reaches. Flat
  lists indexed by depth or by `(piece, square)` instead of dicts, and
  reusing move-list buffers instead of allocating a new list every call,
  are smaller, more surgical wins.
- **A different interpreter, for free.** [PyPy](https://www.pypy.org/) is
  a drop-in alternative to CPython with a JIT compiler — for
  numeric/loop-heavy code like a search tree, it's common to see a
  multi-x speedup with *zero code changes*, purely by running the same
  `.py` files under a different interpreter. Worth trying before rewriting
  anything.
- **Selective C extensions**, if you want to go further still: profile
  first (`python -m cProfile`) to confirm where time actually goes (it's
  almost always `evaluate()` and the innermost move-generation loops, not
  the search logic itself), then rewrite just that hot function with
  [Cython](https://cython.org/) or as a small C extension, called from the
  rest of the codebase exactly like a normal Python function. This gets
  most of a full rewrite's speed while keeping the project's architecture
  and everything you already wrote.
- The UCI-lite protocol (section 13) means whichever of these you try, the
  GUI doesn't need to change at all — it only ever needs `engine_main.py`
  to keep answering `position`/`go` with a `bestmove`, regardless of what's
  happening inside.

## 18. Further reading

- [Chess Programming Wiki](https://www.chessprogramming.org/) — the
  canonical reference for every algorithm mentioned above, in far more
  depth.
- [Perft Results](https://www.chessprogramming.org/Perft_Results) — the
  known-correct node counts used in `test_perft.py`, for more starting
  positions than just the default one.
- [UCI Protocol](https://www.chessprogramming.org/UCI) — the full protocol
  this project's `engine/protocol.py` implements a subset of.
- [Zobrist Hashing](https://www.chessprogramming.org/Zobrist_Hashing) and
  [Transposition Table](https://www.chessprogramming.org/Transposition_Table) —
  the two wiki pages that pair with section 4 and 9 above.
