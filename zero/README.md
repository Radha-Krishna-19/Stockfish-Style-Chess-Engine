# Zero: a player that taught itself

An AlphaZero-style player, written from scratch in Python and numpy. It knows the rules of
chess and nothing else: no openings, no piece values, no hand-written evaluation.

| File | What it does |
|---|---|
| `net.py` | The neural network: forward pass, backpropagation and Adam, written by hand in numpy (about 290,000 weights). Policy: which moves look promising. Value: who is winning. |
| `mcts.py` | Monte Carlo tree search with the PUCT rule. The network guides it; there are no random playouts. |
| `train.py` | The loop: play itself, remember the games, train on them, repeat. |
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

New versions are saved and measured every 5 rounds and at the end of a session, and show up
on the Zero page by themselves.

The page can only start training on the computer that runs the server, because it uses most
of the processor. The Docker image turns it off with `ZERO_TRAINING=0`.

## How it learns

1. **Play.** Zero plays 96 games against itself. Before each move the tree search looks
   ahead 40 times, guided by the network, with random noise so it tries new ideas.
2. **Remember.** For each position it stores what the search preferred and who won.
3. **Train.** The policy learns to guess what the search would choose; the value learns to
   guess the winner. A better network makes the next search better, and so on.

## What is different from the real AlphaZero

- A small fully connected network instead of a deep residual convolutional one, and 40
  simulations a move in training instead of 800.
- Thousands of training games instead of 44 million.
- A game that reaches 60 moves by each side is scored by material, for at most
  half the value of a mate. Without this, nearly every early game on one computer would be
  a meaningless draw. It is a small piece of human knowledge the original did not use.

So it clearly beats its untrained self at winning material, and stays far weaker than the
main engine.
