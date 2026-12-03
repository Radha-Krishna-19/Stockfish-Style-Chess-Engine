# How my chess engine works (private notes; explain it in your own words)

## The big picture
```
 GUI (pygame)  --text commands-->  engine/protocol.py  -->  Search  -->  movegen  -->  Board
                                                              |
                                                          evaluate()  (score a position)
```
The engine answers one question: "what is the best move here?" It tries moves, looks at the
opponent's replies, and so on, then scores the end positions. That is **search**; scoring is **evaluation**.

## 1. Move generation and perft (how I KNOW the rules are right)
Pseudo-legal moves = moves a piece can make ignoring check. Legal = after making it, my king is not
attacked. `generate_legal_moves` does that filtering.

**Perft** counts every possible move sequence of N plies from a position and compares with the
published number. From the start: depth 1 = 20, depth 2 = 400, depth 3 = 8,902, depth 4 = 197,281.
A single rules bug (castling through check, en passant that exposes the king) changes the count,
so passing perft on Kiwipete and the other 4 standard positions is very strong evidence.
Dry run, depth 1 start position: 16 pawn moves + 4 knight moves = 20.

## 2. Make / unmake and Zobrist hashing
Search plays millions of moves, so it makes a move, searches, then UNMAKES it (no copying the board).
Zobrist hash: give every (piece, square) a random 64-bit number; the position's hash is the XOR of the
numbers of what is on the board (plus side to move, castling rights, en passant file).
XOR is its own inverse, so making a move changes the hash by XOR-ing two or three numbers: cheap.
My test checks the incremental hash always equals a hash computed from scratch.

## 3. Negamax and alpha-beta
Chess is zero-sum: my score = minus the opponent's. Negamax: `score = -search(child)`.
Alpha-beta: keep the best score I can already guarantee (alpha) and the best the opponent will allow
(beta). If a move is so good the opponent would never allow this position (score >= beta), stop looking at
my other moves here: "cut-off". Good move ordering makes cut-offs happen early, which is why I try the
transposition-table move first, then captures (big victim, small attacker first), then killer moves, then
history scores.

## 4. Techniques in search.py, one line each
| Technique | Idea | Risk it manages |
|---|---|---|
| Iterative deepening | search depth 1, then 2, then 3 ... until time is up | always has a move ready; shallow results order deeper ones |
| Aspiration window | search a narrow band around last score; re-search wider if it fails | wasted work when the guess is wrong |
| PVS | search first move fully, others with a zero-width window | re-search if a later move beats alpha |
| Quiescence | at depth 0 keep searching captures until the position is quiet | "horizon effect" (stopping mid-exchange) |
| Transposition table | remember score+best move per position hash | the same position reached by different move orders |
| Null-move pruning | try passing; if still >= beta, skip the node | zugzwang, so never in check or king+pawn endings |
| Late move reductions | search late quiet moves shallower first | missing tactics, so never reduce captures or when in check |
| Killer / history | remember quiet moves that caused cut-offs | just ordering, no correctness risk |

## 5. Transposition table dry run
Position A is reached by 1.e4 e5 2.Nf3 and by 1.Nf3 e5 2.e4. First time: search it to depth 4, store
`{depth:4, score:+30, flag:EXACT, move:Nc6}`. Second time: entry depth 4 >= 4 needed and flag EXACT, so return +30
immediately. Flags: EXACT (real score), LOWER (score is at least this: a cut-off happened),
UPPER (score is at most this). Test: a second search of the same position visits fewer nodes.

## 6. What is honestly NOT here
No opening book, no endgame tablebases, no neural network, no parallel search. It is pure Python: depth 7
from the start in 4 s, roughly 50,000 nodes per second in perft. I have not measured an Elo rating, so
I do not claim one.

## Questions they may ask
1. *Why negamax instead of minimax?* Same result, half the code.
2. *What is the horizon effect?* Stopping at a fixed depth mid-capture sequence gives wrong scores;
   quiescence fixes it.
3. *Why is null-move pruning unsafe in endgames?* Zugzwang: being forced to move can be worse than passing.
4. *How do you test move generation?* Perft against known counts, plus make/unmake and hash invariants.
5. *Why Python?* To show I understand the algorithms; the cost is speed (state it, don't hide it).
6. *How would you speed it up?* Bitboards, a compiled language, better pruning, parallel search.

## Web version (added Dec 2026)

What it is: the same engine behind a FastAPI API, with a React board. The server is stateless: the browser sends the moves played, the server replays them with the engine's rules and answers. The React board is the library react-chessboard (MIT); the engine, the API and the game flow are mine. Say that plainly if asked.

Bug the tests found: when a search ran out of time, it stopped in the middle of the tree and left the board half-played. The old desktop UI hid this because it re-sent the whole position to the engine every move. The API test "score is from White's point of view" crashed on it. Fix: search a copy of the board. Regression test: `test_search_never_changes_the_callers_board_even_when_time_runs_out` (I checked it fails without the fix).

Design choices to explain:
- Stateless server: no session storage to leak or lose; any request can be replayed.
- One search at a time (a lock) plus a 5-second cap: the engine is single-threaded Python, so this stops one visitor from freezing it for everyone. A waiting request gets a clear 503 after 20 seconds.
- Scores are returned from White's point of view so the evaluation bar is correct on both sides.
- Metrics at /api/metrics (searches by level, search time, busy turn-aways).

Honest limits: no accounts, no saved games, one engine process (no horizontal scaling), Docker and the CI steps were not run on my machine.
