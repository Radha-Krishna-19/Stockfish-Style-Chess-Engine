/*
 * Zero's training loop in C: the same rules, network and tree search as zero/net.py,
 * zero/mcts.py and zero/train.py, about fifty times faster. It plays itself on every
 * core, trains on what happened, and writes the weights for the Python player to use.
 *
 *   gcc -O3 -march=native -ffast-math -pthread zero/fast/selfplay.c -o selfplay -lm
 *   ./selfplay perft                      check the move generator
 *   ./selfplay train DIR MINUTES THREADS  train; continues from DIR/state.bin if present
 *   ./selfplay match A.bin B.bin GAMES SIMS THREADS   which network is stronger?
 *
 * It learns only from its own games. As in train.py, a game that reaches the move limit is
 * scored by material, for at most half the value of a mate.
 */
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

/* ------------------------------------------------------------------ chess */
/* pieces: 0 empty, 1..6 white P N B R Q K, 9..14 black. Square = row * 8 + column, row 0 is rank 8. */
enum { P = 1, N, B, R, Q, K };
typedef struct { uint8_t sq[64]; uint8_t king[2], side, castle; int8_t ep; uint8_t half; uint64_t hash; } Board;
typedef struct { uint8_t from, to, promo; } Move;
#define COL(p) ((p) >> 3)
#define KIND(p) ((p) & 7)

static uint64_t Z[15][64], ZC[16], ZE[9], ZS;
static uint8_t kn[64][9], kg[64][9];               /* lists ended by 255 */
static uint8_t ray[64][8][8];
static uint8_t aligned[64][64];
static uint8_t cmask[64];

static uint64_t sm(uint64_t *s) { uint64_t z = (*s += 0x9E3779B97F4A7C15ull); z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull; z = (z ^ (z >> 27)) * 0x94D049BB133111EBull; return z ^ (z >> 31); }

static void init_tables(void) {
    uint64_t s = 42;
    for (int p = 0; p < 15; p++) for (int i = 0; i < 64; i++) Z[p][i] = sm(&s);
    for (int i = 0; i < 16; i++) ZC[i] = sm(&s);
    for (int i = 0; i < 9; i++) ZE[i] = sm(&s);
    ZS = sm(&s);
    static const int nd[8][2] = {{1,2},{2,1},{-1,2},{-2,1},{1,-2},{2,-1},{-1,-2},{-2,-1}};
    static const int kd[8][2] = {{1,0},{-1,0},{0,1},{0,-1},{1,1},{1,-1},{-1,1},{-1,-1}};   /* rook lines first */
    for (int i = 0; i < 64; i++) {
        int r = i / 8, c = i % 8, a = 0, b = 0;
        cmask[i] = 15;
        for (int d = 0; d < 8; d++) {
            int y = r + nd[d][0], x = c + nd[d][1];
            if (y >= 0 && y < 8 && x >= 0 && x < 8) kn[i][a++] = y * 8 + x;
            y = r + kd[d][0]; x = c + kd[d][1];
            if (y >= 0 && y < 8 && x >= 0 && x < 8) kg[i][b++] = y * 8 + x;
            int n = 0;
            while (y >= 0 && y < 8 && x >= 0 && x < 8) { ray[i][d][n++] = y * 8 + x; aligned[i][y * 8 + x] = 1; y += kd[d][0]; x += kd[d][1]; }
            if (n < 8) ray[i][d][n] = 255;
        }
        kn[i][a] = kg[i][b] = 255;
    }
    cmask[60] = 15 & ~3; cmask[63] = 15 & ~1; cmask[56] = 15 & ~2;       /* bits: 1 K, 2 Q, 4 k, 8 q */
    cmask[4] = 15 & ~12; cmask[7] = 15 & ~4; cmask[0] = 15 & ~8;
}

