// Learning an opening: the lesson is a list of moves, each knowing the move before it. Plain logic, tested without a page.

/** Adds to every move: its index, the moves after it, and whose move it is. */
export function tree(nodes, side) {
  const all = nodes.map((n, i) => ({ ...n, i, kids: [] })), root = { i: -1, kids: [], san: null, up: null, ply: 0 }
  for (const n of all) { const up = n.up === null ? root : all[n.up]; up.kids.push(n.i); n.ply = up.ply + 1; n.mine = (n.ply % 2 === 1) === (side === 'white') }
  return { root, all, at: (i) => (i < 0 ? root : all[i]), side }
}
/** The moves up to and including move i: [index, ...]. */
export function pathTo(t, i) { const out = []; for (let n = t.at(i); n.i >= 0; n = n.up === null ? t.root : t.all[n.up]) out.unshift(n.i); return out }
export const ends = (t, i = -1) => { const n = t.at(i); return n.kids.length ? n.kids.flatMap((k) => ends(t, k)) : n.i < 0 ? [] : [n.i] }
/** The next line you have not finished, after the one you are in; and the move to start from: where it leaves what you know. */
export function nextLine(t, seen, from = -1) {
  const all = ends(t), todo = all.filter((i) => !seen.has(i)), i = todo.find((x) => x > from) ?? todo[0]
  if (i === undefined) return null
  const known = new Set(all.filter((x) => seen.has(x)).flatMap((x) => pathTo(t, x))), path = pathTo(t, i)
  const first = path.findIndex((x) => !known.has(x))
  return { end: i, start: first > 0 ? path[first - 1] : -1 }
}
export const done = (t, seen, i) => ends(t, i).every((x) => seen.has(x))
/** How often people play it, at the nearest rating there is a number for: 0.16. */
export function share(n, rating) { if (!n.share) return null; const r = Object.keys(n.share).map(Number).reduce((a, b) => (Math.abs(b - rating) < Math.abs(a - rating) ? b : a)); return n.share[r] }

// The same three questions before every move. Which one does this move answer?
export const ASK = ['Checks, captures, threats: is something hanging?', 'What does he want? Should I stop it?', 'Nothing urgent? Improve my worst piece.']
export const SHORT = ['Tactic', 'His idea', 'Improve']
/** 0, 1 or 2. gain: how much better you stand than before his last move, in centipawns, if known. */
export function question(n) {
  if (/[x+#]/.test(n.san) || n.ask) return 0
  return /\b(protect|block|stop|guard)/i.test(n.words || '') ? 1 : 2
}
/** What to look for, without giving the move away. */
export function clue(n) {
  const kind = /^[KQRBN]/.test(n.san) ? { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }[n.san[0]] : n.san.startsWith('O') ? 'king' : 'pawn'
  const what = n.san.includes('#') ? 'There is a checkmate.' : n.san.includes('+') && n.san.includes('x') ? 'Look for a capture that gives check.' : n.san.includes('+') ? 'Look for a check.' : n.san.includes('x') ? 'Look for something to take.' : 'Look for a threat.'
  return [what, `It is a ${kind} move.`]
}
/** Your score in words, from your side. */
export function standing(score, side) {
  if (score === null || score === undefined) return null
  const s = side === 'white' ? score : -score
  if (s > 50000) return 'You win'
  return s >= 400 ? 'Winning' : s >= 120 ? 'Much better' : s >= 40 ? 'Better' : s > -50 ? 'Equal' : s > -90 ? 'A bit worse' : 'Worse'
}
