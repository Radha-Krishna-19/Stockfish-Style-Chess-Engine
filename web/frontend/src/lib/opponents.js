// One opponent, set by rating. Up to 2400 it plays like a person of that rating, above that it is Stockfish.
import { botMove, maiaMove, zeroMove } from './api'
import { Missing, Stockfish } from './engine'
import { zeroThink } from './zero'

// Maia says which moves a person of a rating would consider, and how often. On its own it plays
// near 1100 strength whatever the network, because one bad blunder decides a game. So:
// - below 1100 it plays more erratically still (`loose`, measured over 200 games each);
// - above 1100 Stockfish glances at the considered moves, and the more a move loses, the less
//   likely it is played. `care` is the loss, in centipawns, that makes a move about a third as
//   likely. It was fitted to matches against Stockfish at set ratings, see maia/README.md.
const LOOSE = [[400, 3.2], [600, 2.4], [800, 1.8], [900, 1.4], [1100, 1]]
const loose = (r) => {
  const i = LOOSE.findIndex(([x]) => x >= r)
  if (i < 0) return 1
  if (!i) return LOOSE[0][1]
  const [[a, u], [b, v]] = [LOOSE[i - 1], LOOSE[i]]
  return u + ((v - u) * (r - a)) / (b - a)
}
const care = (r) => (r <= 1100 ? null : 740 * Math.exp((1348 - r) / 441))
export const MIN = 400, MAX = 3200, STEP = 50, PERSON = 2400      // MAX is Stockfish with nothing held back
const FACE = [[900, 'P'], [1300, 'N'], [1700, 'B'], [2100, 'R'], [2700, 'Q'], [Infinity, 'K']]
const LEVEL = [[700, 'Just learned the rules'], [1000, 'Beginner'], [1400, 'Casual player'], [1800, 'Club player'], [2100, 'Strong club player'], [2401, 'Master'], [2700, 'Grandmaster'], [MAX, 'World champion'], [Infinity, 'Full strength']]
const upTo = (table, r) => table.find(([x]) => r < x)[1]

/** The opponent at a rating. */
export function rated(r) {
  const base = { id: `elo-${r}`, face: upTo(FACE, r), level: upTo(LEVEL, r) }
  if (r <= PERSON) return { ...base, name: 'Maia', rating: r, net: Math.round(Math.min(1900, Math.max(1100, r)) / 100) * 100, loose: loose(r), care: care(r) }
  return { ...base, name: 'Stockfish', rating: r < MAX ? r : null, tag: r < MAX ? String(r) : 'Max', elo: r < MAX ? r : 0 }
}
export const ZERO = { id: 'zero', name: 'Zero', face: 'Q', level: 'Taught itself by playing itself' }
export const OWN = { id: 'professor', name: 'My engine', face: 'K', level: 'The Python engine in this project' }
const cap = (s) => s[0].toUpperCase() + s.slice(1)
/** Also understands the ids in older saved games: maia-1500, sf-2500, sf-max. */
export function find(id) {
  const m = /^(elo|maia|sf)-(\d+|max)$/.exec(id)
  return m ? rated(m[2] === 'max' ? MAX : Number(m[2])) : id === 'zero' ? ZERO : id === 'professor' ? OWN : { id, name: cap(id), face: 'K' }
}
// whose choices to compare yours with: people like your opponent, or an average club player
export const peerRating = (o) => Math.min(1900, Math.max(1100, o.rating || 1500))

let machine
const helper = () => (machine ||= new Stockfish())

// ---- playing for the win: a dead draw is refused while anything playable is left. Nothing more:
// choosing "livelier" but slightly worse moves was tried, and cost far more games than it won.
export const dead = (l) => (l.wdl ? l.wdl[1] >= 990 : l.score === 0)
const REFUSE = 30                 // centipawns behind, at most, to keep the game going
/** The best line, or if that is a dead draw the best one that keeps the game alive. */
export function forWin(lines) {
  const top = lines.reduce((a, b) => (b.score > a.score ? b : a))
  if (!dead(top)) return top
  const alive = lines.filter((l) => !dead(l) && l.score >= -REFUSE)
  return alive.length ? alive.reduce((a, b) => (b.score > a.score ? b : a)) : top
}

