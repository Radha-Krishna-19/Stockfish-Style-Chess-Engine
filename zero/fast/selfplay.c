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
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include "core.h"

/* ------------------------------------------------------------- self-play */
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
