// Zero in this browser: its network and tree search (zero/fast/play.c) as WebAssembly, in a worker.
let worker, jobs = {}, no = 0
const boot = () => {
  if (worker) return worker
  worker = new Worker('/zero/worker.js')
  worker.onmessage = ({ data }) => { const j = jobs[data.no]; delete jobs[data.no]; if (data.error) j?.fail(new Error(data.error)); else j?.ok(data) }
  worker.onerror = () => { const all = Object.values(jobs); jobs = {}; worker = null; all.forEach((j) => j.fail(new Error('Zero could not start in this browser.'))) }
  return worker
}
/** {move, value, considered: [{uci, share}], sims}. value is for the side to move, -1 to 1. */
export function zeroThink({ moves, ms = 900, gen = null, vary = false }, signal) {
  return new Promise((ok, fail) => {
    const id = ++no
    signal?.addEventListener('abort', () => { delete jobs[id]; fail(new DOMException('Stopped', 'AbortError')) }, { once: true })
    jobs[id] = { ok, fail }
    boot().postMessage({ no: id, moves, ms, gen, vary })
  })
}
