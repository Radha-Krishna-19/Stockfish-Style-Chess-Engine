# Python Chess Engine

![Playing the engine in the browser](web/demo.gif)

*Pick an opponent and play, find Tal's moves in his own games, then Morphy's queen sacrifice from the Opera Game.*

**Run it in one command:** `docker build -t chess-web . && docker run -p 8000:8000 chess-web`, then open http://localhost:8000.

A chess engine written from scratch in Python — board representation, fully
legal move generation, alpha-beta search with PVS, quiescence search, a
transposition table, and a heuristic evaluation function — plus a clean
pygame GUI to actually play it. No `python-chess` dependency: every rule of
chess (including check/pin legality, castling, en passant, and promotion)
is implemented by hand, because the point of this project is to demonstrate
that understanding, not to wrap a library that already does it.

The GUI talks to the engine only through a tiny UCI-like text protocol
(see "Architecture" below) instead of importing the search code directly —
the same separation real chess GUIs (Arena, Cutechess, lichess) keep from
real engines.

If you're using this project to *learn* — Python, search algorithms, or how
engines like this are built — see **[LEARNING.md](LEARNING.md)**, which
walks through every concept and algorithm used here in detail.

---

## Play it in the browser (web version)

A **FastAPI** backend and a **React** front end, built to feel like playing a person online:
slide to a rating, press Play. A game is just a game: no evaluation, no comments, no move signs. They come afterwards, in Game Review, which says why each move got its sign, plays the line that proves it on the board, and names the pattern. The rated opponent takes a second over an obvious move and longer over a hard one, and it chats with you during the game (Bot chat, can be switched off). If you want help while you play, an evaluation bar and the engine's three best lines can be switched on. You can queue as many premoves as you like while it thinks; a right click takes them all back.

