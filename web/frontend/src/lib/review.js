// Game Review maths. Scores are centipawns from White's point of view.
// Win chance uses the same logistic curve Lichess publishes for its accuracy metric.

export const MATE = 20000

export function winChance(cp) {
  const c = Math.max(-1000, Math.min(1000, cp))          // beyond ±10 pawns the game is decided either way
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1)
}

// Labels, best first. `loss` is the drop in the mover's win chance (percentage points).
export const LABELS = [
  { key: 'best', name: 'Best', color: '#2f7d4f', max: 0 },
  { key: 'excellent', name: 'Excellent', color: '#5b8f3a', max: 2 },
  { key: 'good', name: 'Good', color: '#8a9a3c', max: 5 },
  { key: 'inaccuracy', name: 'Inaccuracy', color: '#c9a227', max: 10 },
  { key: 'mistake', name: 'Mistake', color: '#d9822b', max: 20 },
  { key: 'blunder', name: 'Blunder', color: '#b3261e', max: Infinity },
]

export function classify(loss, playedBest) {
  if (playedBest) return LABELS[0]
  return LABELS.slice(1).find((l) => loss <= l.max) || LABELS[LABELS.length - 1]
}

// Per-move accuracy from win-chance loss (Lichess formula), averaged per side.
export const moveAccuracy = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))

/**
 * evals[i] = engine analysis of the position BEFORE move i (evals.length = moves.length + 1).
 * Returns one entry per move plus each side's accuracy.
 */
export function reviewGame(moves, evals) {
  const rows = moves.map((uci, i) => {
    const white = i % 2 === 0
    const before = winChance(evals[i].score_cp), after = winChance(evals[i + 1].score_cp)
    const loss = Math.max(0, white ? before - after : after - before)
    const playedBest = evals[i].best === uci
    return { i, uci, white, loss, label: classify(loss, playedBest), best: evals[i].best, bestSan: evals[i].best_san, scoreAfter: evals[i + 1].score_cp }
  })
  const acc = (w) => {
    const r = rows.filter((x) => x.white === w)
    return r.length ? r.reduce((s, x) => s + moveAccuracy(x.loss), 0) / r.length : null
  }
  const counts = (w) => Object.fromEntries(LABELS.map((l) => [l.key, rows.filter((x) => x.white === w && x.label.key === l.key).length]))
  return { rows, accuracy: { white: acc(true), black: acc(false) }, counts: { white: counts(true), black: counts(false) } }
}

// PGN text for a finished game.
export function toPgn(sans, { white = 'You', black = 'Engine', result = '*', date = new Date() } = {}) {
  const d = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
  const head = [['Event', 'Casual game'], ['Site', 'Chess Engine'], ['Date', d], ['White', white], ['Black', black], ['Result', result]]
    .map(([k, v]) => `[${k} "${v}"]`).join('\n')
  const body = sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ')
  return `${head}\n\n${body} ${result}\n`
}

// SAN moves out of PGN text: drops headers, comments, variations, move numbers and results.
export function sansFromPgn(text) {
  return text.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\$\d+/g, ' ')
    .split(/\s+/).map((t) => t.replace(/^\d+\.(\.\.)?/, '')).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
}
