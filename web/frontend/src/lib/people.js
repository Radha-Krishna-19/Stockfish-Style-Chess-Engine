// The best move against a person is not always the engine's. Stockfish says what a move risks, Maia
// says what people of a rating answer, and together they say how often a move works.
import { winChance } from './review'

const RISK = 25                // win-chance points a suggestion may cost if they answer well
export const WRONG = 10        // an answer that gives away this much is a mistake
/** The moves worth asking about: close enough to the best one. */
export const candidates = (lines, most = 8) => { const top = Math.max(...lines.map((l) => winChance(l.score))); return lines.filter((l) => top - winChance(l.score) <= RISK).slice(0, most) }

/** replies: [[uci, san, share]], lines: Stockfish on those replies, for the side that answers.
 * {value: your win chance against such people, wrong: the share that goes wrong, replies: [{uci, san, p, win, wrong}]} */
export function weighReplies(replies, lines) {
  const score = Object.fromEntries(lines.map((l) => [l.uci, 100 - winChance(l.score)])), worst = Math.min(...Object.values(score))
  const all = replies.filter(([u]) => u in score).map(([uci, san, p]) => ({ uci, san, p, win: score[uci], wrong: score[uci] - worst >= WRONG })), sum = all.reduce((s, r) => s + r.p, 0)
  if (!sum) return { value: worst, wrong: 0, replies: [] }
  return { value: all.reduce((s, r) => s + (r.p / sum) * r.win, 0), wrong: all.reduce((s, r) => s + (r.wrong ? r.p : 0), 0), replies: all }
}

/** What a move costs, in pawns, when they answer well. Null when the game is decided either way. */
export const cost = (best, mine) => (Math.abs(mine) >= 1500 && Math.sign(mine) === Math.sign(best) ? null : Math.max(0, Math.round((best - mine) / 10) / 10))

const ENOUGH = 0.05            // fewer people than this going wrong is not a trap
/** The move that does best against such people, if it does better than the engine's because they go wrong. Otherwise the
 * engine's own move, with `same`. */
export function bestTrap(tries) {
  const engine = tries.reduce((a, b) => (b.score > a.score ? b : a), tries[0])
  const t = tries.filter((x) => x === engine || (!engine.mate && x.wrong >= ENOUGH && x.value > engine.value + 0.5)).sort((a, b) => b.value - a.value)[0]
  return t === engine ? { ...t, same: true } : t
}
/** What to say about it: who goes wrong and how, and the price if they do not. */
export function trapWords(t) {
  const bad = t.replies.filter((r) => r.wrong).slice(0, 2).map((r) => r.san)
  if (t.same && (t.mate || t.wrong < ENOUGH)) return null
  const unit = t.cost === 1 ? 'pawn' : 'pawns'
  return { often: `About ${Math.round(t.wrong * 100)}% go wrong`, bad, price: t.cost === null ? 'You are winning anyway.' : t.cost < 0.15 ? 'It costs you nothing.' : `If they don't, it costs you ${t.cost.toFixed(1)} ${unit}.` }
}
