// Learning an opening: the lesson is a list of moves, each knowing the move before it. Plain logic, tested without a page.

/** Adds to every move: its index, the moves after it, and whose move it is. */
export function tree(nodes, side) {
  const all = nodes.map((n, i) => ({ ...n, i, kids: [] })), root = { i: -1, kids: [], san: null, up: null, ply: 0 }
  for (const n of all) { const up = n.up === null ? root : all[n.up]; up.kids.push(n.i); n.ply = up.ply + 1; n.mine = (n.ply % 2 === 1) === (side === 'white') }
  return { root, all, at: (i) => (i < 0 ? root : all[i]), side }
}
const isJump = (n) => n.same !== null && n.same !== undefined
/** The moves up to and including move i: [index, ...]. */
export function pathTo(t, i) { const out = []; for (let n = t.at(i); n.i >= 0; n = n.up === null ? t.root : t.all[n.up]) out.unshift(n.i); return out }
/** The last moves of the lines from here on. A line that only leads to a position explained elsewhere is not one more to learn. */
export const ends = (t, i = -1) => { const n = t.at(i); return n.kids.length ? n.kids.flatMap((k) => ends(t, k)) : n.i < 0 || isJump(n) ? [] : [n.i] }
/** How often a game goes down this line, counting only the answers the lesson knows: 0 to 1. null without numbers. */
function chance(t, i, rating) {
  let p = 1, any = false
  for (const x of pathTo(t, i)) {
    const n = t.all[x], s = share(n, rating)
    if (n.mine || s === null) continue
    const sum = t.at(n.up === null ? -1 : n.up).kids.reduce((a, k) => a + (share(t.all[k], rating) ?? 0), 0)
    any = true; p *= sum > 0 ? s / sum : 1
  }
  return any ? p : null
}
/** The next line you have not finished: the one people play most, or the next in the list if nobody counted.
    And the move to start from: where it leaves what you know. */
export function nextLine(t, seen, from = -1, rating = 1300) {
  const all = ends(t), todo = all.filter((i) => !seen.has(i))
  let i = todo.find((x) => x > from) ?? todo[0], best = -1
  if (i === undefined) return null
  for (const x of todo) { const p = chance(t, x, rating); if (p !== null && p > best) { best = p; i = x } }
  const known = new Set(all.filter((x) => seen.has(x)).flatMap((x) => pathTo(t, x))), path = pathTo(t, i)
  const first = path.findIndex((x) => !known.has(x))
  return { end: i, start: first > 0 ? path[first - 1] : -1 }
}
export const done = (t, seen, i) => { const n = t.at(i); return isJump(n) ? done(t, seen, n.same) : n.kids.length > 0 ? n.kids.every((k) => done(t, seen, k)) : seen.has(i) }
/** How often people play it, at the nearest rating there is a number for: 0.16. */
export function share(n, rating) { if (!n.share) return null; const r = Object.keys(n.share).map(Number).reduce((a, b) => (Math.abs(b - rating) < Math.abs(a - rating) ? b : a)); return n.share[r] }

/** How much of what you will really meet you have learned, 0 to 1: common answers count more. */
export function learned(t, seen, rating, i = -1) {
  const n = t.at(i)
  if (isJump(n)) return learned(t, seen, rating, n.same)
  if (!n.kids.length) return seen.has(i) ? 1 : 0
  const w = n.kids.map((k) => share(t.all[k], rating) ?? 1), sum = w.reduce((a, b) => a + b, 0)
  return n.kids.reduce((a, k, j) => a + (sum > 0 ? w[j] / sum : 1 / w.length) * learned(t, seen, rating, k), 0)
}

// The same three questions before every move. Which one does this move answer?
export const ASK = ['Checks, captures, threats: is something hanging?', 'What does he want? Should I stop it?', 'Nothing urgent? Improve my worst piece.']
export const SHORT = ['Tactic', 'His idea', 'Improve']
/** 0, 1 or 2. gain: how much better you stand than before his last move, in centipawns, if known. */
export function question(n) {
  const words = n.words || ''
  if (/[x+#]/.test(n.san)) return 0
  if (n.ask && (!words || /threat|attack|hit|fork|pin\b|trap|win/i.test(words))) return 0
  return /\b(protect|block|stop|guard|hide|do not take|step back)/i.test(words) ? 1 : n.ask && !/develop|space|c4/i.test(words) ? 0 : 2
}
/** What to look for, without giving the move away. */
export function clue(n) {
  const kind = /^[KQRBN]/.test(n.san) ? { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }[n.san[0]] : n.san.startsWith('O') ? 'king' : 'pawn'
  const what = n.san.includes('#') ? 'There is a checkmate.' : n.san.includes('+') && n.san.includes('x') ? 'Look for a capture that gives check.' : n.san.includes('+') ? 'Look for a check.' : n.san.includes('x') ? 'Look for something to take.' : ['Look for a threat.', 'First answer what he wants.', 'There is nothing to win yet. Make your position better.'][question(n)]
  return [what, `It is a ${kind} move.`]
}
/** Your score in words, from your side. */
export function standing(score, side) {
  if (score === null || score === undefined) return null
  const s = side === 'white' ? score : -score
  if (s > 50000) return 'You win'
  return s >= 400 ? 'Winning' : s >= 120 ? 'Much better' : s >= 40 ? 'Better' : s > -50 ? 'Equal' : s > -90 ? 'A bit worse' : 'Worse'
}
