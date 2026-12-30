# Maia

Opponents that play like people. The networks in `weights/` are the published Maia chess models
(maia-1100 to maia-1900), unchanged, from <https://github.com/CSSLab/maia-chess>, licensed GPL-3.0.

> Reid McIlroy-Young, Siddhartha Sen, Jon Kleinberg, Ashton Anderson.
> *Aligning Superhuman AI with Human Behavior: Chess as a Model System.* KDD 2020.

`player.py` is this project's own code: it reads the weight files and runs the networks in numpy
(about 3 ms a move). `moves.txt` lists the 1858 moves the networks can name; it is derived from
tables in [Leela Chess Zero](https://github.com/LeelaChessZero/lc0), GPL-3.0.

## How an opponent plays

1. Maia says which moves a person of that rating would consider, and how often.
2. Above 1100, Stockfish glances at those moves (40,000 positions). The more a move loses, the
   less likely it is played, and the stronger the opponent, the stricter it is. Without this step
   every network plays near 1100 strength, because one bad blunder decides a game.
3. Going back to an earlier position is made less likely, so games do not fizzle out in repetition.
4. One of the remaining moves is drawn at random by those weights, so no two games are alike.

Below 1100 there is no network, so the 1100 one simply plays more erratically.

## Measured strength

Against Stockfish set to a rating, 100 games each (so give or take about 70 points):

| Opponent | Stockfish at | Score |
|---|---|---|
| 1100 | 1320 | 25% |
| 1300 | 1320 | 54% |
| 1500 | 1500 | 46% |
| 1900 | 1900 | 49.5% |
| 2300 | 2300 | 55% |

1300 and 1500 were measured with slightly different strictness from the final setting, and all of
them before step 3 was added. Against the 1100 opponent, 200 games each: 900 is about 200 points
weaker, 800 about 350 and 600 about 530. Measure again with `tools/measure_maia.py`.

These are Stockfish's ratings. Ratings on a chess site run differently, so expect an offset.