static void start(Board *b) {
    static const uint8_t back[8] = {R, N, B, Q, K, B, N, R};
    memset(b, 0, sizeof *b);
    for (int c = 0; c < 8; c++) { b->sq[c] = back[c] + 8; b->sq[8 + c] = P + 8; b->sq[48 + c] = P; b->sq[56 + c] = back[c]; }
    b->king[0] = 60; b->king[1] = 4; b->castle = 15; b->ep = -1;
    for (int i = 0; i < 64; i++) if (b->sq[i]) b->hash ^= Z[b->sq[i]][i];
    b->hash ^= ZC[15] ^ ZE[8];
}

static int attacked(const Board *b, int s, int by) {
    const uint8_t *q = b->sq; int o = by * 8, r = s / 8, c = s % 8;
    int pr = by ? r - 1 : r + 1;
    if (pr >= 0 && pr < 8) { if (c > 0 && q[pr * 8 + c - 1] == P + o) return 1; if (c < 7 && q[pr * 8 + c + 1] == P + o) return 1; }
    for (const uint8_t *t = kn[s]; *t != 255; t++) if (q[*t] == N + o) return 1;
    for (const uint8_t *t = kg[s]; *t != 255; t++) if (q[*t] == K + o) return 1;
    for (int d = 0; d < 8; d++) for (int n = 0; n < 8 && ray[s][d][n] != 255; n++) {
        int p = q[ray[s][d][n]];
        if (p) { if (p == Q + o || p == (d < 4 ? R : B) + o) return 1; break; }
    }
    return 0;
}

static void play(Board *b, Move m) {
    int p = b->sq[m.from], cap = b->sq[m.to], s = b->side, o = s * 8;
    b->hash ^= Z[p][m.from] ^ ZC[b->castle] ^ ZE[b->ep < 0 ? 8 : b->ep % 8] ^ ZS;
    if (cap) b->hash ^= Z[cap][m.to];
    b->sq[m.from] = 0;
    b->half = (cap || KIND(p) == P) ? 0 : b->half + 1;
    if (KIND(p) == P && m.to == b->ep) { int v = m.to + (s ? -8 : 8); b->hash ^= Z[b->sq[v]][v]; b->sq[v] = 0; }
    b->ep = -1;
    if (KIND(p) == P && abs(m.to - m.from) == 16) b->ep = (m.to + m.from) / 2;
    int np = m.promo ? m.promo + o : p;
    b->sq[m.to] = np; b->hash ^= Z[np][m.to];
    if (KIND(p) == K) {
        b->king[s] = m.to;
        if (abs(m.to - m.from) == 2) {
            int rf = m.to > m.from ? m.from + 3 : m.from - 4, rt = (m.to + m.from) / 2;
            b->sq[rt] = b->sq[rf]; b->sq[rf] = 0; b->hash ^= Z[R + o][rf] ^ Z[R + o][rt];
        }
    }
    b->castle &= cmask[m.from] & cmask[m.to];
    b->side = !s;
    b->hash ^= ZC[b->castle] ^ ZE[b->ep < 0 ? 8 : b->ep % 8];
}

