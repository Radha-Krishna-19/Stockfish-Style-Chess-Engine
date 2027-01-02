// The coach: Stockfish does the calculating here in the browser, the server (engine/coach.py)
// puts it into words. If Stockfish cannot run, the server's own engine takes over, only slower.
import { coachExplain, coachLook, coachReview, coachWords, maiaReplies } from './api'
import { Missing, Stockfish } from './engine'
import { forWin } from './opponents'
import { bestTrap, candidates, cost, weighReplies } from './people'
import { winChance } from './review'

const brain = new Stockfish()
const cache = new Map()
const key = (fen, moves) => `${fen || ''}|${moves.join(' ')}`
const keep = (k, t, lines) => { cache.delete(k); cache.set(k, { ...t, asked: lines }); if (cache.size > 60) cache.delete(cache.keys().next().value) }
const scout = new Stockfish()            // a second one, only for hints, so nothing else can hold them up
const liner = new Stockfish()            // a third, for the engine lines in Game Review
export const thinkLines = (moves, ms, signal) => liner.search({ moves, ms, lines: 3, signal })
export const wake = () => { brain.boot().catch(() => {}); scout.boot().catch(() => {}) }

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
  const body = { fen, moves, opening, mine, rating, before: send(before), now: send(now) }, row = (await coachWords(body, signal)).review
  return row.ask ? (await coachWords({ ...body, replies: await answers(brain, { fen, moves }, row.ask, signal) }, signal)).review : row
})(), () => coachReview({ fen, moves, opening, movetime_ms: 600 }, signal))

// how good is each answer people would give to this move? That decides whether the move was a tricky one
const answers = async (engine, pos, only, signal) => send(await engine.search({ ...pos, only, lines: only.length, nodes: 25000 * only.length, signal }))
const passed = (fen) => { const f = fen.split(' '); return [f[0], f[1] === 'w' ? 'b' : 'w', f[2], '-', ...f.slice(4)].join(' ') }

