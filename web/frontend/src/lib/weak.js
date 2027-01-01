// Which part of your game costs you most? Your loss per move in the opening, the middlegame and the endgame is set
// against what players who are as strong as you overall lose there.
import { applyUci, START_FEN } from './game'
import { phaseOf } from './review'

export const PARTS = ['opening', 'middlegame', 'endgame'], ENOUGH = 5, SURE = 10       // games before it says anything, and before it is sure
const FEW = 25                 // moves in a part before it is judged
// Win chance given away per move (in points) = a + b * rating, from 332 rated games between people of 900 to 2400.
const USUAL = { opening: [8.92, -0.00394], middlegame: [8.91, -0.00273], endgame: [2.92, -0.00037] }
const usual = (part, r) => Math.max(0.4, USUAL[part][0] + USUAL[part][1] * r)

/** Games that show your own strength: no hints, no lessons. */
export const honest = (games) => games.filter((g) => g.helped === false && (!g.mode || g.mode === 'play') && g.moves.length >= 20)
/** {games, sure, parts: {opening: {moves, loss, usual, extra}}, weakest}; parts without enough moves are left out. Null with too few games. */
export function weakness(games) {
  const list = honest(games).slice(0, 40), sum = Object.fromEntries(PARTS.map((p) => [p, { moves: 0, lost: 0 }]))
  if (list.length < ENOUGH) return null
  for (const g of list) {
    let fen = START_FEN
    g.moves.forEach((u, i) => {
      fen = applyUci(fen, u)
      const r = g.reviews?.[i]
      if (!r || (i % 2 === 0) !== (g.human === 'white') || r.label === 'forced') return
      const s = sum[phaseOf(fen, i + 1, r.label)]
      s.moves++; s.lost += r.loss
    })
  }
  const known = PARTS.filter((p) => sum[p].moves >= FEW)
  if (known.length < 2) return null
  // the rating at which people lose as much as you do, all parts together
  let at = 400, best = Infinity
  for (let r = 400; r <= 2300; r += 50) { const d = Math.abs(known.reduce((t, p) => t + sum[p].lost - sum[p].moves * usual(p, r), 0)); if (d < best) { best = d; at = r } }
  const parts = Object.fromEntries(known.map((p) => { const loss = sum[p].lost / sum[p].moves, u = usual(p, at); return [p, { moves: sum[p].moves, loss, usual: u, extra: ((loss - u) * sum[p].moves) / list.length }] }))
  const weakest = known.reduce((a, b) => (parts[b].extra > parts[a].extra ? b : a))
  return { games: list.length, sure: list.length >= SURE, parts, weakest: parts[weakest].extra > 3 ? weakest : null }
}