static int gen(const Board *b, Move *out, int under) {
    Move ms[256]; int n = 0, s = b->side, o = s * 8; const uint8_t *q = b->sq;
    for (int i = 0; i < 64; i++) {
        int p = q[i];
        if (!p || COL(p) != s) continue;
        int k = KIND(p);
#define ADD(t) ms[n++] = (Move){i, (t), 0}
        if (k == P) {
            int f = s ? 8 : -8, c = i % 8, last = s ? 7 : 0, home = s ? 1 : 6, t = i + f, to[4], nt = 0;
            if (!q[t]) { to[nt++] = t; if (i / 8 == home && !q[t + f]) to[nt++] = t + f; }
            if (c > 0 && ((q[t - 1] && COL(q[t - 1]) != s) || t - 1 == b->ep)) to[nt++] = t - 1;
            if (c < 7 && ((q[t + 1] && COL(q[t + 1]) != s) || t + 1 == b->ep)) to[nt++] = t + 1;
            for (int j = 0; j < nt; j++) {
                if (to[j] / 8 == last) { ms[n++] = (Move){i, to[j], Q}; if (under) for (int u = N; u <= R; u++) ms[n++] = (Move){i, to[j], u}; }
                else ADD(to[j]);
            }
        } else if (k == N || k == K) {
            for (const uint8_t *t = k == N ? kn[i] : kg[i]; *t != 255; t++) if (!q[*t] || COL(q[*t]) != s) ADD(*t);
            if (k == K) {
                int bits = b->castle >> (s * 2), e = s ? 4 : 60;
                if ((bits & 3) && i == e && !attacked(b, e, !s)) {
                    if ((bits & 1) && !q[e + 1] && !q[e + 2] && q[e + 3] == R + o && !attacked(b, e + 1, !s)) ADD(e + 2);
                    if ((bits & 2) && !q[e - 1] && !q[e - 2] && !q[e - 3] && q[e - 4] == R + o && !attacked(b, e - 1, !s)) ADD(e - 2);
                }
            }
        } else for (int d = k == B ? 4 : 0; d < (k == R ? 4 : 8); d++) for (int j = 0; j < 8 && ray[i][d][j] != 255; j++) {
            int t = ray[i][d][j];
            if (!q[t]) { ADD(t); continue; }
            if (COL(q[t]) != s) ADD(t);
            break;
        }
    }
    int ks = b->king[s], check = attacked(b, ks, !s), m = 0;
    for (int i = 0; i < n; i++) {
        if (!check && ms[i].from != ks && !aligned[ks][ms[i].from] && !(ms[i].to == b->ep && KIND(q[ms[i].from]) == P)) { out[m++] = ms[i]; continue; }
        Board c = *b; play(&c, ms[i]);
        if (!attacked(&c, c.king[s], !s)) out[m++] = ms[i];
    }
    return m;
}

static uint64_t perft(const Board *b, int d) {
    Move m[256]; int n = gen(b, m, 1); if (d == 1) return n;
    uint64_t t = 0;
    for (int i = 0; i < n; i++) { Board c = *b; play(&c, m[i]); t += perft(&c, d - 1); }
    return t;
}
static void from_fen(Board *b, const char *f) {
    memset(b, 0, sizeof *b); int i = 0; b->ep = -1;
    for (; *f != ' '; f++) {
        if (*f == '/') continue;
        if (*f >= '1' && *f <= '8') { i += *f - '0'; continue; }
        const char *l = "PNBRQK"; int up = *f < 'a'; char u = up ? *f : *f - 32;
        int k = (int)(strchr(l, u) - l) + 1; b->sq[i] = k + (up ? 0 : 8); if (k == K) b->king[!up] = i; i++;
    }
    b->side = f[1] == 'b'; f += 3;
    for (; *f && *f != ' '; f++) b->castle |= *f == 'K' ? 1 : *f == 'Q' ? 2 : *f == 'k' ? 4 : *f == 'q' ? 8 : 0;
    if (f[0] && f[1] && f[1] != '-') b->ep = (f[1] - 'a') + 8 * ('8' - f[2]);
}

static int bare(const Board *b) {      /* king and at most one minor piece each way: a dead draw */
    int minor = 0;
    for (int i = 0; i < 64; i++) { int k = KIND(b->sq[i]); if (k == P || k == R || k == Q) return 0; if (k == N || k == B) minor++; }
    return minor <= 1;
}
static int material(const Board *b) { static const int v[8] = {0, 1, 3, 3, 5, 9, 0, 0}; int m = 0; for (int i = 0; i < 64; i++) if (b->sq[i]) m += COL(b->sq[i]) ? -v[KIND(b->sq[i])] : v[KIND(b->sq[i])]; return m; }

/* ---------------------------------------------------------------- network */
#define FEAT 773
#define PAD 772
#define H1 512
#define H2 128
#define POL 448
#define MAXON 36
#define MAXMV 128
typedef struct { float E[FEAT][H1], b1[H1], W[H2][H1], b2[H2], Pw[POL][H2], bp[POL], V[H2], bv; } Net;
#define NP (sizeof(Net) / sizeof(float))

