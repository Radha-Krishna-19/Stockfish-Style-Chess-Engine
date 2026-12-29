// What the labels look like, and the accuracy maths. The labels themselves, and the words
// that go with them, come from the engine's coach (engine/coach.py).

export function winChance(cp) {
  const c = Math.max(-1000, Math.min(1000, cp))          // beyond ±10 pawns the game is decided either way
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1)
}

export const LABELS = [
  { key: 'brilliant', name: 'Sound sacrifice', icon: '!!', color: '#0f7f86', ink: '#fff' },
  { key: 'brave', name: 'Brave sacrifice', icon: '!?', color: '#c2410c', ink: '#fff' },
  { key: 'best', name: 'Best', icon: '★', color: '#2f7d4f', ink: '#fff' },
  { key: 'excellent', name: 'Excellent', icon: '!', color: '#4d7a30', ink: '#fff' },
  { key: 'good', name: 'Good', icon: '✓', color: '#6b7a2c', ink: '#fff' },
  { key: 'book', name: 'Book', icon: '≡', color: '#8a6a45', ink: '#fff' },
  { key: 'inaccuracy', name: 'Inaccuracy', icon: '?!', color: '#e0b93a', ink: '#1a1410' },
  { key: 'mistake', name: 'Mistake', icon: '?', color: '#e08a35', ink: '#1a1410' },
  { key: 'blunder', name: 'Blunder', icon: '??', color: '#b3261e', ink: '#fff' },
]
export const LABEL = Object.fromEntries(LABELS.map((l) => [l.key, l]))
// Good moves are the normal case, so only these are marked on the board and scoresheet.
export const isNotable = (key) => ['brilliant', 'brave', 'inaccuracy', 'mistake', 'blunder'].includes(key)
export const isBad = (key) => key === 'mistake' || key === 'blunder'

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

// PGN text for a finished game.
export function toPgn(sans, { white = 'You', black = 'Engine', result = '*', opening = null, date = new Date() } = {}) {
  const d = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
  const head = [['Event', 'Casual game'], ['Site', 'Chess Engine'], ['Date', d], ['White', white], ['Black', black], ['Result', result], ...(opening ? [['Opening', opening]] : [])]
    .map(([k, v]) => `[${k} "${v}"]`).join('\n')
  const body = sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ')
  return `${head}\n\n${body} ${result}\n`
}

// SAN moves out of PGN text: drops headers, comments, variations, move numbers and results.
export function sansFromPgn(text) {
  return text.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\$\d+/g, ' ')
    .split(/\s+/).map((t) => t.replace(/^\d+\.(\.\.)?/, '')).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
}
