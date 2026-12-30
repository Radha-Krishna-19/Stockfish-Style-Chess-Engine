// Everyone you can play, and how to ask each of them for a move.
import { botMove, maiaMove, zeroMove } from './api'
import { Stockfish } from './engine'

// Below 1100 there is no network, so the 1100 one plays more erratically. Those three ratings
// were measured: 300 games each against the plain 1100 network.
const LOOSE = { 600: 2.4, 800: 1.8, 900: 1.4 }
// Above it, the networks copy human slips so well that they end up close in strength. Settling
// more often on the favourite move spreads them out: 1900 then beats 1100 by some 300 points.
const loose = (r) => LOOSE[r] || 1 - ((r - 1100) / 800) * 0.7
const PEOPLE_NOTE = {
  600: 'Knows the rules. Leaves pieces hanging most games.', 800: 'Sees simple captures, misses most threats.', 900: 'Develops, attacks, then forgets a piece.',
  1100: 'Plays real openings, falls for two-move tricks.', 1200: 'Likes to attack early. Endgames are shaky.', 1300: 'Punishes hanging pieces most of the time.',
  1400: 'Has a plan. Loses the thread in complicated positions.', 1500: 'A solid club beginner. Your mistakes start to cost.', 1600: 'Knows openings well and spots common tactics.',
  1700: 'Rarely blunders outright. You need to outplay it.', 1800: 'Strong club player. Punishes loose moves.', 1900: 'The strongest of the human-like players.',
}
export const PEOPLE = [600, 800, 900, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900].map((r) => ({
  id: `maia-${r}`, name: 'Maia', rating: r, short: String(r), net: Math.max(1100, r), loose: loose(r), blurb: PEOPLE_NOTE[r] }))
export const MACHINES = [[2200, 'Plays like a master, with machine-made slips.'], [2500, 'Grandmaster strength.'], [2800, 'World champion strength.'], [0, 'Full strength. Nobody beats this.']]
  .map(([r, blurb]) => ({ id: `sf-${r || 'max'}`, name: 'Stockfish', rating: r || null, short: r ? String(r) : 'Max', elo: r, blurb }))
export const ZERO = { id: 'zero', name: 'Zero', short: 'Zero', blurb: 'Taught itself from the rules alone, by playing itself. You can train it further.' }
const cap = (s) => s[0].toUpperCase() + s.slice(1)
export const find = (id, ours = []) => [...PEOPLE, ...MACHINES, ZERO, ...ours].find((o) => o.id === id) || { id, name: cap(id), short: cap(id) }
export const kindOf = (id) => (id.startsWith('maia-') ? 'people' : id.startsWith('sf-') ? 'machines' : 'ours')
// whose choices to compare yours with: people like your opponent, or an average club player
export const peerRating = (o) => Math.min(1900, Math.max(1100, o.rating || 1500))

let machine
/** {move, doubt, options}. `lesson` is {} or {opening, variations, met}. */
export async function reply(o, { moves, recent, lesson, left }, signal) {
  if (o.net) return maiaMove({ moves, rating: o.net, loose: moves.length < 12 ? Math.max(0.9, o.loose) : o.loose, ...lesson }, signal)
  if (o.id === 'zero') return zeroMove({ moves, sims: 1600, vary: true, ...lesson }, signal)
  if (kindOf(o.id) === 'ours') return botMove({ moves, bot: o.id, recent, ...lesson, movetime_ms: left && Math.round(Math.max(100, Math.min(5000, left * 40))), review: false }, signal)
  // Stockfish always opens the same way, so the first moves are chosen as a strong person would
  if (lesson.opening || moves.length < 10) {
    const r = await maiaMove({ moves, rating: 1900, loose: 0.8, ...lesson }, signal)
    if (moves.length < 10 || r.options?.length) return r
  }
  machine ||= new Stockfish()
  const r = await machine.search({ moves, ms: left ? Math.min(1000, left * 25) : o.elo ? 400 : 1200, signal, options: { UCI_LimitStrength: Boolean(o.elo), ...(o.elo ? { UCI_Elo: o.elo } : {}) } })
  return { move: r.best, doubt: 0.4 }
}

/** How long a person would take, in ms: at once when it is obvious, longer when it is not. */
export function pause({ pace, doubt = 0.3, ply, left }, rnd = Math.random()) {
  if (pace === 'fast') return 250
  const ms = ply < 10 || doubt < 0.12 ? 500 + rnd * 500 : 600 + doubt * 3200 * (0.5 + rnd)
  return left ? Math.min(ms, left * 30) : ms
}