static int encode(const Board *b, int16_t *x) {
    int n = 0, s = b->side;
    for (int i = 0; i < 64; i++) if (b->sq[i]) { int p = b->sq[i]; x[n++] = (COL(p) == s ? 0 : 384) + (KIND(p) - 1) * 64 + (s ? i ^ 56 : i); }
    int c = s ? (b->castle >> 2) | ((b->castle & 3) << 2) : b->castle;
    for (int i = 0; i < 4; i++) if (c >> i & 1) x[n++] = 768 + i;
    return n;
}
static void move_index(const Board *b, Move m, int16_t *f, int16_t *t) {
    int s = b->side ? 56 : 0; *f = m.from ^ s; *t = 64 + (KIND(b->sq[m.from]) - 1) * 64 + (m.to ^ s);
}
static float dot(const float *a, const float *b, int n) { float s = 0; for (int i = 0; i < n; i++) s += a[i] * b[i]; return s; }
static void body(const Net *w, const int16_t *x, int n, float *a1, float *a2) {
    memcpy(a1, w->b1, sizeof w->b1);
    for (int i = 0; i < n; i++) { const float *e = w->E[x[i]]; for (int j = 0; j < H1; j++) a1[j] += e[j]; }
    for (int j = 0; j < H1; j++) a1[j] = a1[j] > 0 ? a1[j] : 0;
    for (int k = 0; k < H2; k++) { float v = dot(w->W[k], a1, H1) + w->b2[k]; a2[k] = v > 0 ? v : 0; }
}

/* ------------------------------------------------------------- self-play */
typedef struct { int16_t x[MAXON], f[MAXMV], t[MAXMV]; float pi[MAXMV], z; uint8_t nx, nm, side; } Sample;
typedef struct { uint64_t s; } Rng;
static float uni(Rng *r) { return (sm(&r->s) >> 40) / 16777216.0f; }
static float gauss(Rng *r) { return sqrtf(-2 * logf(uni(r) + 1e-9f)) * cosf(6.2831853f * uni(r)); }
static float gam(Rng *r, float a) {           /* Marsaglia-Tsang, for Dirichlet noise */
    if (a < 1) return gam(r, a + 1) * powf(uni(r) + 1e-9f, 1 / a);
    float d = a - 1.0f / 3, c = 1 / sqrtf(9 * d);
    for (;;) { float x = gauss(r), v = 1 + c * x; if (v <= 0) continue; v = v * v * v; if (logf(uni(r) + 1e-9f) < 0.5f * x * x + d - d * v + d * logf(v)) return d * v; }
}

typedef struct { int first, n, visits; float value; int8_t end; } Node;       /* end: 0 open, 1 draw, 2 mated */
typedef struct { float p, w; int n, kid; Move m; } Edge;
#define MAXN 1024
typedef struct { Node node[MAXN]; Edge edge[MAXN * 48]; int nn, ne; uint64_t hist[600]; int nh; } Tree;

static int seen(const Tree *t, uint64_t h, int half) { for (int i = t->nh - 1, k = 0; i >= 0 && k <= half; i--, k++) if (t->hist[i] == h) return 1; return 0; }

static float expand(const Net *w, Tree *t, int id, const Board *b) {
    Node *nd = &t->node[id]; Move m[256]; int n = gen(b, m, 0);
    if (!n) { nd->end = attacked(b, b->king[b->side], !b->side) ? 2 : 1; return nd->end == 2 ? -1 : 0; }
    if (n > MAXMV) n = MAXMV;
    if (t->ne + n > MAXN * 48) { nd->end = 1; return 0; }
    int16_t x[MAXON]; float a1[H1], a2[H2], l[MAXMV], mx = -1e9f, sum = 0;
    body(w, x, encode(b, x), a1, a2);
    nd->first = t->ne; nd->n = n; t->ne += n;
    for (int i = 0; i < n; i++) { int16_t f, to; move_index(b, m[i], &f, &to); l[i] = dot(w->Pw[f], a2, H2) + w->bp[f] + dot(w->Pw[to], a2, H2) + w->bp[to]; if (l[i] > mx) mx = l[i]; }
    for (int i = 0; i < n; i++) sum += l[i] = expf(l[i] - mx);
    for (int i = 0; i < n; i++) t->edge[nd->first + i] = (Edge){l[i] / sum, 0, 0, -1, m[i]};
    return nd->value = tanhf(dot(w->V, a2, H2) + w->bv);
}

