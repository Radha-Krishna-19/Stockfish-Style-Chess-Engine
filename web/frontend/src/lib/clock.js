// How long an opponent thinks. With a clock it spends its time the way people do: quickly in the opening and when the
// move is obvious, long now and then, and it can run out. Without a clock it only takes a short, natural pause.

/** seconds: the time it starts with, plus: added per move, left: seconds it has now, moves: played so far by both sides. */
export function thinkTime({ seconds, plus = 0, left, moves, doubt = 0.3, easy = false, rating = 1500 }, a = Math.random(), b = Math.random()) {
  const hand = 300 + (1 - Math.min(1, rating / 2600)) * 700 + a * 500            // nobody moves faster than their hand
  const togo = Math.max(16, 42 - moves / 2), share = left / togo + plus * 0.8
  const mood = 0.35 + 1.9 * a * a + (b > 0.93 ? 1.4 : 0)                          // mostly short, now and then a long think
  const part = easy ? 0.2 : moves < 10 ? 0.3 : 0.55 + Math.min(1, doubt)
  const most = Math.min(30, left * 0.15, Math.max(8, seconds * 0.07))
  return Math.round(Math.max(hand, 1000 * Math.min(most, share * part * mood)))
}
/** Can this side still give mate? Without the pieces for it, the other side running out of time is a draw. */
export function canMate(fen, side) {
  const own = fen.split(' ')[0].replace(/[^a-z]/gi, '').split('').filter((c) => (c === c.toUpperCase()) === (side === 'white')).map((c) => c.toLowerCase())
  return own.some((c) => 'pqr'.includes(c)) || own.filter((c) => 'bn'.includes(c)).length > 1
}
