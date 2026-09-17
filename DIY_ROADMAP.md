# Building This Yourself: A No-AI-Except-Where-Necessary Roadmap

This is the process you'd follow to build this exact project (engine +
GUI) on your own, in an order that actually teaches you something at each
step, rather than staring at a finished 2,000-line codebase wondering where
to start. It assumes you can already write basic Python (functions,
classes, lists, loops) but have never built a chess engine.

**How to use AI here, honestly:** the point of doing this yourself is that
you build the mental model — what a "pin" is, why alpha-beta works, why a
transposition table needs the position hashed a certain way. An AI writing
those functions for you skips exactly the part that's worth doing. Use AI
the way you'd use a knowledgeable classmate sitting next to you:

- **Fair use**: explaining a Python error message you don't understand;
  clarifying an ambiguous chess rule (e.g. "can you castle out of check?
  through check?"); explaining a concept from the Chess Programming Wiki in
  different words if the wiki's phrasing isn't clicking; reviewing code
  *you already wrote* for bugs, the way a code reviewer would, without it
  rewriting your logic; generating perft reference numbers to test against
  (these are public facts, not your engine's logic).
- **Not fair use** (defeats the purpose): asking it to write a function
  before you've tried; asking it to "fix" your code by rewriting the
  approach rather than pointing at the specific line that's wrong; copying
  a whole module from an AI and swapping in your own variable names.

A good rule of thumb: if you couldn't explain *why* a piece of code works
to someone else afterward, you let AI do the learning instead of you.

---

## Phase 0 — Before writing any engine code

Make sure you can answer these without looking anything up:

- All the ways each piece moves, including the exceptions (pawns move
  differently capturing vs. advancing; the two-square first move; en
  passant; castling's several preconditions; promotion).
- What "check", "checkmate", and "stalemate" mean, precisely (not just
  "the king is trapped" — trapped-but-not-attacked is stalemate, a *draw*,
  which trips people up).
- What a "pin" is and why a pinned piece still *looks* like it can move
  (this is exactly the bug the legality check in this project exists to
  catch).

If any of those are shaky, playing 20 games of real chess (or working
through a rules explainer) is a better use of an hour than writing code
that will silently encode a wrong rule.

## Phase 1 — Board and printing (a few hours)

**Goal:** represent the starting position and print it legibly.

Pick a representation — an 8x8 list of lists of single characters
(`'P'`, `'.'`, etc.) is the simplest, and what this project uses. Write the
starting position by hand (don't parse FEN yet) and a `print_board()`
function.

**Self-check:** does your printed board look like a chessboard, right way
up, with the right piece on the right square? (It's astonishingly easy to
get rank/file or row/column backwards here and not notice for hours.)

## Phase 2 — Pseudo-legal move generation, one piece at a time (days, not hours)

**Goal:** for each piece type, generate every square it could move to,
*ignoring check entirely for now*. Do this incrementally and test each
piece before moving to the next:

1. Knight (simplest — fixed set of 8 offsets, no sliding).
2. King (same idea, one square instead of a knight-jump).
3. Rook (sliding — walk each of 4 directions until you hit a piece or the
   edge; stop *after* capturing an enemy piece, stop *before* a friendly
   one).
4. Bishop (same sliding logic, diagonal directions).
5. Queen (literally rook directions + bishop directions — if you wrote
   the first two well, this is a one-liner).
6. Pawns last — they're the most irregular piece (forward-only, two
   different capture squares, the two-square opener, promotion, en
   passant) and benefit from having the sliding-piece logic already solid
   in your head.

**Self-check at every piece:** set up a board with just that piece (plus
kings, chess needs both), print all its generated moves, and count them by
hand for a few positions. A knight on a1 should have exactly 2 moves. A
rook on a completely empty board's d4 should have exactly 14. If your
count is off, it's almost always an off-by-one in a direction loop or a
missing edge-of-board check — find it by testing the piece in isolation
*before* you have five other pieces' bugs tangled in with it.

## Phase 3 — Applying moves

**Goal:** given a move, produce the resulting position. Start with the
simple version — build a *new* board (deep copy) rather than mutating in
place. Mutating in place with proper undo (what this project's
`Board.make_move`/`unmake_move` do) is a real performance win, but it's
also a real source of subtle bugs (forgetting to restore one piece of
state on undo) — get the logic right the easy way first, optimize once
it works.

Handle special-move side effects here: castling also moves the rook;
en passant also removes a pawn that isn't on the destination square;
promotion replaces the piece type; and moving a king or rook must update
castling rights even on a normal, non-castling move.

**Self-check:** apply a few moves by hand, print the board after each, and
verify visually. Then specifically construct and test one position for
each special rule (a castling position, an en-passant position, a
promotion position) — don't rely on "normal" games to happen to exercise
these, they often won't for a long time.

## Phase 4 — Check detection and legal move filtering

**Goal:** given a board, determine whether a given side's king is
currently attacked (this needs, for every enemy piece type, "can it reach
the king's square" — which you basically already wrote for move
generation, generalized to "attacks this square" rather than "generates
moves"). Then: a move is **legal** only if playing it does *not* leave your
own king in check.

The simplest correct implementation: for each pseudo-legal move, actually
play it, check whether your king is attacked, then undo it. Slow compared
to computing pins directly, but far less error-prone — get this right
before ever attempting the faster version.

**Self-check:** build a position where a piece is pinned (a king, a piece
directly in front of it, and an enemy slider behind that piece on the same
line) and confirm that piece has zero legal non-capturing-the-pinner moves,
even though it has pseudo-legal ones.

## Phase 5 — Perft: the checkpoint that catches everything else

**Goal:** implement perft — count leaf nodes reachable after N plies from
the starting position, recursively, using only your legal move generator.

This is the single highest-value testing technique in this whole project,
and it's the one place where letting an AI (or a search engine) just *give
you the expected numbers* is completely fair — they're public facts, not
your logic:

| depth | nodes |
|---|---|
| 1 | 20 |
| 2 | 400 |
| 3 | 8,902 |
| 4 | 197,281 |

Run your perft at each depth and compare. **Do not move on to search until
these match exactly.** If depth 1 or 2 is wrong, you have a basic move
generation bug. If depth 3 or 4 is wrong but 1-2 are right, it's almost
always castling, en passant, or a legality/pin edge case — those don't show
up until pieces have had a chance to move around.

## Phase 6 — Evaluation (start dumb, on purpose)

**Goal:** a function that looks at a board and returns "how good is this
for White" as a number. Start with *material only* — sum up piece values,
nothing else. Get everything downstream (search) working end-to-end
against this dumb evaluation before adding sophistication; a broken search
with a fancy evaluation is much harder to debug than a working search with
a dumb one.

Once search works, add piece-square tables (a fixed bonus/penalty grid per
piece type — knights bad on the rim, pawns want to advance), then pawn
structure and king safety and mobility, testing after each addition that
the engine still plays sane moves (it should now prefer center control and
king safety over a purely material-blind engine).

## Phase 7 — Minimax, then negamax, then alpha-beta

**Build these as three separate, working versions, in order** — don't
jump straight to alpha-beta:

1. **Plain minimax**: recursively try every move, alternating
   maximize/minimize by whose turn it is, to a fixed shallow depth (2-3
   plies — it'll be slow). Confirm it picks obviously-correct moves (like
   not hanging a queen for nothing) before trusting it further.
2. **Negamax**: rewrite the same logic so every level "maximizes" and just
   negates the recursive call's result. This is a refactor, not a change
   in behavior — if it picks different moves than your minimax version did,
   you introduced a bug, not an improvement.
3. **Alpha-beta**: add the `alpha`/`beta` cutoff. This should search the
   same *effective* game tree (same final answer) as your negamax version,
   just faster — verify this by running both on the same small position at
   the same depth and confirming they pick the same move.

## Phase 8 — Iterative deepening, quiescence, move ordering, transposition table

These four are naturally built in this order because each depends on the
last actually working:

1. **Iterative deepening**: search depth 1, then 2, then 3... within a time
   budget, keeping the last fully-completed depth's answer. Straightforward
   once alpha-beta works.
2. **Quiescence search**: once you can search to a fixed depth, notice the
   engine happily trades a queen for a pawn if the recapture is one ply
   past its horizon. Fix it by extending the search at leaf nodes with
   captures only, until the position is quiet.
3. **Move ordering** (MVV-LVA, killer moves, history heuristic): now that
   the search is deep enough to be slow, ordering moves so cutoffs happen
   early gives an immediate, measurable speedup — measure it (nodes
   searched for the same position, before and after) so you actually see
   the effect rather than taking it on faith.
4. **Transposition table**: implement Zobrist hashing (a random 64-bit
   number per piece-per-square, XORed together, updated incrementally on
   each move) and cache search results by that hash. Verify the *same*
   position reached by two different move orders gets the *same* hash
   before trusting the cache.

At every step here, re-run your Phase 5 perft tests — none of this should
ever change what moves are *legal*, only how fast/well the engine picks
among them.

## Phase 9 — A text interface, then a GUI

Get the engine playable from a terminal first (read a move as text, print
the board, ask the engine for a move, repeat) — it's a much smaller surface
to debug than a GUI, and it forces you to write the "is the game over"
logic (checkmate/stalemate/draws) that the GUI will also need.

Only after that works, build the GUI (pygame or otherwise): draw the board
and pieces, handle mouse clicks mapped to squares, hook up move validation
to the same legal-move-generation code you already trust. Polish (drag and
drop, highlights, a promotion picker, sound, a move list, a clock) is
genuinely just UI work at that point — it doesn't touch the chess logic at
all if the earlier phases are solid, which is exactly the payoff of doing
things in this order.

## Milestone checklist

- [ ] Board prints correctly in starting position
- [ ] Each piece type's pseudo-legal moves generate correctly in isolation
- [ ] Castling, en passant, and promotion each apply correctly in a
      hand-built test position
- [ ] Legal move filtering rejects a hand-built pinned-piece move
- [ ] Perft matches known values at depth 1-4
- [ ] Minimax picks sane moves at shallow depth with material-only eval
- [ ] Negamax matches minimax's choices
- [ ] Alpha-beta matches negamax's choices, faster
- [ ] Iterative deepening returns a legal move even when interrupted
- [ ] Engine no longer blunders an "obvious" recapture one ply past a fixed
      search horizon (quiescence working)
- [ ] Node count drops noticeably with move ordering on, same position,
      same depth
- [ ] Same position via two move orders produces the same Zobrist hash
- [ ] Full game playable start-to-finish from the terminal
- [ ] Full game playable start-to-finish from the GUI

## Reference material worth reading (after you've tried, not before)

- [Chess Programming Wiki](https://www.chessprogramming.org/) — the
  reference for literally every term in this document.
- [Sunfish](https://github.com/thomasahle/sunfish) — a real, working chess
  engine in under 200 lines of Python. Excellent to read *after* you've
  built your own version of a piece, to compare approaches — not to copy
  from before you've tried.
- `LEARNING.md` in this repo — explains *why* each algorithm in the
  finished version here works, once you've built your own version and want
  to compare notes.
