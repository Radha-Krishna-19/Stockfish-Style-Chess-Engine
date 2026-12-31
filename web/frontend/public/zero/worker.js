// Runs Zero's search. Messages in: {no, moves, ms, gen, vary}. Out: {no, move, value, considered, sims}.
let ready, loaded
const start = () => (ready ||= WebAssembly.instantiateStreaming(fetch('/zero/zero.wasm'), { wasi_snapshot_preview1: new Proxy({}, { get: () => () => 0 }) }).then(({ instance }) => { const z = instance.exports; z._initialize?.(); return z }))
async function weights(z, gen) {
  if (loaded === gen) return
  const r = await fetch('/api/zero/weights' + (gen === null ? '' : '?gen=' + gen))
  if (!r.ok) throw new Error('Zero has no trained version yet.')
  const w = new Float32Array(await r.arrayBuffer())
  if (w.length !== z.weight_count()) throw new Error('This version of Zero has a different network.')
  new Float32Array(z.memory.buffer, z.weights(), w.length).set(w)
  loaded = gen
}
const sq = (s) => (8 - s[1]) * 8 + s.charCodeAt(0) - 97, name = (i) => String.fromCharCode(97 + (i % 8)) + (8 - (i >> 3))
const PROMO = { n: 2, b: 3, r: 4, q: 5 }

onmessage = async ({ data: { no, moves, ms, gen, vary } }) => {
  try {
    const z = await start()
    await weights(z, gen)
    z.reset()
    for (const m of moves) z.move(sq(m), sq(m.slice(2)), PROMO[m[4]?.toLowerCase()] || 0)
    const n = z.begin(), end = performance.now() + ms
    let sims = 0
    while (n > 1 && performance.now() < end) { const d = z.think(256); if (d < 0) break; sims = d }
    if (n === 1) z.think(2)
    const all = Array.from({ length: n }, (_, i) => { const m = z.move_at(i), p = m >> 12; return { uci: name(m & 63) + name((m >> 6) & 63) + (p ? 'q' : ''), n: z.visits(i), value: z.value(i) } }).sort((a, b) => b.n - a.n)
    const total = all.reduce((s, m) => s + m.n, 0) || 1
    let pick = all[0]
    if (vary) {                 // early on, choose among the good moves so games differ
      const good = all.filter((m) => m.n > all[0].n * 0.25 && m.value > all[0].value - 0.08)
      let at = Math.random() * good.reduce((s, m) => s + m.n, 0)
      pick = good.find((m) => (at -= m.n) <= 0) || pick
    }
    postMessage({ no, move: pick.uci, value: pick.value, sims, doubt: Math.min(1, 1.6 * (1 - pick.n / total)), considered: all.slice(0, 3).filter((m) => m.n).map((m) => ({ uci: m.uci, share: m.n / total })) })
  } catch (e) { postMessage({ no, error: e.message }) }
}
