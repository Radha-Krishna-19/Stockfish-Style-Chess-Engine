// What the labels look like, and the accuracy maths. The labels themselves, and the words
// that go with them, come from the engine's coach (engine/coach.py).

export function winChance(cp) {
  const c = Math.max(-1000, Math.min(1000, cp))          // beyond ±10 pawns the game is decided either way
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1)
}

export const LABELS = [
  { key: 'brilliant', name: 'Brilliant', color: '#25a898' },
  { key: 'great', name: 'Great', color: '#5f8fc0' },
  { key: 'tricky', name: 'Tricky', color: '#9a6fc4' },
  { key: 'brave', name: 'Brave', color: '#d0653a' },
  { key: 'best', name: 'Best', color: '#7da552' },
  { key: 'excellent', name: 'Excellent', color: '#7da552' },
  { key: 'good', name: 'Good', color: '#8aa477' },
  { key: 'book', name: 'Book', color: '#ad8762' },
  { key: 'forced', name: 'Forced', color: '#8d8a84' },
  { key: 'inaccuracy', name: 'Inaccuracy', color: '#dfae33' },
  { key: 'mistake', name: 'Mistake', color: '#e08b3c' },
  { key: 'miss', name: 'Miss', color: '#dd6c62' },
  { key: 'blunder', name: 'Blunder', color: '#cc4035' },
]
export const LABEL = Object.fromEntries(LABELS.map((l) => [l.key, l]))
// Good moves are the normal case, so only these are marked on the scoresheet. The board shows them all.
export const isNotable = (key) => ['brilliant', 'great', 'tricky', 'brave', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(key)
export const isBad = (key) => ['mistake', 'miss', 'blunder'].includes(key)

// Per-move accuracy from win-chance loss (Lichess formula).
export const moveAccuracy = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))

// rows: the coach's reviews (any order, gaps allowed). null until there is something to average.
export function accuracyOf(rows, white) {
  const r = rows.filter((x) => x && x.white === white)
  return r.length ? r.reduce((s, x) => s + moveAccuracy(x.loss), 0) / r.length : null
}

export function countLabels(rows, white) {
  const out = Object.fromEntries(LABELS.map((l) => [l.key, 0]))
  for (const r of rows) if (r && r.white === white) out[r.label] += 1
  return out
}

// Where a game was won and lost. A move belongs to the opening while it is book or early, and to
// the endgame once most pieces are gone (queens 9, rooks 5, minor pieces 3: under 27 on the board).
const SIZE = { q: 9, r: 5, b: 3, n: 3 }
export function phaseOf(fen, ply, label) {
  const left = [...fen.split(' ')[0].toLowerCase()].reduce((n, c) => n + (SIZE[c] || 0), 0)
  return left < 27 ? 'endgame' : label === 'book' || ply <= 20 ? 'opening' : 'middlegame'
}
/** Accuracy by phase: {opening: {white: 91, black: null}, ...} */
export function phases(rows, fens) {
  const out = {}
  for (const p of ['opening', 'middlegame', 'endgame']) { const mine = rows.map((r, i) => (r && fens[i] && phaseOf(fens[i], i + 1, r.label) === p ? r : null)); out[p] = { white: accuracyOf(mine, true), black: accuracyOf(mine, false) } }
  return out
}

// PGN text for a finished game.
export function toPgn(sans, { white = 'You', black = 'Engine', result = '*', opening = null, date = new Date() } = {}) {
  const d = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
  const head = [['Event', 'Casual game'], ['Site', 'Outplay'], ['Date', d], ['White', white], ['Black', black], ['Result', result], ...(opening ? [['Opening', opening]] : [])]
    .map(([k, v]) => `[${k} "${v}"]`).join('\n')
  const body = sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ')
  return `${head}\n\n${body} ${result}\n`
}

// SAN moves out of PGN text: drops headers, comments, variations, move numbers and results.
export function sansFromPgn(text) {
  let t = text.replace(/\{[^}]*\}/g, ' ').replace(/\[[^\]]*\]/g, ' ').replace(/;.*$/gm, ' ')
  while (/\([^()]*\)/.test(t)) t = t.replace(/\([^()]*\)/g, ' ')              // side lines can hold side lines
  return t.replace(/\$\d+/g, ' ')
    .split(/\s+/).map((t) => t.replace(/^\d+\.(\.\.)?/, '').replace(/[!?]+$/, '')).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
}
