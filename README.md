# Python Chess Engine

![Playing the engine in the browser](web/demo.gif)

*The web version: you move, the Python engine answers and shows how much it searched.*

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

The same engine, behind a web app with four pages: a **FastAPI** backend and a **React** board.
All chess knowledge (legal moves, check, mate, draws, the search) stays in the Python engine;
the browser only draws and sends moves.

| Page | What it does |
|---|---|
| **Play** | Play the engine as White, Black or random, at four strengths, with or without a clock (bullet, blitz, rapid, with increment). Take back, resign, flip, download the PGN, sounds. |
| **Review** | Paste any PGN (or press *Review this game* after playing). The engine analyses every position and labels each move best / excellent / good / inaccuracy / mistake / blunder from the change in winning chances, gives an accuracy score per side, an evaluation graph you can click, the best move as an arrow, and the line it expected. |
| **Analyse** | A free board for both sides or any FEN: live evaluation bar, the engine's best line drawn as arrows, *play best move*, step back and forward. |
| **Engine** | How the engine works, the six standard perft positions it reproduces, and a live speed benchmark on the server. |

- **API (stateless):** `POST /api/position`, `POST /api/bestmove`, `POST /api/analyse`
  (score, mate flag, best move and principal variation in SAN) and `POST /api/san-to-uci`
  (reads PGN with the engine's own SAN parser) take the list of moves played; the server replays
  them with the engine's own rules and rejects anything illegal.
  Also `GET /api/health` and `GET /api/metrics` (Prometheus: searches, search time, busy turn-aways).
- **Move labels** use the same idea as Lichess: centipawns are turned into a winning chance
  (`50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`), and a move is judged by how much of that
  chance it gives away; accuracy per move follows Lichess's published formula.
- **Safe by design:** at most one search at a time (the engine is single-threaded), a hard
  5-second cap per search, a cap on game length, and input validation with clear error messages.
- **Tests:** 15 API tests (replay, illegal moves, mate, stalemate, score sign, a mate-in-one
  the engine must find, metrics) and 9 front-end tests. Writing them found a real engine bug:
  a search that ran out of time left the caller's board half-played. It now searches a copy,
  with a regression test.
- **Run it:**

```
python -m pip install -r requirements-web.txt
cd web/frontend && npm ci && npm run build && cd ../..
python -m uvicorn web.server:app --port 8000      # open http://localhost:8000
```

or `docker build -t chess-web . && docker run -p 8000:8000 chess-web`.
The board component is [react-chessboard](https://github.com/Clariity/react-chessboard) (MIT);
the engine, the API and the game flow are my own code.


## Features

- **Board & rules**: 8x8 array board, full legality (no "moving into
  check"), castling (through-check and blocked-path rules included), en
  passant, promotion, threefold repetition, 50-move rule, insufficient
  material.
- **Search**: iterative deepening with aspiration windows, negamax with
  alpha-beta pruning and Principal Variation Search, quiescence search
  (captures only, depth capped), null-move pruning, late move reductions,
  a Zobrist-hashed transposition table, killer moves, and history
  heuristic move ordering — the same family of techniques classical
  (pre-NNUE) Stockfish search is built from.
- **Evaluation**: material, piece-square tables (with a king table that
  shifts from "stay safe" to "get active" in the endgame), pawn structure
  (doubled/isolated pawns), king safety, and mobility.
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
python -m pytest -q          # 80 tests, about 17 seconds
```

Measured on a laptop-class CPU: about 50,000 perft nodes per second, and from the start position
the search reaches depth 7 in 4 seconds (pure Python, so it is far slower than C++ engines; it is a
learning engine, not a competitor to Stockfish).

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
  rules.py       Game-end detection: checkmate/stalemate/draws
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
  do with the same algorithms — a few thousand nodes per second, reaching
  depth 5-6 in a few seconds. See LEARNING.md for exactly why (array-based
  board, per-move object allocation) if you want to push past it.
- No opening book or endgame tablebases.
- Evaluation is hand-tuned heuristics, not tuned against real game data or
  a neural network (NNUE) like modern engines use.

## License

MIT License. Made by Radha Krishna.