/** Weigh each considered move by what it loses, then draw one. */
export function weigh(considered, all, limit, rnd = Math.random()) {
  const alive = Math.max(...all.filter((l) => !dead(l)).map((l) => l.score))
  const lines = alive > -REFUSE ? all.map((l) => (dead(l) ? { ...l, score: l.score - 150 } : l)) : all
  const score = Object.fromEntries(lines.map((l) => [l.uci, l.score])), best = Math.max(...lines.map((l) => l.score))
  const w = considered.map(([u, p]) => p * Math.exp(-Math.min(1500, best - (score[u] ?? best - 500)) / limit))
  let at = rnd * w.reduce((a, b) => a + b, 0)
  return considered[Math.max(0, w.findIndex((x) => (at -= x) <= 0))][0]
}

async function person(o, moves, lesson, signal) {
  const r = await maiaMove({ moves, rating: o.net, loose: moves.length < 12 ? Math.max(0.9, o.loose) : o.loose, ...lesson }, signal)
  if (!o.care || !(r.considered?.length > 1)) return r
  try {
    const only = r.considered.map(([u]) => u)
    const t = await helper().search({ moves, nodes: 40000, lines: only.length, only, signal, options: { UCI_LimitStrength: false } })
    return t.lines.length ? { ...r, move: weigh(r.considered, t.lines, o.care) } : r
  } catch (e) { if (e instanceof Missing) return r; throw e }
}
/** {move, doubt, options}. `lesson` is {} or {opening, variations, met}. */
export async function reply(o, { moves, recent, lesson, left }, signal) {
  if (o.net) return person(o, moves, lesson, signal)
  if (o.id === 'zero' && !lesson.opening) {
    try { return await zeroThink({ moves, ms: left ? Math.min(900, left * 25) : 900, vary: moves.length < 12 }, signal) } catch (e) { if (e.name === 'AbortError') throw e }
  }
  if (o.id === 'zero') return zeroMove({ moves, sims: 1600, vary: true, ...lesson }, signal)
  if (o.id !== 'zero' && !/^elo-/.test(o.id)) return botMove({ moves, bot: o.id, recent, ...lesson, movetime_ms: left && Math.round(Math.max(100, Math.min(5000, left * 40))), review: false }, signal)
  // Stockfish always opens the same way, so the first moves are chosen as a strong person would
  if (lesson.opening || moves.length < 10) {
    const r = await maiaMove({ moves, rating: 1900, loose: 0.8, ...lesson }, signal)
    if (moves.length < 10 || r.options?.length || (lesson.people && moves.length < 20)) return r
  }
  const job = { moves, ms: left ? Math.min(1000, left * 25) : o.elo ? 300 : 900, signal, options: { UCI_LimitStrength: Boolean(o.elo), ...(o.elo ? { UCI_Elo: o.elo } : {}) } }
  const r = await helper().search(job), own = r.lines.find((l) => l.uci === r.best)
  let move = r.best
  // only a dead draw is looked at again, so every other move gets the engine's whole time
  if (own && dead(own) && own.score > -REFUSE) {
    const t = await helper().search({ ...job, lines: 4, options: { UCI_LimitStrength: false } })
    if (t.lines.length) move = forWin(t.lines).uci
  }
  return { move, doubt: 0.4 }
}

/** Check a few moves at full strength. */
export const verify = (moves, only, signal) => helper().search({ moves, nodes: 60000, lines: only.length, only, signal, options: { UCI_LimitStrength: false } })

/** A short, natural pause for games without a clock, in ms (with a clock: thinkTime in clock.js): a second for the obvious, a few for a real choice, now and then a long think. */
export function pause({ pace, doubt = 0.3, ply, easy = false, lesson = false }, rnd = Math.random()) {
  if (pace === 'fast') return 150
  if (lesson) return 500 + rnd * 400
  const ms = easy ? 700 + rnd * 800
    : ply < 8 ? 900 + rnd * 1300
      : 1400 + (rnd * rnd * 4200 + (rnd > 0.92 ? 2500 : 0)) * (0.5 + doubt)
  return Math.min(ms, 9000)
}
/** A move nobody thinks about: the only one, or taking straight back. */
export const obvious = (moves, legal, fens, move) => {
  const n = moves.length, sq = move.slice(2, 4), count = (f) => f.split(' ')[0].replace(/[^a-z]/gi, '').length
  return legal.length === 1 || (n > 1 && moves[n - 1].slice(2, 4) === sq && count(fens[n]) < count(fens[n - 1]))
}
