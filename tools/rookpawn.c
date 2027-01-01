/* Rook and pawn against rook: for every position with Black to move, does White win?
 *
 * Works backwards from the wins, one pawn square at a time (files a to d; the others are mirror images),
 * from the 7th rank down, because a pawn only moves forward. The smaller endgames it can turn into are solved
 * first: queen or rook against rook, pawn against rook, pawn against the bare king.
 * The fifty-move rule is ignored. After promotion (queen and rook against rook) White is taken to win unless Black
 * saves himself by a capture, by stalemate or through a few checks.
 *
 *   cc -O3 tools/rookpawn.c -o rookpawn && ./rookpawn 0 out     (file 0 to 3; writes out/a7 ... out/a2, one bit a position, what it can turn into: out/pa7 ... pawn against rook,
 * out/rr rook against rook (both White to move), and out/kpk: pawn against the bare king,
 * pawn square a2 to h7, white king, black king, one bit each, first with White to move, then with Black)
 *
 * Bit number: white king * 64^3 + white rook * 64^2 + black king * 64 + black rook, a1 = 0, h8 = 63. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef unsigned char u8; typedef unsigned int u32; typedef unsigned long long U;
#define N (1u << 24)
#define AT(k, x, b, r) (((u32)(k) << 18) | ((x) << 12) | ((b) << 6) | (r))
#define B1(s) (1ULL << (s))
static U KA[64], PA[64], RAY[64][8];
static const int D[8][2] = {{1,0},{0,1},{1,1},{-1,1},{-1,0},{0,-1},{-1,-1},{1,-1}};      /* the first four go up in square number */
static inline int low(U b) { return __builtin_ctzll(b); }
static inline int high(U b) { return 63 - __builtin_clzll(b); }
static inline U ray(int s, int d, U occ) { U a = RAY[s][d], h = a & occ; if (h) a &= ~RAY[d < 4 ? low(h) : high(h)][d]; return a; }
static inline U rook(int s, U occ) { return ray(s, 0, occ) | ray(s, 1, occ) | ray(s, 4, occ) | ray(s, 5, occ); }
static inline U queen(int s, U occ) { return rook(s, occ) | ray(s, 2, occ) | ray(s, 3, occ) | ray(s, 6, occ) | ray(s, 7, occ); }
static inline U hits(char x, int s, U occ) { return x == 'Q' ? queen(s, occ) : rook(s, occ); }
#define EACH(s, set) for (U m_##s = (set), s##_go = 1; m_##s && s##_go; ) for (int s = low(m_##s); s##_go && s >= 0; m_##s &= m_##s - 1, s = -1)
static void init(void) {
    for (int s = 0; s < 64; s++) for (int d = 0; d < 8; d++) for (int i = 1; i < 8; i++) {
        int f = (s & 7) + D[d][0] * i, r = (s >> 3) + D[d][1] * i; if (f < 0 || f > 7 || r < 0 || r > 7) break;
        RAY[s][d] |= B1(r * 8 + f); if (i == 1) KA[s] |= B1(r * 8 + f); }
    for (int s = 0; s < 64; s++) { int f = s & 7, r = s >> 3; if (r < 7) { if (f) PA[s] |= B1(s + 7); if (f < 7) PA[s] |= B1(s + 9); } }
}
/* ---- without the black rook. Black to move unless it says otherwise */
static u8 KPW[64][64][64], KPB[64][64][64];                    /* pawn, white king, black king */
static int bareX(char x, int k, int s, int b) {                 /* king and queen or rook against king */
    U occ = B1(k) | B1(s), safe = KA[b] & ~KA[k] & ~hits(x, s, occ) ;
    if (safe & B1(s)) return 0;
    return safe || (hits(x, s, occ) & B1(b));                   /* stalemate is a draw */
}
static int bareRP(int k, int s, int p, int b) {                 /* king, rook and pawn against king */
    U occ = B1(k) | B1(s) | B1(p), att = rook(s, occ) | PA[p], safe = KA[b] & ~KA[k] & ~att;
    EACH(t, safe) if (t == s && !KPW[p][k][t]) return 0;
    return safe || (att & B1(b));
}
static void kpk(void) {
    for (int go = 1; go; ) { go = 0;
        for (int p = 55; p >= 8; p--) for (int k = 0; k < 64; k++) for (int b = 0; b < 64; b++) {
            if (k == b || k == p || b == p || (KA[k] & B1(b))) continue;
            if (!KPW[p][k][b] && !(PA[p] & B1(b))) {
                int w = 0; EACH(t, KA[k] & ~KA[b] & ~B1(p)) w |= KPB[p][t][b];
                int q = p + 8; if (q != k && q != b) { if (q > 55) w |= bareX('Q', k, q, b) | bareX('R', k, q, b); else { w |= KPB[q][k][b]; if (p < 16 && q + 8 != k && q + 8 != b) w |= KPB[q + 8][k][b]; } }
                if (w) KPW[p][k][b] = go = 1; }
            if (!KPB[p][k][b]) { U safe = KA[b] & ~KA[k] & ~PA[p]; int w = safe || (PA[p] & B1(b)); EACH(t, safe) if (t == p || !KPW[p][k][t]) w = 0; if (w) KPB[p][k][b] = go = 1; }
        } }
}
/* ---- one white piece (or none) and a pawn (or none) against a rook */
typedef struct { char x; int p; u8 *w, *b; } T;                 /* w: White to move and wins, b: Black to move and White wins */
static T QR, RR, PR[64], RP[64];
static inline U menace(const T *t, int k, int x, U occ) { U a = KA[k]; if (t->x) a |= hits(t->x, x, occ); if (t->p >= 0) a |= PA[t->p]; return a; }
static inline int legal(const T *t, int k, int x, int b, int r) { int p = t->p; return k != b && k != r && b != r && !(KA[k] & B1(b)) && (t->x ? x != k && x != b && x != r && x != p : x == 0) && (p < 0 || (k != p && b != p && r != p)); }
static inline U all(const T *t, int k, int x, int b, int r) { return B1(k) | B1(b) | B1(r) | (t->x ? B1(x) : 0) | (t->p >= 0 ? B1(t->p) : 0); }

