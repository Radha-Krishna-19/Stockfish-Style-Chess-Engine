// The moments of a game worth going back to. Every mistake is here, whatever your level: nothing is left out
// because "nobody finds that at 1200". Your level only adds a remark; the best move is always the lesson.
import { isBad } from './review'

const WORTH = (r) => isBad(r.label) || r.label === 'inaccuracy'
/** rows: the reviews of all moves. Returns the numbers of your moves that lost something, the costliest first. */
export function momentsOf(rows, human) {
  return rows.map((r, i) => ({ r, i })).filter(({ r, i }) => r && WORTH(r) && (i % 2 === 0) === (human === 'white'))
    .sort((a, b) => b.r.loss - a.r.loss || a.i - b.i).map(({ i }) => i)
}
/** Is the move you tried now good enough to count? The best one is shown in any case. */
export const holds = (row) => ['best', 'excellent', 'great', 'brilliant', 'good', 'book', 'forced', 'tricky'].includes(row.label) && row.loss <= 4

/** What the clock said. Seconds left, or undefined when the game had no clock. */
export function clockSay(left) {
  if (left === undefined || left === null || left >= 60) return null
  return left < 20 ? `You had ${left} second${left === 1 ? '' : 's'} left. This one is about time as much as chess.` : `You had ${left} seconds left.`
}
/** How long you thought. clocks: seconds left after each move; inc: seconds added per move, null when unknown. */
export function paceSay(clocks, i, inc) {
  const was = clocks?.[i - 2], now = clocks?.[i]
  if (was === undefined || now === undefined || inc === null || inc === undefined || now < 60) return null
  const spent = Math.max(0, was + inc - now)
  if (spent <= 5) return `You played it in ${spent < 1.5 ? 'a second' : `${Math.round(spent)} seconds`}, with ${Math.round(now / 60)} minute${Math.round(now / 60) === 1 ? '' : 's'} left. Use them here.`
  return spent >= 45 ? `You thought for ${Math.round(spent)} seconds, so this is about what to look at.` : null
}
/** Would it have been punished? share: how many people of this rating play an answer that keeps the advantage. */
export function punishSay(share, rating) {
  if (share === null || share === undefined) return null
  const n = Math.round(share * 100)
  return share >= 0.5 ? `Most players at ${rating} find the answer, about ${n} in 100.` : share >= 0.1 ? `About ${n} in 100 players at ${rating} find the answer.` : `Few players at ${rating} find the answer. Stronger ones will, so learn the better move.`
}
/** How much it cost, in words. loss: points of winning chance. */
export const costSay = (loss) => (loss >= 30 ? 'This turned the game.' : loss >= 15 ? 'This cost a lot.' : loss >= 7 ? 'This cost something real.' : 'A small loss, but worth knowing.')
