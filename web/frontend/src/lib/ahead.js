// See ahead: how deep you can look without the pieces moving. Plain logic, tested without a page.
import { NAMES, pieces, question } from './vision'

export const SEE = { see: 1, up: 0, down: 0, seen: [] }, DEEPEST = 6
/** Your depth after one position of `deep` moves. Two clean ones in a row prove it; three misses in a row take a step back. */
export function climb(was, deep, clean) {
  const s = { ...SEE, ...was }
  if (!clean) { const down = s.down + 1; return down >= 3 ? { ...s, see: Math.max(1, s.see - 1), up: 0, down: 0 } : { ...s, up: 0, down } }
  if (deep <= s.see) return { ...s, down: 0 }
  return s.up >= 1 ? { ...s, see: deep, up: 0, down: 0 } : { ...s, up: 1, down: 0 }
}
/** How many moves to ask for next: one more than you have shown you can see. */
export const nextDepth = (s) => Math.min(DEEPEST, Math.max(2, (s?.see || 1) + 1))

/** "24.Qxh7+ Kxh7 25.Rh3+" for half-moves starting from this position. */
export function numbered(fen, sans) {
  let [, turn, , , , n] = fen.split(' '), no = Number(n)
  return sans.map((s, i) => { const t = turn === 'w' ? `${no}.${s}` : i ? s : `${no}…${s}`; if (turn === 'b') no++; turn = turn === 'w' ? 'b' : 'w'; return t })
}

const at = (x, y) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? 'abcdefgh'[x] + (y + 1) : null)
const white = (p) => p === p.toUpperCase()
const LINES = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] }
LINES.q = [...LINES.r, ...LINES.b]; LINES.k = LINES.q
/** Which pieces of one side look at a square: ['e1', ...]. */
export function looking(men, square, byWhite) {
  const out = []
  for (const [s, p] of Object.entries(men)) {
    if (white(p) !== byWhite || s === square) continue
    const x = s.charCodeAt(0) - 97, y = Number(s[1]) - 1, kind = p.toLowerCase()
    const steps = kind === 'p' ? [[1, byWhite ? 1 : -1], [-1, byWhite ? 1 : -1]] : LINES[kind], far = 'rbq'.includes(kind) ? 7 : 1
    for (const [a, b] of steps) for (let i = 1; i <= far; i++) { const t = at(x + a * i, y + b * i); if (!t) break; if (t === square) out.push(s); if (men[t]) break }
  }
  return out
}
/** The pieces of one side that nothing protects. Kings and pawns do not count. */
export const loose = (men, side) => Object.entries(men).filter(([s, p]) => white(p) === side && !/[kp]/i.test(p) && !looking(men, s, side).length).map(([s]) => s)

/** A question about a position you imagine. Sometimes: which piece stands unprotected? `told` is the square the last move
 * names: asking about that one would be too easy. */
export function ask(before, after, told = null, rnd = Math.random) {
  const men = pieces(after)
  if (rnd() < 0.35) for (const side of rnd() < 0.5 ? [true, false] : [false, true]) { const l = loose(men, side); if (l.length === 1) return { kind: 'where', square: l[0], piece: men[l[0]], loose: true, ask: `One ${side ? 'white' : 'black'} piece has no protection. Which?` } }
  let q = question(before, after, rnd)
  for (let i = 0; i < 25 && q.square === told; i++) q = question(before, after, rnd)
  if (q.square !== told) return q
  const still = Object.entries(men).filter(([s, p]) => s !== told && !/p/i.test(p)), [square, piece] = still[Math.floor(rnd() * still.length)]
  return { kind: 'what', square, piece, ask: `What stands on ${square}?` }
}
export const named = (p) => (p ? `${white(p) ? 'White' : 'Black'} ${NAMES[p.toLowerCase()]}` : 'Nothing')
