/* Perfect play for the basic mates: a king and one or two pieces against a lone king.
 *
 * Works backwards from every checkmate. For each position with Black (the lone king) to move it
 * finds how many half-moves it takes White to mate, and writes one byte for it: 0 mated, n mate
 * after n half-moves, 255 not a win (or not a legal position).
 * The white king is kept in the a1-d1-d4 triangle; the other 54 squares are mirror images.
 *
 *   zig cc -O2 tools/endgames.c -o endgames && ./endgames QB...   (see tools/build_endgames.py) */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef unsigned char u8;
typedef unsigned int u32;
#define AT(k, b, p, q) (((u32)(k) << 18) | ((b) << 12) | ((p) << 6) | (q))
static u8 *bl, *wh, *left;                 /* black to move, white to move, black's moves not yet refuted */
static int n;                              /* white pieces besides the king */
static char kind[2];
static int near(int a, int b) { int f = abs((a & 7) - (b & 7)), r = abs((a >> 3) - (b >> 3)); return f <= 1 && r <= 1; }
static const int D[16][2] = {{1,0},{-1,0},{0,1},{0,-1},{1,1},{1,-1},{-1,1},{-1,-1},{1,2},{2,1},{2,-1},{1,-2},{-1,-2},{-2,-1},{-2,1},{-1,2}};
/* squares a piece on s can go to, stopped by the squares a, b, c (not included) */
static int go(char t, int s, int a, int b, int c, int *out) {
    int m = 0, lo = t == 'B' ? 4 : t == 'N' ? 8 : 0, hi = t == 'R' ? 4 : t == 'N' ? 16 : 8, far = t == 'K' || t == 'N' ? 1 : 7;
    for (int d = lo; d < hi; d++) for (int i = 1; i <= far; i++) {
        int f = (s & 7) + D[d][0] * i, r = (s >> 3) + D[d][1] * i, x = r * 8 + f;
        if (f < 0 || f > 7 || r < 0 || r > 7 || x == a || x == b || x == c) break;
        out[m++] = x;
    }
    return m;
}
static int hits(char t, int s, int target, int a, int b) { int o[32], m = go(t, s, a, b, -1, o); for (int i = 0; i < m; i++) if (o[i] == target) return 1; return 0; }
static int attacked(int k, int p, int q, int sq) {      /* by White; a piece standing on sq counts as gone */
    if (near(k, sq)) return 1;
    if (p != sq && hits(kind[0], p, sq, k, n > 1 && q != sq ? q : -1)) return 1;
    return n > 1 && q != sq && hits(kind[1], q, sq, k, p != sq ? p : -1);
}
static int fine(int k, int b, int p, int q) { return k != b && p != k && p != b && !near(k, b) && (n < 2 ? q == 0 : q != k && q != b && q != p); }
int main(int argc, char **argv) {
    n = (int)strlen(argv[1]); kind[0] = argv[1][0]; kind[1] = n > 1 ? argv[1][1] : 0;
    size_t size = 1u << 24; bl = malloc(size); wh = malloc(size); left = calloc(size, 1); memset(bl, 255, size); memset(wh, 255, size);
    u32 *now = malloc(size * 4), *next = malloc(size * 4); size_t a = 0, c; int o[32], m, Q = n > 1 ? 64 : 1;
    for (int k = 0; k < 64; k++) for (int b = 0; b < 64; b++) for (int p = 0; p < 64; p++) for (int q = 0; q < Q; q++) {
        if (!fine(k, b, p, q)) continue;
        int out = 0; m = go('K', b, -1, -1, -1, o);
        for (int i = 0; i < m; i++) if (!attacked(k, p, q, o[i])) out += o[i] == p || (n > 1 && o[i] == q) ? 100 : 1;   /* taking a piece draws: never used up */
        u32 x = AT(k, b, p, q); left[x] = out > 255 ? 255 : out;
        if (!out && attacked(k, p, q, b)) { bl[x] = 0; now[a++] = x; }
    }
    for (int d = 1; a; d++) {
        c = 0;
        for (size_t i = 0; i < a; i++) {
            int k = now[i] >> 18, b = now[i] >> 12 & 63, p = now[i] >> 6 & 63, q = now[i] & 63;
            if (d & 1) {                   /* White just moved here: where from? */
                #define FROM(K, P, R) { int kk = K, pp = P, qq = R; u32 x = AT(kk, b, pp, qq); if (wh[x] == 255 && fine(kk, b, pp, qq) && !attacked(kk, pp, qq, b)) { wh[x] = d; next[c++] = x; } }
                m = go('K', k, b, p, n > 1 ? q : -1, o); for (int j = 0; j < m; j++) FROM(o[j], p, q)
                m = go(kind[0], p, k, b, n > 1 ? q : -1, o); for (int j = 0; j < m; j++) FROM(k, o[j], q)
                if (n > 1) { m = go(kind[1], q, k, b, p, o); for (int j = 0; j < m; j++) FROM(k, p, o[j]) }
            } else {                       /* the lone king just moved here */
                m = go('K', b, k, p, n > 1 ? q : -1, o);
                for (int j = 0; j < m; j++) { u32 x = AT(k, o[j], p, q); if (fine(k, o[j], p, q) && bl[x] == 255 && left[x] < 100 && --left[x] == 0) { bl[x] = d; next[c++] = x; } }
            }
        }
        u32 *t = now; now = next; next = t; a = c;
    }
    static const int T[10] = {0, 1, 2, 3, 9, 10, 11, 18, 19, 27}; int top = 0; size_t won = 0, all = 0;
    for (int t = 0; t < 10; t++) for (int b = 0; b < 64; b++) for (int p = 0; p < 64; p++) for (int q = 0; q < Q; q++) {
        u32 x = AT(T[t], b, p, q); putchar(bl[x]); if (wh[x] != 255) { won++; if (wh[x] > top) top = wh[x]; } if (fine(T[t], b, p, q)) all++;
    }
    fprintf(stderr, "%s: longest mate %d moves, %.1f%% of positions won\n", argv[1], (top + 1) / 2, 100.0 * won / all);
    return 0;
}
