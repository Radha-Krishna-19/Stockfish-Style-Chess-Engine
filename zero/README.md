# Zero: a player that taught itself

An AlphaZero-style player, written from scratch in Python and numpy. It knows the rules of
chess and nothing else: no openings, no piece values, no hand-written evaluation.

| File | What it does |
|---|---|
| `net.py` | The neural network: forward pass, backpropagation and Adam, written by hand in numpy (about 520,000 weights). Policy: which moves look promising. Value: who is winning. |
| `mcts.py` | Monte Carlo tree search with the PUCT rule. The network guides it; there are no random playouts. |
| `train.py` | The loop: play itself, remember the games, train on them, repeat. This is what the button in the app runs. |
| `fast/core.h` | Rules, network and tree search in C, shared by the two below. |
| `fast/play.c` | Zero at the board. `python -m zero.fast.build` compiles it to WebAssembly, and the page runs it in your browser. |
| `fast/selfplay.c` | The training loop in C, about fifty times faster on one core. It made the version that ships here. Its move generator is checked with perft. |
| `fast/convert.py` | Turns a network from the C program into one the Python player loads. |
| `generations/` | Saved versions and `history.json`, the measured results. |

## Train it

Open the web app, go to **Zero**, press **Start training**. The games it is playing against
itself appear while they are played: pick any small board to follow it on the big one. You
can leave the page or stop at any time; every finished round is saved and the next session
carries on from it. Closing the app stops the training too.

Without the app (or double-click `train_zero.bat` on Windows):

```
python -m zero.train --minutes 60
```

Every 20 rounds the new Zero plays 200 games against its best version so far. It is saved and used only if it scores
at least 55%. If it is clearly worse twice running, training goes back to
the best version. It learns only from games against itself; test games teach it nothing.

The page can only start training on the computer that runs the server, because it uses most
of the processor. The Docker image turns it off with `ZERO_TRAINING=0`.

## How it learns

1. **Play.** Zero plays 96 games against itself. Before each move the tree search looks
   ahead 96 times, guided by the network, with random noise so it tries new ideas.
2. **Remember.** For each position it stores what the search preferred and who won.
3. **Train.** The policy learns to guess what the search would choose; the value learns to
   guess the winner. A better network makes the next search better, and so on.

## What is different from the real AlphaZero

- A small fully connected network instead of a deep residual convolutional one, and 96
  simulations a move in training instead of 800.
- 160,000 training games instead of 44 million. They were played by the C program in about
  two hours on two cores; the Python trainer behind the button is much slower.
- A game that reaches 60 moves by each side is scored by material, for at most
  half the value of a mate. Without this, nearly every early game on one computer would be
  a meaningless draw. It is a small piece of human knowledge the original did not use.

## How strong is it?

It wins every game against random moves. In a short match version 313 won 5 of 5 against
Stockfish limited to 1320, and scored 2 of 10 against Stockfish limited to 1700, which
suggests about 1450 on Stockfish's scale. That is a rough estimate from 15 games, not a
rating. Version 380 then scored 61% in 600 games against version 313.

## Playing for the win

A draw counts as -0.15 for the side choosing a move (`DRAW` in `mcts.py` and `fast/core.h`), in
training and in games. Zero therefore takes a draw only when the other choices are worse. AlphaZero
counted a draw as exactly level.