static void simulate(const Net *w, Tree *t, const Board *root, int sims) {
    for (int s = 0; s < sims; s++) {
        Board b = *root; int id = 0, path[200], np = 0, nh = t->nh; float v;
        for (;;) {
            Node *nd = &t->node[id];
            if (nd->end) { v = nd->end == 2 ? -1 : 0; break; }
            if (nd->n == 0) { v = expand(w, t, id, &b); break; }
            float best = -1e9f, sq = 1.6f * sqrtf(nd->visits + 1), fpu = nd->value - 0.2f; int bi = 0;
            Edge *e = &t->edge[nd->first];
            for (int i = 0; i < nd->n; i++) { float u = (e[i].n ? e[i].w / e[i].n : fpu) + sq * e[i].p / (1 + e[i].n); if (u > best) { best = u; bi = i; } }
            path[np++] = nd->first + bi;
            t->hist[t->nh++] = b.hash;
            play(&b, e[bi].m);
            if (e[bi].kid < 0) {
                if (t->nn >= MAXN) { v = 0; break; }
                e[bi].kid = t->nn; t->node[t->nn] = (Node){0};
                if (b.half >= 100 || seen(t, b.hash, b.half) || bare(&b)) t->node[t->nn].end = 1;
                t->nn++;
            }
            id = e[bi].kid;
            if (np >= 190) { v = 0; break; }
        }
        for (int i = np - 1; i >= 0; i--) { v = -v; t->edge[path[i]].w += v; t->edge[path[i]].n++; }
        id = 0;
        for (int i = 0; i < np; i++) { t->node[id].visits++; id = t->edge[path[i]].kid; if (id < 0) break; }
        t->nh = nh;
    }
}

static int SIMS = 96, MAXPLY = 160;
typedef struct { const Net *w; Rng r; int games; Sample *out; int n, cap, mate, draw, limit; long plies; } Job;

static void *worker(void *arg) {
    Job *j = arg; Tree *t = malloc(sizeof *t); Sample *g = malloc(sizeof *g * 200);
    for (int k = 0; k < j->games; k++) {
        Board b; start(&b); t->nh = 0; int ply = 0; float z = 0;
        for (;;) {
            t->nn = 1; t->ne = 0; t->node[0] = (Node){0};
            float rv = expand(j->w, t, 0, &b); (void)rv;
            Node *nd = &t->node[0]; Edge *e = &t->edge[nd->first];
            if (nd->end) { if (nd->end == 2) { z = b.side ? 1 : -1; j->mate++; } else j->draw++; break; }
            int rep = 0; for (int i = t->nh - 1; i >= 0; i--) rep += t->hist[i] == b.hash;
            if (rep >= 2 || b.half >= 100 || bare(&b)) { j->draw++; break; }
            if (ply >= MAXPLY) { z = 0.5f * tanhf(material(&b) / 8.0f); j->limit++; break; }
            float d[MAXMV], ds = 0, a = 10.0f / nd->n; if (a < 0.3f) a = 0.3f;
            for (int i = 0; i < nd->n; i++) ds += d[i] = gam(&j->r, a);
            for (int i = 0; i < nd->n; i++) e[i].p = 0.75f * e[i].p + 0.25f * d[i] / ds;
            simulate(j->w, t, &b, SIMS);
            Sample *s = &g[ply]; memset(s, 0, sizeof *s);
            s->nx = encode(&b, s->x); s->nm = nd->n; s->side = b.side;
            float tot = 0, ws = 0, sum = 0; for (int i = 0; i < nd->n; i++) { tot += e[i].n; ws += e[i].w; }
            float pw[MAXMV];
            for (int i = 0; i < nd->n; i++) { move_index(&b, e[i].m, &s->f[i], &s->t[i]); float p = s->pi[i] = e[i].n / tot; pw[i] = ply < 24 ? p : p * p * p * p; sum += pw[i]; }
            s->z = ws / tot;                                       /* the search's own opinion, mixed with the result below */
            float u = uni(&j->r) * sum; int c = 0; while (c < nd->n - 1 && (u -= pw[c]) > 0) c++;
            while (e[c].n == 0) c = (c + 1) % nd->n;
            t->hist[t->nh++] = b.hash; play(&b, e[c].m); ply++;
        }
        j->plies += ply;
        for (int i = 0; i < ply && j->n < j->cap; i++) { g[i].z = 0.7f * (g[i].side ? -z : z) + 0.3f * g[i].z; j->out[j->n++] = g[i]; }
    }
    free(t); free(g); return 0;
}

