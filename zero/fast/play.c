/*
 * Zero at the board: a small set of functions around the search in core.h. The page runs this
 * as WebAssembly (zero/fast/build.py makes it), so Zero thinks in your browser.
 *
 *   weights()  where to copy the network     reset(), move(from, to, promo)  set up the position
 *   begin()    start; how many moves there are
 *   think(n)   n more simulations            visits(i), value(i), move_at(i)  the result
 */
#define MAXN 150000
#define MAXE (MAXN * 34)
#include "core.h"
#define API __attribute__((visibility("default"), used))

static Net net;
static Tree tree;
static Board now;

API float *weights(void) { return (float *)&net; }
API int weight_count(void) { return NP; }
API void contempt(float draw) { DRAW = draw; }
API void reset(void) { static int once; if (!once++) init_tables(); start(&now); tree.nh = 0; }
/* squares are row * 8 + column, row 0 is rank 8; promo is 2 N, 3 B, 4 R, 5 Q or 0 */
API void move(int from, int to, int promo) { tree.hist[tree.nh++] = now.hash; if (tree.nh > 390) tree.nh = 390; play(&now, (Move){from, to, promo}); }
API int begin(void) { tree.nn = 1; tree.ne = 0; tree.node[0] = (Node){0}; expand(&net, &tree, 0, &now); return tree.node[0].n; }
/* returns the simulations done so far, or -1 when the tree is full */
API int think(int sims) { simulate(&net, &tree, &now, sims); return tree.nn >= MAXN - 1000 || tree.ne >= MAXE - 40000 ? -1 : tree.node[0].visits; }
static Edge *at(int i) { return &tree.edge[tree.node[0].first + i]; }
API int visits(int i) { return at(i)->n; }
API float value(int i) { return at(i)->n ? at(i)->w / at(i)->n : 0; }
API int move_at(int i) { Move m = at(i)->m; return m.from | m.to << 6 | m.promo << 12; }
