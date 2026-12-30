// Everyone you can play, and how to ask each of them for a move.
import { botMove, maiaMove, zeroMove } from './api'
import { Missing, Stockfish } from './engine'

// Maia says which moves a person of a rating would consider, and how often. On its own it plays
// near 1100 strength whatever the network, because one bad blunder decides a game. So:
// - below 1100 it plays more erratically still (`loose`, measured over 200 games each);
// - above 1100 Stockfish glances at the considered moves, and the more a move loses, the less
//   likely it is played. `care` is the loss, in centipawns, that makes a move about a third as
//   likely. It was fitted to matches against Stockfish at set ratings, see maia/README.md.
const LOOSE = { 600: 2.4, 800: 1.8, 900: 1.4 }
const care = (r) => (r <= 1100 ? null : 740 * Math.exp((1348 - r) / 441))
const WHO = {
  600: ['Milo', 'I just learned how the horse moves!'], 800: ['Asha', 'Go easy on me.'], 900: ['Theo', 'I attack first and think later.'],
  1100: ['Nina', 'Careful, I know a few tricks.'], 1200: ['Kabir', 'Let’s make it messy.'], 1300: ['Elena', 'Leave a piece hanging. I dare you.'],
  1400: ['Omar', 'I always have a plan. Sometimes two.'], 1500: ['Mira', 'Small mistakes add up.'], 1600: ['Jonas', 'I’ve seen this opening before.'],
  1700: ['Leela', 'You’ll have to earn it.'], 1800: ['Viktor', 'I don’t give pieces away.'], 1900: ['Ingrid', 'I’m happy to win slowly.'],
  2100: ['Dev', 'Show me something new.'], 2300: ['Sofia', 'Play well. I will.'],
}
export const PEOPLE = Object.keys(WHO).map(Number).map((r) => ({
  id: `maia-${r}`, name: WHO[r][0], rating: r, says: WHO[r][1], img: `/faces/${WHO[r][0].toLowerCase()}.svg`, net: Math.min(1900, Math.max(1100, r)), loose: LOOSE[r] || 1, care: care(r) }))
export const MACHINES = [[2500, 'Grandmaster strength.'], [2800, 'World champion strength.'], [0, 'Nobody beats me.']]
  .map(([r, says]) => ({ id: `sf-${r || 'max'}`, name: 'Stockfish', rating: r || null, tag: r ? String(r) : 'Max', elo: r, face: 'K', says }))
export const ZERO = { id: 'zero', name: 'Zero', face: 'Q', says: 'Nobody taught me. I worked it out.' }
export const GROUPS = [['Beginner', PEOPLE.slice(0, 3)], ['Intermediate', PEOPLE.slice(3, 8)], ['Advanced', PEOPLE.slice(8, 12)], ['Master', PEOPLE.slice(12)], ['Engines', MACHINES]]
const cap = (s) => s[0].toUpperCase() + s.slice(1)
export const find = (id, ours = []) => [...PEOPLE, ...MACHINES, ZERO, ...ours].find((o) => o.id === id) || { id, name: cap(id) }
export const kindOf = (id) => (id.startsWith('maia-') ? 'people' : id.startsWith('sf-') ? 'machines' : 'ours')
// whose choices to compare yours with: people like your opponent, or an average club player
export const peerRating = (o) => Math.min(1900, Math.max(1100, o.rating || 1500))

let machine
const helper = () => (machine ||= new Stockfish())

/** Weigh each considered move by what it loses, then draw one. */
export function weigh(considered, lines, limit, rnd = Math.random()) {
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
  if (o.id === 'zero') return zeroMove({ moves, sims: 1600, vary: true, ...lesson }, signal)
  if (kindOf(o.id) === 'ours') return botMove({ moves, bot: o.id, recent, ...lesson, movetime_ms: left && Math.round(Math.max(100, Math.min(5000, left * 40))), review: false }, signal)
  // Stockfish always opens the same way, so the first moves are chosen as a strong person would
  if (lesson.opening || moves.length < 10) {
    const r = await maiaMove({ moves, rating: 1900, loose: 0.8, ...lesson }, signal)
    if (moves.length < 10 || r.options?.length) return r
  }
  const r = await helper().search({ moves, ms: left ? Math.min(1000, left * 25) : o.elo ? 400 : 1200, signal, options: { UCI_LimitStrength: Boolean(o.elo), ...(o.elo ? { UCI_Elo: o.elo } : {}) } })
  return { move: r.best, doubt: 0.4 }
}

/** How long a person would take, in ms: at once when it is obvious, longer when it is not. */
export function pause({ pace, doubt = 0.3, ply, left }, rnd = Math.random()) {
  if (pace === 'fast') return 250
  const ms = ply < 10 || doubt < 0.12 ? 500 + rnd * 500 : 600 + doubt * 3200 * (0.5 + rnd)
  return left ? Math.min(ms, left * 30) : ms
}
