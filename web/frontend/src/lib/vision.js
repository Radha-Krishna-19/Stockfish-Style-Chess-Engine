// Seeing the board without looking at it: what the drills ask, and what you got wrong.
// Everything here is plain logic, so it can be tested without a page.
export const FILES = 'abcdefgh'
export const SQUARES = [...'87654321'].flatMap((r) => [...FILES].map((f) => f + r))
const xy = (s) => [s.charCodeAt(0) - 97, Number(s[1]) - 1]
const sq = (x, y) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? FILES[x] + (y + 1) : null)

/** a1 is dark. Count the letter as a number and add the rank: even is dark, odd is light. */
export const isLight = (s) => { const [x, y] = xy(s); return (x + y) % 2 === 1 }
export const whyColour = (s) => { const x = xy(s)[0] + 1, y = Number(s[1]); return `${s[0]} is ${x}, and ${x} + ${y} = ${x + y}. ${(x + y) % 2 ? 'Odd, so light' : 'Even, so dark'}.` }

const pickOne = (list, rnd) => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]
/** The next square to ask for: the ones you miss come back more often. seen: {e4: [right, wrong]} */
export function nextSquare(seen = {}, last = null, rnd = Math.random) {
  const pool = SQUARES.filter((s) => s !== last)
  const w = pool.map((s) => { const [ok, bad] = seen[s] || [0, 0]; return 1 + (4 * bad) / (ok + bad + 1) })
  let at = rnd() * w.reduce((a, b) => a + b, 0)
  return pool[Math.max(0, w.findIndex((x) => (at -= x) <= 0))]
}
/** Remember an answer. Old mistakes fade, so a square you have learned stops coming back. */
export function mark(seen, s, ok) { const [a, b] = seen[s] || [0, 0]; return { ...seen, [s]: ok ? [Math.min(9, a + 1), Math.max(0, b - 0.5)] : [a, Math.min(9, b + 1)] } }
export const weak = (seen) => Object.entries(seen).filter(([, [, b]]) => b >= 1).sort((a, b) => b[1][1] - a[1][1]).map(([s]) => s)

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]
/** Where a piece alone on the board can go. kind: 'n', 'b', 'r' or 'q'. */
export function hops(kind, from) {
  const [x, y] = xy(from)
  if (kind === 'n') return KNIGHT.map(([a, b]) => sq(x + a, y + b)).filter(Boolean)
  const dirs = [...(kind === 'b' ? [] : [[1, 0], [-1, 0], [0, 1], [0, -1]]), ...(kind === 'r' ? [] : [[1, 1], [1, -1], [-1, 1], [-1, -1]])], out = []
  for (const [a, b] of dirs) for (let i = 1; i < 8; i++) { const s = sq(x + a * i, y + b * i); if (!s) break; out.push(s) }
  return out
}
/** A shortest way for a piece from one square to another, both ends included; null if there is none. */
export function route(kind, from, to) {
  const back = new Map([[from, null]]), line = [from]
  for (const s of line) {
    if (s === to) { const way = []; for (let p = s; p; p = back.get(p)) way.unshift(p); return way }
    for (const t of hops(kind, s)) if (!back.has(t)) { back.set(t, s); line.push(t) }
  }
  return null
}
/** A journey to imagine. level 0 upwards: two knight moves first, then three and four, with bishops mixed in. */
export function journey(level, rnd = Math.random) {
  const kind = level > 1 && rnd() < 0.3 ? 'b' : 'n', want = kind === 'b' ? 2 : Math.min(4, 2 + Math.floor(level / 3))
  for (let i = 0; i < 400; i++) {
    const from = pickOne(SQUARES, rnd), to = pickOne(SQUARES, rnd), way = route(kind, from, to)
    if (way?.length === want + 1) return { kind, from, to, moves: want }
  }
  return { kind: 'n', from: 'b1', to: 'f5', moves: 4 }
}

export const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }
/** {e4: 'P', ...} from a FEN. */
export function pieces(fen) {
  const out = {}
  fen.split(' ')[0].split('/').forEach((row, r) => { let c = 0; for (const ch of row) { if (/\d/.test(ch)) c += Number(ch); else { out[FILES[c] + (8 - r)] = ch; c++ } } })
  return out
}
const own = (ch) => (ch === ch.toUpperCase() ? 'white' : 'black')
/** A question about a position you have only heard: {ask, kind: 'where' | 'what', square, piece}. It is about something that moved. */
export function question(before, after, rnd = Math.random) {
  const was = pieces(before), now = pieces(after)
  const moved = Object.entries(now).filter(([s, p]) => was[s] !== p)
  const lone = moved.filter(([, p]) => Object.values(now).filter((q) => q === p).length === 1 && !/p/i.test(p))
  if (lone.length && rnd() < 0.6) { const [square, piece] = pickOne(lone, rnd); return { kind: 'where', square, piece, ask: `Where is the ${own(piece)} ${NAMES[piece.toLowerCase()]}?` } }
  const left = Object.keys(was).filter((s) => !now[s])
  if (left.length && rnd() < 0.2) { const square = pickOne(left, rnd); return { kind: 'what', square, piece: null, ask: `What stands on ${square}?` } }
  const [square, piece] = pickOne(moved, rnd)
  return { kind: 'what', square, piece, ask: `What stands on ${square}?` }
}
/** How many half-moves you hear, and whether the starting position is there to lean on. */
export const hearing = (level) => ({ plies: Math.min(24, 4 + level * 2), empty: level >= 5 })

/** A move as it is said aloud: "Nbxd7+" is "knight b takes d 7, check". */
export function spoken(san) {
  const end = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : ''
  const s = san.replace(/[+#]$/, '')
  if (/^O-O-O/.test(s)) return `castles queen side${end}`
  if (/^O-O/.test(s)) return `castles king side${end}`
  const m = /^([KQRBN]?)([a-h]?)([1-8]?)(x?)([a-h])([1-8])(?:=([QRBN]))?$/.exec(s)
  if (!m) return san
  const [, p, f, r, x, tf, tr, promo] = m
  return [p ? NAMES[p.toLowerCase()] : '', f && f.toUpperCase(), r, x && 'takes', `${tf.toUpperCase()} ${tr}`, promo && `promotes to ${NAMES[promo.toLowerCase()]}`].filter(Boolean).join(' ') + end
}
/** What you typed, in the forms it could mean: "nf3" is Nf3, "bc4" may be a bishop or a pawn. */
export function typed(text) {
  const t = text.trim().replace(/\s+/g, '').replace(/[.!?]+$/, '')
  if (!t) return []
  if (/^[0o](-?[0o]){2}[+#]?$/i.test(t)) return ['O-O-O']
  if (/^[0o]-?[0o][+#]?$/i.test(t)) return ['O-O']
  const plain = t.replace(/=?([qrbn])([+#]?)$/i, (all, p, c, i) => (/[18]$/.test(t.slice(0, i)) ? `=${p.toUpperCase()}${c}` : all))
  return [...new Set([plain, /^[kqrbn]/.test(plain) ? plain[0].toUpperCase() + plain.slice(1) : plain])]
}
