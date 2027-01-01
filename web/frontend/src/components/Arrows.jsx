// Arrows on the board: one flat shape each, starting beside the piece and ending on the target
// square. A knight's arrow turns the corner the way the knight does.
const COLOUR = { best: '#3d8fd1', next: '#8d9aa5', threat: '#d6493c', yours: '#f0a52b', trap: '#c4553a' }
const W = 0.1, HEAD = 0.24, LONG = 0.36, GAP = 0.36          // half width, half head width, head length, start; in squares

const at = (s, black) => { const f = s.charCodeAt(0) - 97, r = Number(s[1]) - 1; return black ? [7.5 - f, r + 0.5] : [f + 0.5, 7.5 - r] }
export function arrowPath(from, to, black = false) {
  const [x, y] = at(from, black), [X, Y] = at(to, black), dx = X - x, dy = Y - y
  const p = (...pts) => `M${pts.map((q) => q.map((n) => +n.toFixed(3)).join(' ')).join('L')}Z`
  if (Math.abs(dx * dy) === 2) {
    // along the long leg first, then the short one
    const tall = Math.abs(dy) === 2, a = tall ? [0, Math.sign(dy)] : [Math.sign(dx), 0], b = tall ? [Math.sign(dx), 0] : [0, Math.sign(dy)]
    const g = (u, v) => [x + a[0] * u + b[0] * v, y + a[1] * u + b[1] * v]
    return p(g(GAP, -W), g(2 + W, -W), g(2 + W, 1 - LONG), g(2 + HEAD, 1 - LONG), g(2, 1), g(2 - HEAD, 1 - LONG), g(2 - W, 1 - LONG), g(2 - W, W), g(GAP, W))
  }
  const d = Math.hypot(dx, dy), u = [dx / d, dy / d], n = [-u[1], u[0]], g = (along, off) => [x + u[0] * along + n[0] * off, y + u[1] * along + n[1] * off]
  return p(g(GAP, -W), g(d - LONG, -W), g(d - LONG, -HEAD), g(d, 0), g(d - LONG, HEAD), g(d - LONG, W), g(GAP, W))
}
export default function Arrows({ list, black }) {
  if (!list.length) return null
  return <svg className="arrows" viewBox="0 0 8 8" aria-hidden="true">{list.map((a) => <path key={a.from + a.to + a.kind} d={arrowPath(a.from, a.to, black)} fill={COLOUR[a.kind] || COLOUR.best} />)}</svg>
}