**What belongs to this project and what does not.** The rules, the Python engine, the bots, the coach's
words, the opening lessons, Zero and the interface were written for it. Two open-source engines do what a
Python engine cannot: [Maia](maia/README.md) suggests the moves a human would consider (run here by
this project's own numpy code), and [Stockfish](https://github.com/official-stockfish/Stockfish),
compiled to WebAssembly by [stockfish.js](https://github.com/nmrugg/stockfish.js), does the coach's
calculating inside your browser and keeps the stronger opponents from blundering.

| Page | What it does |
|---|---|
| **Play** | One slider sets the opponent from 400 to full strength: human-like up to 2400, Stockfish above. Or play Zero, or this project's own engine. All of them, and the hints, refuse a dead draw while a playable move is left. Two hints: *Engine* is the best move, *Tactical* the move that people of your opponent's rating most often answer wrongly, with its price if they don't. |
| **Puzzles** | 4,400 real positions from Lichess, picked near your own puzzle rating, and the mistakes from your games. |
| **Tal** | Training in attack, after Mikhail Tal. *Be Tal*: find his moves in his own games. *Sacrifice or not?*: real positions where the tempting sacrifice wins, mixed with ones where it loses. *Tal game*: start from a sharp opening, with a count of the sacrifices you found, missed and played too early. |
| **Openings** | Any of 3,160 named openings, against theory that answers with every sensible reply. *Romantic* is a ready-made gambit repertoire for both colours (the choice of openings follows [Witty Alien's video](https://www.youtube.com/watch?v=zmGrC6HLC1U); every move checked with Stockfish), one gambit at a time or all mixed. Against *Real people* the opponent leaves the book as humans of that rating do (Maia), and the coach asks what the odd move allowed. *Learn* opens every line of an opening; the London System, the Trompowsky and the Danish Gambit have full lessons, where a coach explains each move and each reply, says how often players of your strength choose it, and asks you the three questions before every move: is there a tactic, what does he want, which piece can I improve. |
| **Vision** | Training for the board in your head: find and name squares against the clock, their colours, knight routes, following a game move by move, seeing ahead (find every move and every answer while the pieces stand still, judge whether a sacrifice works, or follow a line one move deeper at a time; the score is how many moves ahead you see), and whole blindfold games with the pieces as discs, fading, or gone. Squares you miss come back. |
| **Review** | A report first: accuracy and an estimated rating for each side, accuracy per phase, and every sign counted. The estimate comes from the moves alone: what they give away, and whether Maia finds them typical of an 1100 or a 1900. It was fitted to 332 rated games between people and is typically off by about 200 points for one game. Then move by move: why each got its sign, the line that proves it, and the engine's three best lines. *Tricky* marks a move that is not the engine's choice but that most people (measured with Maia) answer wrongly. |
| **Endgames** | The basic checkmates against perfect defence, from exact tables made by `tools/endgames.c`: queen, rook, two bishops, bishop and knight, and why two knights cannot force it. Six rook endgames (third rank, bridge, passive rook, cutting off the king, short side, attack from the side), each with its idea, a demonstration, and then you play it out; every move is judged by exact rook-and-pawn tables computed by `tools/rookpawn.c`. And endings from real games that the players failed to win, hold or save, for you to do better. |
| **Analysis** | A free board for both sides or any FEN, with the three best lines and why the first is best. |
| **Games** | Your history, results, accuracy and openings, kept in this browser. After five games without hints it names your weak part (opening, middlegame or endgame) by comparing your losses per move with those of real players of your strength, and opens practice for it. |
| **Zero** | An AlphaZero-style player that learned only by playing itself. Press one button to train it and watch its games live, compare an early version with the latest, or play it. See [zero/README.md](zero/README.md). |

### The coach

Its taste is attacking, in the spirit of the great sacrificers; its judgement is not. A
sacrifice gets one of three verdicts: **sound** (it works), **brave** (the engine puts it
behind, but there is real pressure on the king) or simply a lost piece.

- No language model. Each sentence comes from something measured: a capture sequence
  (static exchange evaluation), a fork, pieces aimed at the king's zone, the search's own line.
- Stockfish supplies the scores and lines; `engine/coach.py` turns them into words. The server
  calculates nothing for this, so it answers in milliseconds. If a browser cannot run Stockfish,
  the coach falls back to this project's own engine.
- It thinks while you think, and your move interrupts it at once.
- **Would a person find it?** Maia predicts what people of a rating play, so the coach can say
  "about 8% of 1500 players find O-O", or that your slip is a common one.

### Sacrifices that work, and sacrifices that do not

Ordinary puzzles give the answer away: you know there is a winning move. So one position in three
here is a trap. `tools/build_training.py` made them from real games: a sacrifice next to the king
that Maia says people like to play, that Stockfish says loses at least two pawns' worth, with a
sound quiet move available. Tal's sacrifices were checked the same way, and the page says so when
one of his was unsound.

### Learning an opening with all its variations

One memorised line is not an opening. In a lesson the opponent picks among every sensible
reply, as real people do: it usually goes into the opening and sometimes avoids it, and the
replies you have not faced yet come first. Once theory ends, it plays on at the level you chose. Names come from the public-domain [Lichess collection](https://github.com/lichess-org/chess-openings)
(CC0); the table of sensible replies was made once, with Stockfish, by
`tools/build_openings.py`.

### Why the opponents do not repeat themselves

Maia's move is drawn from its prediction, so a 1500 opponent plays 1...e5 about as often as
1500-rated people do. The project's own bots needed more work:

An alpha-beta search is deterministic, so it used to answer 1.e4 the same way every game.
Now a book of hand-picked lines, looked up by position hash, is sampled by each bot's taste and
avoids the openings of your last few games. After the book, moves of nearly equal value are
chosen at random. Weaker bots pick worse moves with a probability that falls as the move
gets worse, which is closer to a human beginner than a strong engine with less time.

- **API (stateless):** `POST /api/position`, `POST /api/bestmove`, `POST /api/analyse`
  (score, mate flag, best move and principal variation in SAN) and `POST /api/san-to-uci`
  (reads PGN with the engine's own SAN parser) take the list of moves played; the server replays
  them with the engine's own rules and rejects anything illegal.
  `POST /api/coach/look` (question, hints, threat, attack meter), `POST /api/coach/review` (judge one
  move), `POST /api/coach/words` (the same two, worded from Stockfish's results),
  `POST /api/maia/move`, `POST /api/maia/replies`, `POST /api/maia/style`, `POST /api/zero/move`, `GET /api/bots`, `GET /api/openings`, `GET /api/zero`,
  `POST /api/train/next`, `GET /api/train/tal`,
  `GET /api/zero/training` and `POST .../start`, `.../stop` (from the same computer only).
  Also `GET /api/health` and `GET /api/metrics` (Prometheus: searches, search time, busy turn-aways).
- **Move labels** use the same idea as Lichess: centipawns are turned into a winning chance
  (`50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`), and a move is judged by how much of that
  chance it gives away; accuracy per move follows Lichess's published formula.
- **Safe by design:** at most one search at a time (the engine is single-threaded), a hard
  5-second cap per search, a cap on game length, and input validation with clear error messages.
- **Tests:** API, coach, opening book, bots, Zero (including a check of the hand-written gradients
  against finite differences) and front-end tests. Writing them found a real engine bug:
  a search that ran out of time left the caller's board half-played. It now searches a copy,
  with a regression test.
- **Run it:**

```
python -m pip install -r requirements-web.txt
cd web/frontend && npm ci && npm run build && cd ../..
python -m uvicorn web.server:app --port 8000      # open http://localhost:8000
```

or `docker build -t chess-web . && docker run -p 8000:8000 chess-web`.
The board is [Chessground](https://github.com/lichess-org/chessground), the one Lichess uses.


## Features

- **Board & rules**: 8x8 array board, full legality (no "moving into
  check"), castling (through-check and blocked-path rules included), en
  passant, promotion, threefold repetition, 50-move rule, insufficient
  material.
- **Search**: iterative deepening with aspiration windows, negamax with
  alpha-beta pruning and Principal Variation Search, quiescence search
  (captures and promotions, depth capped), check extensions, repetition
  detection against the real game, null-move pruning, late move reductions,
  a Zobrist-hashed transposition table, killer moves, and history
  heuristic move ordering — the same family of techniques classical
  (pre-NNUE) Stockfish search is built from.
- **Evaluation**: material, piece-square tables (with a king table that
  shifts from "stay safe" to "get active" in the endgame), pawn structure
  (doubled, isolated and passed pawns), king safety, and mobility.
- **Notation**: full SAN (`Nf3`, `exd5`, `O-O`, `e8=Q#`) generation and
  parsing, built on the engine's own move generator — plus long algebraic
  (`e2e4`) as a fallback input format. PGN export.
- **Protocol**: a minimal UCI-like text protocol (`engine/protocol.py`) so
  any front end can drive the engine over stdin/stdout, exactly like real
  chess engines do.
- **GUI** (`ui/app.py`, pygame): click-to-move and drag-and-drop, legal-move
  highlighting, check highlighting, a promotion picker, a live evaluation
  bar, a scrollable SAN move list, captured-piece tray, an optional chess
  clock, adjustable engine strength, Human vs Engine and Two Player modes,
  undo, board flip, resign, and PGN export — all in a flat, dependency-free
  vector art style (no image assets required).

## Correctness

Move generation is checked with **perft** (count every legal move sequence to a fixed depth and
compare with published counts) on the start position and the five standard hard positions
(Kiwipete and four others) that exercise castling through attacks, en passant, promotion and pins.
`tests/test_perft_positions.py` also checks that make/unmake restores the exact position and that the
incrementally updated Zobrist hash equals one computed from scratch (a wrong hash silently corrupts the
transposition table). `tests/test_search.py` checks the search finds a back-rank mate and a mate in two,
takes a free queen, avoids stalemating a won position and respects its time limit.

```
python -m pytest -q          # 145 tests, about 40 seconds
```

Measured on one cloud CPU core: about 15,000 to 20,000 search nodes a second, roughly twice
the first version, after three changes: undo restores the saved hash instead of recomputing it,
only moves that could expose the king are tested for legality, and quiescence search generates
captures only. It is pure Python, so it stays far slower than C++ engines; it is a learning
engine, not a competitor to Stockfish.

## Project structure

```
engine/
  board.py       Board representation, make/unmake move, Zobrist hashing, FEN
  movegen.py     Pseudo-legal generation + legality filtering (the pinned/
                 in-check-after-moving check the original project skipped)
  evaluate.py    Static evaluation (material, PST, pawn structure, king safety)
  search.py      Iterative deepening negamax + PVS + quiescence + TT +
                 null-move pruning + LMR + aspiration windows
  notation.py    SAN <-> Move, built on our own move generator
  protocol.py    The UCI-lite text protocol used by the UI to talk to the engine
  tactics.py     Exchanges, hanging pieces, forks, attackers around a king
  openings.py    Opening book, names, and how a bot picks a line
  bots.py        The opponents: strength, taste, human-like mistakes
  coach.py       Move labels, sacrifice verdicts, hints, all in words
  rules.py       Game-end detection: checkmate/stalemate/draws
zero/fast/       Zero's search and trainer in C; play.c also runs in the browser as WebAssembly
maia/            Human-like opponents: published networks, run in numpy
zero/            The self-taught player: network, tree search, training
web/             FastAPI server and the React front end
engine_main.py   Runs the engine as a UCI-lite subprocess (what the UI launches)
play_console.py Play in a plain terminal, no pygame needed
ui/
  app.py         The pygame application (menu, board, game loop)
  engine_client.py  Subprocess wrapper speaking UCI-lite to engine_main.py
  config.py      All the tunables, including ENGINE_CMD (see "Architecture")
  pieces.py, widgets.py, sound.py, pgn.py   Supporting UI pieces
tests/
  test_perft.py    Move generator correctness via perft node counts
  test_movegen.py  Pins, castling-through-check, en passant, promotion, mates
  test_notation.py SAN round-tripping
```

## Installation

Requires Python 3.9+.

```
pip install -r requirements.txt
```

## Usage

**Play with the GUI** (recommended):

```
python ui/app.py
```

or on Windows, double-click `run_ui.bat`. Pick a mode (Vs Engine or Two
Player), a side, an engine strength, and an optional clock, then click
Start.

**Play in a terminal** (no pygame needed):

```
python play_console.py
```

**Run the engine standalone**, speaking its UCI-lite protocol by hand (useful
for testing, or for hooking up a different front end):

```
python engine_main.py
uci
position startpos moves e2e4
go movetime 2000
```

## Testing

```
pytest -v tests
```

or `run_tests.bat` on Windows. The most important test is `test_perft.py`:
[perft](https://www.chessprogramming.org/Perft) counts every leaf position
reachable from the start position at a given depth and checks it against
known-correct values. If move generation has a bug — a missing en passant
case, a castling rule that's too loose, a pin that isn't detected — perft
node counts diverge from the known values immediately at depth 3 or 4, which
is why it's the standard way engines validate their move generator.

## Architecture: why a protocol, not a library call

The GUI could have imported `engine.search` directly and called a Python
function to get the best move. Instead, `ui/app.py` only ever talks to
whatever `ui/config.py`'s `ENGINE_CMD` points at, over stdin/stdout, using
five commands (`position`, `go`, `bestmove`, `stop`, `isready`) modeled on
the real [UCI protocol](https://www.chessprogramming.org/UCI) chess engines
use to talk to GUIs like Arena or Cutechess.

That indirection keeps the GUI and the engine genuinely independent: the
GUI owns all the chess *rules* (legality, check, mate, draws) itself via
`engine.*`, so it never needs to trust or even understand whichever process
is on the other end of the pipe — it only ever needs a move back. It also
means the engine is independently useful: `engine_main.py` runs on its own
from a terminal (see "Usage" above), and any other tool that speaks the
same five commands could drive it too.

## Known limitations

- Pure Python search is slow compared to what a lower-level language could
  do with the same algorithms — 15,000 to 20,000 nodes per second, reaching
  depth 5-7 in a few seconds. See LEARNING.md for exactly why (array-based
  board, per-move object allocation) if you want to push past it.
- No endgame tablebases. Opening theory is a table; past it the engine is on its own.
- The coach explains tactics, development and king safety well, and long-term plans hardly at all:
  Stockfish knows the best move, but the words cover only what can be measured on the board.
- The human-like opponents were matched to Stockfish's rating scale (see
  [maia/README.md](maia/README.md)); a chess site's ratings will differ. The project's own bots are not calibrated.
- Evaluation is hand-tuned heuristics, not tuned against real game data or
  a neural network (NNUE) like modern engines use.

## License

Made by Radha Krishna. GPL-3.0-or-later (see [LICENSE](LICENSE)), because the project includes
GPL software. What comes from others:

| Part | By | Licence |
|---|---|---|
| Maia networks | McIlroy-Young, Sen, Kleinberg, Anderson | GPL-3.0 |
| Stockfish, stockfish.js | the Stockfish developers; Nathan Rugg | GPL-3.0 |
| Chessground, the board | Lichess | GPL-3.0-or-later |
| Pieces: Staunty and Maestro (from Lichess) | sadsnake1 | CC BY-NC-SA 4.0: free to use and share with credit, not for sale |
| Pieces: Cburnett (from Lichess) | Colin M.L. Burnett | GPL v2 or later |
| Sounds | Kenney, kenney.nl | CC0 |
| Puzzles | Lichess, via [M. Cognetta's set](https://github.com/mcognetta/lichess-combined-puzzle-game-db) | CC0 |
| Tal's game scores | public tournament records, collected by [B. Erdelyi](https://github.com/brianerdelyi/ChessPGN) and PGN Mentor | facts |
| Opening names | Lichess | CC0 |
| Real games for the endings and the rating estimate | Lichess games, via [Tidy Tuesday](https://github.com/rfordatascience/tidytuesday) | CC0 |