/* Two networks play each other, no noise, a little variety in the first eight plies. */
typedef struct { const Net *n[2]; Rng r; int games, sims, win, draw, loss; } Match;
static void *versus(void *arg) {
    Match *q = arg; Tree *t = malloc(sizeof *t);
    for (int k = 0; k < q->games; k++) {
        Board b; start(&b); t->nh = 0; int res = 0, first = k & 1;          /* first: who is White */
        for (int ply = 0; ply < 240; ply++) {
            const Net *w = q->n[(ply & 1) ^ first];
            t->nn = 1; t->ne = 0; t->node[0] = (Node){0}; expand(w, t, 0, &b);
            Node *nd = &t->node[0]; Edge *e = &t->edge[nd->first];
            if (nd->end) { if (nd->end == 2) res = ((ply & 1) ^ first) ? 1 : -1; break; }
            int rep = 0; for (int i = t->nh - 1; i >= 0; i--) rep += t->hist[i] == b.hash;
            if (rep >= 2 || b.half >= 100 || bare(&b)) break;
            simulate(w, t, &b, q->sims);
            int c = 0; for (int i = 1; i < nd->n; i++) if (e[i].n > e[c].n) c = i;
            if (ply < 8) { int tot = 0; for (int i = 0; i < nd->n; i++) tot += e[i].n; float u = uni(&q->r) * tot; c = 0; while (c < nd->n - 1 && (u -= e[c].n) > 0) c++; }
            t->hist[t->nh++] = b.hash; play(&b, e[c].m);
        }
        if (res > 0) q->win++; else if (res < 0) q->loss++; else q->draw++;
    }
    free(t); return 0;
}

/* -------------------------------------------------------------- training */
typedef struct { const Net *w; Net *g; const Sample *buf; int nbuf, count; Rng r; double lp, lv; } Grad;
static void *grad(void *arg) {
    Grad *q = arg; const Net *w = q->w; Net *g = q->g; memset(g, 0, sizeof *g); q->lp = q->lv = 0;
    for (int k = 0; k < q->count; k++) {
        const Sample *s = &q->buf[sm(&q->r.s) % q->nbuf]; int16_t x[MAXON], f[MAXMV], t[MAXMV]; int flip = uni(&q->r) < 0.5f;
        for (int i = 0; i < s->nx; i++) if (s->x[i] >= 768) flip = 0;            /* castling is not symmetric */
        for (int i = 0; i < s->nx; i++) x[i] = flip ? s->x[i] ^ 7 : s->x[i];
        for (int i = 0; i < s->nm; i++) { f[i] = flip ? s->f[i] ^ 7 : s->f[i]; t[i] = flip ? s->t[i] ^ 7 : s->t[i]; }
        float a1[H1], a2[H2], l[MAXMV], mx = -1e9f, sum = 0, d1[H1] = {0}, d2[H2] = {0};
        body(w, x, s->nx, a1, a2);
        for (int i = 0; i < s->nm; i++) { l[i] = dot(w->Pw[f[i]], a2, H2) + w->bp[f[i]] + dot(w->Pw[t[i]], a2, H2) + w->bp[t[i]]; if (l[i] > mx) mx = l[i]; }
        for (int i = 0; i < s->nm; i++) sum += l[i] = expf(l[i] - mx);
        for (int i = 0; i < s->nm; i++) {
            float p = l[i] / sum, d = p - s->pi[i]; q->lp -= s->pi[i] * logf(p + 1e-9f);
            const float *A = w->Pw[f[i]], *C = w->Pw[t[i]]; float *gA = g->Pw[f[i]], *gC = g->Pw[t[i]];
            for (int j = 0; j < H2; j++) { d2[j] += d * (A[j] + C[j]); gA[j] += d * a2[j]; gC[j] += d * a2[j]; }
            g->bp[f[i]] += d; g->bp[t[i]] += d;
        }
        float v = tanhf(dot(w->V, a2, H2) + w->bv), e = v - s->z, dv = 2 * e * (1 - v * v); q->lv += e * e;
        for (int j = 0; j < H2; j++) { d2[j] += dv * w->V[j]; g->V[j] += dv * a2[j]; if (a2[j] <= 0) d2[j] = 0; } g->bv += dv;
        for (int k2 = 0; k2 < H2; k2++) if (d2[k2] != 0) { float d = d2[k2]; const float *A = w->W[k2]; float *G = g->W[k2]; for (int j = 0; j < H1; j++) { d1[j] += d * A[j]; G[j] += d * a1[j]; } g->b2[k2] += d; }
        for (int j = 0; j < H1; j++) { if (a1[j] <= 0) d1[j] = 0; g->b1[j] += d1[j]; }
        for (int i = 0; i < s->nx; i++) { float *G = g->E[x[i]]; for (int j = 0; j < H1; j++) G[j] += d1[j]; }
    }
    return 0;
}

