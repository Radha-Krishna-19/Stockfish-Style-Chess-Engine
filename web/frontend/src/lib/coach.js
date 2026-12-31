// The coach: Stockfish does the calculating here in the browser, the server (engine/coach.py)
// puts it into words. If Stockfish cannot run, the server's own engine takes over, only slower.
import { coachLook, coachReview, coachWords } from './api'
import { Missing, Stockfish } from './engine'

const brain = new Stockfish()
const cache = new Map()
const key = (fen, moves) => `${fen || ''}|${moves.join(' ')}`
const keep = (k, t, lines) => { cache.delete(k); cache.set(k, { ...t, asked: lines }); if (cache.size > 60) cache.delete(cache.keys().next().value) }
export const wake = () => { brain.boot().catch(() => {}) }

/** Think about a position, or reuse what is known about it. */
export async function think({ fen, moves = [], ms = 300, lines = 1, signal, onInfo }) {
  const k = key(fen, moves), hit = cache.get(k)
  if (hit && hit.asked >= lines && (hit.ms >= ms * 0.95 || !hit.lines.length)) { onInfo?.(hit); return hit }
  const out = await brain.search({ fen, moves, ms, lines, signal, onInfo, onCut: (t) => { if (t.depth >= 12) keep(k, t, lines) } })
  keep(k, out, lines)
  return out
}
// good enough to compare a move against, even if you moved before the search was finished
const known = (o) => { const hit = cache.get(key(o.fen, o.moves)); return hit?.depth >= 12 && hit.lines.length ? hit : think({ ms: 250, ...o }) }
const send = (t) => (t?.lines.length ? { depth: t.depth, lines: t.lines.map(({ uci, score, pv }) => ({ uci, score, pv: pv.slice(0, 12) })) } : null)
const orOurs = (job, ours) => job.catch((e) => { if (e instanceof Missing) return ours(); throw e })

/** Review the last move of `moves`. */
export const judge = ({ fen, moves, opening, mine = true, rating, ms = 220, onInfo }, signal) => orOurs((async () => {
  const was = { fen, moves: moves.slice(0, -1) }
  let before = await known({ ...was, signal })
  // the best move is only "great" if nothing else was close, so look at the second best too
  if (before.asked < 2 && before.lines[0]?.uci === moves.at(-1)) before = await think({ ...was, ms: 250, lines: 2, signal })
  const now = await think({ fen, moves, ms, signal, onInfo })
  return (await coachWords({ fen, moves, opening, mine, rating, before: send(before), now: send(now) }, signal)).review
})(), () => coachReview({ fen, moves, opening, movetime_ms: 600 }, signal))

const passed = (fen) => { const f = fen.split(' '); return [f[0], f[1] === 'w' ? 'b' : 'w', f[2], '-', ...f.slice(4)].join(' ') }

/** Look at the position while you think. Calls onLook early, and again if a longer look changes its mind. */
export const study = ({ moves, opening, rating, here, inCheck, reviewLast, onInfo, onLook, onReview }, signal) => orOurs((async () => {
  const ask = { moves, opening, rating, look: true }
  const now = await think({ moves, ms: 350, lines: 3, signal, onInfo })
  const threat = inCheck ? null : send(await think({ fen: passed(here), ms: 120, signal }))?.lines[0]
  const before = reviewLast ? send(await known({ moves: moves.slice(0, -1), signal })) : null
  const first = await coachWords({ ...ask, now: send(now), threat, before, mine: false }, signal)
  if (first.review) onReview(first.review)
  onLook(first.look)
  const deep = await think({ moves, ms: 2000, lines: 3, signal, onInfo })
  const best = deep.lines[0], was = now.lines[0]
  if (best && (best.uci !== was.uci || Math.abs(best.score - was.score) > 60)) onLook((await coachWords({ ...ask, now: send(deep), threat }, signal)).look)
})(), async () => { onLook(await coachLook({ moves, opening, movetime_ms: 1500 }, signal)) })

const pct = (p) => (p < 0.01 ? 'Fewer than 1%' : `About ${Math.round(p * 100)}%`)
/** How people of one rating handle this position, when that is worth knowing. */
export function peopleSay(row) {
  const p = row?.people
  if (!p || !row.best || row.label === 'book') return null
  if (row.uci === row.best) return p.played < 0.2 ? `${pct(p.played)} of ${p.rating} players find this.` : null
  if (!['inaccuracy', 'mistake', 'miss', 'blunder'].includes(row.label)) return null
  if (p.played >= 0.2) return `A common slip: ${pct(p.played).toLowerCase()} of ${p.rating} players do the same.`
  return p.best >= 0.05 ? `${pct(p.best)} of ${p.rating} players find ${row.best_san}.` : `Hard to see: ${pct(p.best).toLowerCase()} of ${p.rating} players find ${row.best_san}.`
}