// the same lines with the best winning try first, so a hint never steers you into a draw you need not take
export const toWin = (t) => { if (!t.lines.length) return t; const best = forWin(t.lines); return { ...t, lines: [best, ...t.lines.filter((l) => l !== best)] } }
/** Look at the position while you think. Calls onLook early, and again if a longer look changes its mind. */
export const study = ({ moves, opening, rating, here, inCheck, reviewLast, onInfo, onLook, onReview }, signal) => orOurs((async () => {
  const ask = { moves, opening, rating, look: true }
  const now = toWin(await think({ moves, ms: 350, lines: 4, signal, onInfo }))
  const threat = inCheck ? null : send(await think({ fen: passed(here), ms: 120, signal }))?.lines[0]
  const before = reviewLast ? send(await known({ moves: moves.slice(0, -1), signal })) : null
  const first = await coachWords({ ...ask, now: send(now), threat, before, mine: false }, signal)
  if (first.review) onReview(first.review)
  onLook(first.look)
  const deep = toWin(await think({ moves, ms: 2000, lines: 4, signal, onInfo }))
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

/** Look for the best move from the moment it is your turn: a good answer almost at once, a better one the longer you think. */
export const scoutBest = (moves, onBest, signal) => {
  const report = (t) => { if (t.depth >= 8 && t.lines.length && !signal.aborted) onBest({ uci: toWin(t).lines[0].uci, depth: t.depth }) }
  return scout.search({ moves, ms: 8000, lines: 3, signal, onInfo: report }).then(report)
}

/** Stockfish on one position, for playing endings out. `only` limits the moves. */
export const consult = ({ fen, moves = [], only, lines = 1, ms = 500 }, signal) => scout.search({ fen, moves, only, lines, ms, signal })

/** The best move and every move that is just as good. Often there are two or three, and a coach should say so. */
export const equals = (lines = []) => lines.filter((l) => lines[0].score - l.score <= 25).map((l) => l.uci)

const told = new Map()
/** Why the last move got its label, with the lines that prove it. deep: think longer, for the lesson itself. Uses the second engine, so the review itself is not held up. */
export async function explainMove({ moves, here, check, over, tricky = false, rating = 1500, deep = false }, signal) {
  const k = key(null, moves) + (tricky ? '?' : '') + (deep ? '!' : '')
  if (told.has(k)) return told.get(k)
  const ask = async (job) => send(await scout.search({ signal, ...job }))
  const before = await ask({ moves: moves.slice(0, -1), ms: deep ? 1500 : 420, lines: deep ? 5 : 3 })
  const now = over ? null : await ask({ moves, ms: deep ? 500 : 280, lines: deep ? 3 : 1 })
  const threat = over || check ? null : (await ask({ fen: passed(here), ms: 120 }))?.lines[0] || null
  const body = { moves, before, now, threat, rating, tricky }
  let out = await coachExplain(body, signal)
  if (out.row.ask) { body.replies = await answers(scout, { moves }, out.row.ask, signal); out = await coachExplain(body, signal) }
  if (out.want) out = await coachExplain({ ...body, taken: await ask({ moves: [...moves, out.want], ms: 300 }) }, signal)
  out = { ...out, equal: equals(before?.lines), answers: equals(now?.lines) }
  told.set(k, out)
  return out
}

const asked = new Map()
/** The best trap against people of a rating, or null: {uci, wrong, cost, replies, after}. `after` is the reply nearly
 * everybody makes and your next move, when that is where they go wrong. */
export async function trapFor({ moves, rating }, signal) {
  const k = `${key(null, moves)}|${rating}`
  if (asked.has(k)) return asked.get(k)
  const root = await liner.search({ moves, nodes: 700000, lines: 10, signal }), top = root.lines[0]
  if (!top) return null
  const picks = candidates(root.lines.filter((l, i, all) => all.findIndex((x) => x.uci === l.uci) === i)), look = async (tries) => (await maiaReplies({ moves, rating, tries }, signal)).replies
  const answers = await look(picks.map((l) => [l.uci]))
  // their good answer is always searched too, or a move nobody can answer would look harmless
  const judgeReplies = async (extra, replies, good) => {
    const only = [...new Set([...replies.map(([u]) => u), good].filter(Boolean))]
    return weighReplies(replies, (await liner.search({ moves: [...moves, ...extra], only, lines: only.length, nodes: 30000 * only.length, signal })).lines)
  }
  const tries = []
  for (const [i, l] of picks.entries()) {
    const mate = l.score > 90000, base = { uci: l.uci, mate, cost: cost(top.score, l.score), score: l.score }
    if (mate || !answers[i].length) { tries.push({ ...base, value: winChance(l.score), wrong: 0, replies: answers[i].map(([uci, san, p]) => ({ uci, san, p })) }); continue }
    let r = { ...base, ...(await judgeReplies([l.uci], answers[i], l.pv[1])) }
    // when nearly everybody answers the same, the test comes one move later
    const same = r.replies[0]
    if (same?.p >= 0.7 && !same.wrong) {
      const mine = (await liner.search({ moves: [...moves, l.uci, same.uci], nodes: 200000, signal })).lines[0]
      const next = mine && (await look([[l.uci, same.uci, mine.uci]]))[0]
      if (next?.length) { const deep = await judgeReplies([l.uci, same.uci, mine.uci], next, mine.pv[1]); r = { ...r, value: same.p * deep.value + (1 - same.p) * r.value, wrong: r.wrong + same.p * deep.wrong, replies: deep.replies, after: [same.uci, mine.uci] } }
    }
    tries.push(r)
  }
  const out = bestTrap(tries)
  asked.set(k, out); if (asked.size > 60) asked.delete(asked.keys().next().value)
  return out
}

/** A line worth seeing from one of your own positions: as long as one move is clearly best, the line goes on. Null if it is
 * over too soon. {moves}: yours first, ending with a move of yours. */
export async function lineFrom(fen, want, signal) {
  const moves = []
  for (let i = 0; i < want; i++) {
    const t = await scout.search({ fen, moves, ms: 260, lines: 2, signal }), [a, b] = t.lines
    if (!a || a.score < 150 || (b && a.score - b.score < 130)) break
    moves.push(a.uci)
    if (a.score >= 99998 || !a.pv[1] || i === want - 1) break
    moves.push(a.pv[1])
  }
  if (moves.length % 2 === 0) moves.pop()
  return moves.length >= 3 ? moves : null
}
