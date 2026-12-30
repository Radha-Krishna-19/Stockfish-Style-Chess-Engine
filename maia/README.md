# Maia

Opponents that play like people. The networks in `weights/` are the published Maia chess models
(maia-1100 to maia-1900), unchanged, from <https://github.com/CSSLab/maia-chess>, licensed GPL-3.0.

> Reid McIlroy-Young, Siddhartha Sen, Jon Kleinberg, Ashton Anderson.
> *Aligning Superhuman AI with Human Behavior: Chess as a Model System.* KDD 2020.

`player.py` is this project's own code: it reads the weight files and runs the networks in numpy
(about 3 ms a move). `moves.txt` lists the 1858 moves the networks can name; it is derived from
tables in [Leela Chess Zero](https://github.com/LeelaChessZero/lc0), GPL-3.0.

A move is drawn from the network's prediction, so no two games are alike. The number on an
opponent says whom it imitates (Lichess ratings), not a measured strength. What was measured,
200 games per pair, against `maia-1100`:

| Opponent | Points |
|---|---|
| 600 (the 1100 network, choosing much more loosely) | −530 |
| 800 | −350 |
| 900 | −200 |
| 1500 | +250 |
| 1900 | +315 |

So the order is right, but the steps at the top are smaller than the labels suggest: the networks
copy the slips of strong players too.