/* Two big pieces (one just promoted) against the rook, Black to move. y stands on s, the old rook on x. */
static int twoB(char y, int k, int s, int x, int b, int r, int deep) {
    U occ = B1(k) | B1(s) | B1(x) | B1(b) | B1(r); int any = 0;
    U no = occ & ~B1(b), att = KA[k] | hits(y, s, no) | rook(x, no);
    EACH(t, KA[b] & ~B1(r)) {
        U o = (no & ~B1(t)) | B1(t); int takeS = t == s, takeX = t == x;
        U a = KA[k] | (takeS ? 0 : hits(y, s, o)) | (takeX ? 0 : rook(x, o));
        if (a & B1(t)) continue;
        any = 1;
        if (takeS && !RR.w[AT(k, x, t, r)]) return 0;
        if (takeX && !(y == 'Q' ? QR.w : RR.w)[AT(k, s, t, r)]) return 0;
    }
    EACH(t, rook(r, occ) & ~B1(k) & ~B1(b)) {
        U o = (occ & ~B1(r)) | B1(t); int takeS = t == s, takeX = t == x;
        U a = (takeS ? 0 : hits(y, s, o)) | (takeX ? 0 : rook(x, o));
        if (a & B1(b)) continue;
        any = 1;
        if (takeS) { if (!RR.w[AT(k, x, b, t)]) return 0; continue; }
        if (takeX) { if (!(y == 'Q' ? QR.w : RR.w)[AT(k, s, b, t)]) return 0; continue; }
        if (!(rook(t, o) & B1(k)) || deep == 0) continue;
        int saved = 0;                                          /* a check: White needs an answer that still wins */
        if (((hits(y, s, o) | rook(x, o)) & B1(t)) || (KA[k] & B1(t) && !(KA[b] & B1(t)))) saved = 1;
        U ok = o & ~B1(k);
        if (!saved) EACH(n, KA[k] & ~KA[b] & ~B1(s) & ~B1(x) & ~rook(t, ok) & ~B1(t)) if (!saved && twoB(y, n, s, x, b, t, deep - 1)) saved = 1;
        if (!saved) EACH(n, hits(y, s, o) & ~o & rook(t, o)) { if (saved) continue; U z = (o & ~B1(s)) | B1(n); if (!(rook(t, z) & B1(k)) && twoB(y, k, n, x, b, t, deep - 1)) saved = 1; }
        if (!saved) EACH(n, rook(x, o) & ~o & rook(t, o)) { if (saved) continue; U z = (o & ~B1(x)) | B1(n); if (!(rook(t, z) & B1(k)) && twoB(y, k, s, n, b, t, deep - 1)) saved = 1; }
        if (!saved) return 0;
    }
    return any || (att & B1(b));
}
static int bare(const T *t, int k, int x, int p, int b) { return t->x ? p >= 0 ? bareRP(k, x, p, b) : bareX(t->x, k, x, b) : KPB[p][k][b]; }
/* White to move: can he win at once, by taking the rook or moving the pawn? */
static int strikes(const T *t, int k, int x, int b, int r) {
    U occ = all(t, k, x, b, r); int p = t->p;
    if ((KA[k] & B1(r)) && !(KA[b] & B1(r)) && bare(t, r, x, p, b)) return 1;
    if (t->x && (hits(t->x, x, occ) & B1(r)) && bare(t, k, r, p, b)) return 1;
    if (p < 0) return 0;
    if (PA[p] & B1(r)) { if (r > 55) { if (t->x) return 1; if (bareX('Q', k, r, b) || bareX('R', k, r, b)) return 1; } else if (t->x ? bareRP(k, x, r, b) : KPB[r][k][b]) return 1; }
    int q = p + 8; if (occ & B1(q)) return 0;
    U o = (occ & ~B1(p)) | B1(q); if (rook(r, o) & B1(k)) { if (p >= 16 || (o & B1(q + 8)) || (rook(r, (occ & ~B1(p)) | B1(q + 8)) & B1(k))) return 0; }
    else if (q > 55) { if (!t->x) return QR.b[AT(k, q, b, r)] || RR.b[AT(k, q, b, r)]; return twoB('Q', k, q, x, b, r, 3) || twoB('R', k, q, x, b, r, 3); }
    else if ((t->x ? RP : PR)[q].b[AT(k, x, b, r)]) return 1;
    return p < 16 && !(occ & B1(q + 8)) && !(rook(r, (occ & ~B1(p)) | B1(q + 8)) & B1(k)) && (t->x ? RP : PR)[q + 8].b[AT(k, x, b, r)];
}
/* Black to move: does everything lose? */
static int lost(const T *t, int k, int x, int b, int r) {
    U occ = all(t, k, x, b, r), no = occ & ~B1(b); int any = 0, p = t->p;
    EACH(s, rook(r, occ) & ~B1(k) & ~B1(b)) {                   /* the rook first: it usually finds a way out soonest */
        U o = (occ & ~B1(r)) | B1(s); int tx = t->x && s == x, tp = s == p;
        if (((t->x && !tx && (hits(t->x, x, o) & B1(b))) || (p >= 0 && !tp && (PA[p] & B1(b))))) continue;
        any = 1;
        if (tx) { if (p < 0 || !PR[p].w[AT(k, 0, b, s)]) return 0; }
        else if (tp) { if (!t->x || !RR.w[AT(k, x, b, s)]) return 0; }
        else if (!t->w[AT(k, x, b, s)]) return 0;
    }
    EACH(s, KA[b] & ~B1(r)) {
        int tx = t->x && s == x, tp = s == p; U a = KA[k]; if (t->x && !tx) a |= hits(t->x, x, no | B1(s)); if (p >= 0 && !tp) a |= PA[p];
        if (a & B1(s)) continue;
        any = 1;
        if (tx) { if (p < 0 || !PR[p].w[AT(k, 0, s, r)]) return 0; }
        else if (tp) { if (!t->x || !RR.w[AT(k, x, s, r)]) return 0; }
        else if (!t->w[AT(k, x, s, r)]) return 0;
    }
    return any || (menace(t, k, x, occ) & B1(b));
}
static u32 *now, *next;
static void solve(T *t, char x, int p) {
    size_t a = 0, c; int X = x ? 64 : 1; t->x = x; t->p = p; t->w = calloc(N, 1); t->b = calloc(N, 1);
    for (int k = 0; k < 64; k++) for (int s = 0; s < X; s++) for (int b = 0; b < 64; b++) for (int r = 0; r < 64; r++) {
        if (!legal(t, k, s, b, r)) continue;
        U occ = all(t, k, s, b, r);
        if (!(menace(t, k, s, occ) & B1(b)) && strikes(t, k, s, b, r)) t->w[AT(k, s, b, r)] = 1;
    }
    for (int k = 0; k < 64; k++) for (int s = 0; s < X; s++) for (int b = 0; b < 64; b++) for (int r = 0; r < 64; r++) {
        if (!legal(t, k, s, b, r)) continue;
        u32 i = AT(k, s, b, r);
        if (!(rook(r, all(t, k, s, b, r)) & B1(k)) && lost(t, k, s, b, r)) { t->b[i] = 1; now[a++] = i; }
    }
    while (a) {
        c = 0;
        for (size_t i = 0; i < a; i++) {                       /* White came here with king or piece: from there he wins too */
            int k = now[i] >> 18, s = now[i] >> 12 & 63, b = now[i] >> 6 & 63, r = now[i] & 63; U occ = all(t, k, s, b, r);
            #define NEW(K, S) { int kk = K, ss = S; u32 j = AT(kk, ss, b, r); if (!t->w[j] && legal(t, kk, ss, b, r) && !(menace(t, kk, ss, all(t, kk, ss, b, r)) & B1(b))) { t->w[j] = 1; next[c++] = j; } }
            EACH(u, KA[k] & ~occ) NEW(u, s)
            if (x) EACH(u, hits(x, s, occ) & ~occ) NEW(k, u)
        }
        size_t m = c; a = 0;
        for (size_t i = 0; i < m; i++) {                       /* Black came here: does everything lose there now? */
            int k = next[i] >> 18, s = next[i] >> 12 & 63, b = next[i] >> 6 & 63, r = next[i] & 63; U occ = all(t, k, s, b, r);
            #define OLD(B, R) { int bb = B, rr = R; u32 j = AT(k, s, bb, rr); if (!t->b[j] && legal(t, k, s, bb, rr) && !(rook(rr, all(t, k, s, bb, rr)) & B1(k)) && lost(t, k, s, bb, rr)) { t->b[j] = 1; now[a++] = j; } }
            EACH(u, KA[b] & ~occ) OLD(u, r)
            EACH(u, rook(r, occ) & ~occ) OLD(b, u)
        }
    }
    size_t w = 0, bl = 0; for (u32 i = 0; i < N; i++) { w += t->w[i]; bl += t->b[i]; }
    fprintf(stderr, "%c %c%d  white to move %zu  black to move %zu\n", x ? x : '-', p < 0 ? '-' : 'a' + (p & 7), p < 0 ? 0 : (p >> 3) + 1, w, bl);
}
int main(int argc, char **argv) {
    int f = atoi(argv[1]); init(); now = malloc((size_t)N * 4); next = malloc((size_t)N * 4);
    kpk(); solve(&QR, 'Q', -1); solve(&RR, 'R', -1);
    for (int r = 6; r >= 1; r--) solve(&PR[r * 8 + f], 0, r * 8 + f);
    for (int r = 6; r >= 1; r--) {
        int p = r * 8 + f; T *t = &RP[p]; solve(t, 'R', p);
        u8 *out = calloc(N / 8, 1); int last = 0;
        for (int k = 0; k < 64; k++) for (int s = 0; s < 64; s++) for (int b = 0; b < 64; b++) for (int q = 0; q < 64; q++) {
            u32 i = AT(k, s, b, q); int ok = legal(t, k, s, b, q) && !(rook(q, all(t, k, s, b, q)) & B1(k));     /* impossible ones repeat the last, which packs better */
            if (ok) last = t->b[i];
            if (last) out[i >> 3] |= 1 << (i & 7); }
        char name[300]; snprintf(name, sizeof name, "%s/%c%d", argv[2], 'a' + f, r + 1); FILE *o = fopen(name, "wb"); fwrite(out, 1, N / 8, o); fclose(o); free(out);
    }
    for (int r = 1; r < 7; r++) {
        int p = r * 8 + f; static u8 out[64 * 64 * 64 / 8]; memset(out, 0, sizeof out); u32 i = 0;
        for (int k = 0; k < 64; k++) for (int b = 0; b < 64; b++) for (int q = 0; q < 64; q++, i++) if (PR[p].w[AT(k, 0, b, q)]) out[i >> 3] |= 1 << (i & 7);
        char name[300]; snprintf(name, sizeof name, "%s/p%c%d", argv[2], 'a' + f, r + 1); FILE *o = fopen(name, "wb"); fwrite(out, 1, sizeof out, o); fclose(o);
    }
    if (f == 0) {
        static u8 out[2 * 48 * 64 * 64 / 8]; u32 i = 0;
        for (int side = 0; side < 2; side++) for (int p = 8; p < 56; p++) for (int k = 0; k < 64; k++) for (int b = 0; b < 64; b++, i++) if ((side ? KPB : KPW)[p][k][b]) out[i >> 3] |= 1 << (i & 7);
        char name[300]; static u8 rr[N / 8]; for (u32 j = 0; j < N; j++) if (RR.w[j]) rr[j >> 3] |= 1 << (j & 7);
        snprintf(name, sizeof name, "%s/rr", argv[2]); FILE *q = fopen(name, "wb"); fwrite(rr, 1, sizeof rr, q); fclose(q);
        snprintf(name, sizeof name, "%s/kpk", argv[2]); FILE *o = fopen(name, "wb"); fwrite(out, 1, sizeof out, o); fclose(o);
    }
    return 0;
}