typedef struct { int round; long games, steps; Net w, m, v; } State;
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec * 1e-9; }
static void save(const char *dir, const char *name, const void *p, size_t n) {
    char a[512], b[512]; snprintf(a, 512, "%s/%s.tmp", dir, name); snprintf(b, 512, "%s/%s", dir, name);
    FILE *f = fopen(a, "wb"); if (!f || fwrite(p, 1, n, f) != n) { perror(a); exit(1); } fclose(f); rename(a, b);
}

int main(int c, char **v) {
    init_tables();
    if (c > 1 && !strcmp(v[1], "perft")) {
        struct { const char *f; int d; uint64_t n; } T[] = {
            {"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", 5, 4865609},
            {"r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 4, 4085603},
            {"8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 5, 674624},
            {"r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 4, 422333},
            {"rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 4, 2103487}};
        for (int i = 0; i < 5; i++) { Board b; from_fen(&b, T[i].f); uint64_t n = perft(&b, T[i].d); printf("%s %llu\n", n == T[i].n ? "ok " : "BAD", (unsigned long long)n); }
        return 0;
    }
    if (c > 6 && !strcmp(v[1], "match")) {
        Net *n = malloc(2 * sizeof *n); int T = atoi(v[6]), W = 0, D = 0, L = 0; Match M[16]; pthread_t th[16];
        for (int i = 0; i < 2; i++) { FILE *f = fopen(v[2 + i], "rb"); if (!f || fread(&n[i], sizeof *n, 1, f) != 1) { perror(v[2 + i]); return 1; } fclose(f); }
        for (int i = 0; i < T; i++) { M[i] = (Match){{&n[0], &n[1]}, {time(0) * 31 + i * 7919}, atoi(v[4]) / T, atoi(v[5]), 0, 0, 0}; pthread_create(&th[i], 0, versus, &M[i]); }
        for (int i = 0; i < T; i++) { pthread_join(th[i], 0); W += M[i].win; D += M[i].draw; L += M[i].loss; }
        printf("first network: won %d, drew %d, lost %d (%.1f%%)\n", W, D, L, 100.0 * (W + D / 2.0) / (W + D + L));
        return 0;
    }
    if (c < 5) { fprintf(stderr, "usage: selfplay perft | selfplay train DIR MINUTES THREADS\n"); return 1; }
    const char *dir = v[2]; double end = now() + atof(v[3]) * 60; int T = atoi(v[4]);
    State *S = calloc(1, sizeof *S); char path[512]; snprintf(path, 512, "%s/state.bin", dir);
    Rng r = {(uint64_t)time(0) * 1000003};
    FILE *f = fopen(path, "rb");
    if (f) { if (fread(S, sizeof *S, 1, f) != 1) return 1; fclose(f); }
    else {
        for (int i = 0; i < PAD; i++) for (int j = 0; j < H1; j++) S->w.E[i][j] = 0.05f * gauss(&r);
        for (int i = 0; i < H2; i++) for (int j = 0; j < H1; j++) S->w.W[i][j] = sqrtf(2.0f / H1) * gauss(&r);
        save(dir, "net_00000.bin", &S->w, sizeof S->w);
    }
    int cap = 700000, nbuf = 0, head = 0, per = 512 / T * T;
    Sample *buf = malloc((size_t)cap * sizeof *buf);
    Job J[16]; Grad G[16]; pthread_t th[16];
    for (int i = 0; i < T; i++) { J[i].out = malloc(sizeof(Sample) * 90000); J[i].cap = 90000; G[i].g = malloc(sizeof(Net)); }
    while (now() < end) {
        double t0 = now(); int mate = 0, draw = 0, limit = 0, fresh = 0, games = 512; long plies = 0;
        for (int i = 0; i < T; i++) { J[i].w = &S->w; J[i].r.s = sm(&r.s); J[i].games = games / T; J[i].n = J[i].mate = J[i].draw = J[i].limit = 0; J[i].plies = 0; pthread_create(&th[i], 0, worker, &J[i]); }
        for (int i = 0; i < T; i++) {
            pthread_join(th[i], 0); mate += J[i].mate; draw += J[i].draw; limit += J[i].limit; plies += J[i].plies; fresh += J[i].n;
            for (int k = 0; k < J[i].n; k++) { buf[head] = J[i].out[k]; head = (head + 1) % cap; if (nbuf < cap) nbuf++; }
        }
        double t1 = now(), lp = 0, lv = 0; int steps = fresh * 3 / per; if (steps < 1) steps = 1;
        float lr = S->steps < 40000 ? 1e-3f : S->steps < 120000 ? 5e-4f : 2e-4f;
        for (int st = 0; st < steps; st++) {
            for (int i = 0; i < T; i++) { G[i].w = &S->w; G[i].buf = buf; G[i].nbuf = nbuf; G[i].count = per / T; G[i].r.s = sm(&r.s); pthread_create(&th[i], 0, grad, &G[i]); }
            for (int i = 0; i < T; i++) { pthread_join(th[i], 0); lp += G[i].lp; lv += G[i].lv; }
            S->steps++;
            float c1 = 1 / (1 - powf(0.9f, S->steps)), c2 = 1 / (1 - powf(0.999f, S->steps)), *w = (float *)&S->w, *m = (float *)&S->m, *u = (float *)&S->v;
            for (int i = 1; i < T; i++) { float *a = (float *)G[0].g, *b = (float *)G[i].g; for (size_t k = 0; k < NP; k++) a[k] += b[k]; }
            float *g = (float *)G[0].g, inv = 1.0f / per;
            for (size_t k = 0; k < NP; k++) { float d = g[k] * inv + 1e-5f * w[k]; m[k] = 0.9f * m[k] + 0.1f * d; u[k] = 0.999f * u[k] + 0.001f * d * d; w[k] -= lr * m[k] * c1 / (sqrtf(u[k] * c2) + 1e-8f); }
            memset(S->w.E[PAD], 0, sizeof S->w.E[PAD]);
        }
        S->round++; S->games += games / T * T;
        if (S->round % 5 == 0) save(dir, "state.bin", S, sizeof *S);
        if (S->round % 20 == 0) { char nm[64]; snprintf(nm, 64, "net_%05d.bin", S->round); save(dir, nm, &S->w, sizeof S->w); }
        printf("round %d games %ld | mate %d draw %d limit %d | %.0f plies/game | policy %.3f value %.3f | play %.1fs train %.1fs\n", S->round, S->games, mate, draw, limit, (double)plies / games,
               lp / steps / per, lv / steps / per, t1 - t0, now() - t1); fflush(stdout);
    }
    save(dir, "state.bin", S, sizeof *S); char nm[64]; snprintf(nm, 64, "net_%05d.bin", S->round); save(dir, nm, &S->w, sizeof S->w);
    return 0;
}
