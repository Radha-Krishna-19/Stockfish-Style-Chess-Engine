// How strongly did somebody play in this one game? Three things, in this order of importance:
// - style: do the moves look more like a 1900's or an 1100's (Maia, /api/maia/style);
// - what the moves gave away while the game was still open;
// - how often the best move was found.
// Weights from 332 rated games between people (10 minutes or longer, 900 to 2400), then put on the scale of
// this app's opponents. On games it had not seen it was typically off by about 200 points.
import { winChance } from './review'

const BASE = 1826, LOSS = -265.7, MATCH = 304.6, STYLE = 1542
const ENOUGH = 10              // moves of your own, after the opening book
export const LOW = 400, HIGH = 2400

/** rows: the finished review. style: from the server. A multiple of 50, or null when there is too little to go on. */
export function estimate(rows, style, white) {
  if (style === null || style === undefined) return null
  const mine = rows.map((r, i) => ({ r, before: i ? rows[i - 1]?.score_after : 20 })).filter(({ r }) => r && r.white === white && r.label !== 'book' && r.label !== 'forced')
  if (mine.length < ENOUGH) return null
  const open = mine.filter(({ before }) => { const w = winChance(before ?? 0); return w > 8 && w < 92 }), lost = open.length ? open.reduce((s, { r }) => s + r.loss, 0) / open.length : 0
  const found = mine.filter(({ r }) => r.uci === r.best).length / mine.length
  return Math.round(Math.min(HIGH, Math.max(LOW, BASE + LOSS * Math.log1p(lost) + MATCH * found + STYLE * style)) / 50) * 50
}
/** As it is written: the ends of the scale are open. */
export const ratingText = (r) => (r === null ? '–' : r >= HIGH ? `${HIGH}+` : r <= LOW ? `under ${LOW + 50}` : String(r))
