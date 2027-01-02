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
/** How much it cost, in words. loss: points of winning chance. */
export const costSay = (loss) => (loss >= 30 ? 'This turned the game.' : loss >= 15 ? 'This cost a lot.' : loss >= 7 ? 'This cost something real.' : 'A small loss, but worth knowing.')
