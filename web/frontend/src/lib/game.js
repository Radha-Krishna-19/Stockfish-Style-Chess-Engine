// Small pure helpers. All chess rules live in the Python engine; this file only
// turns the engine's answers into things the board can draw.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

// Squares a piece on `from` may move to, given the legal UCI moves ("e2e4", "e7e8q").
export function targetsFrom(legal, from) {
  return [...new Set(legal.filter((m) => m.startsWith(from)).map((m) => m.slice(2, 4)))]
}

// UCI string for a drag/click, or null if it is not legal. Pawn promotion defaults to a queen.
export function moveFor(legal, from, to) {
  if (legal.includes(from + to)) return from + to
  if (legal.includes(from + to + 'q')) return from + to + 'q'
  return null
}

// Moves as rows for the move list: [{n:1, white:'e4', black:'e5'}, ...]
export function movePairs(sans) {
  const rows = []
  for (let i = 0; i < sans.length; i += 2) {
    rows.push({ n: i / 2 + 1, white: sans[i], black: sans[i + 1] || '' })
  }
  return rows
}

// Centipawns (White's point of view) -> share of the bar that belongs to White, 0..1.
export function whiteShare(cp) {
  if (cp === null || cp === undefined) return 0.5
  return 1 / (1 + Math.exp(-cp / 400))
}

// Pieces each side has lost, and who is ahead, from the board part of a FEN.
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 }
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9 }
export function captured(fen) {
  const board = fen.split(' ')[0]
  const has = (ch) => board.split(ch).length - 1
  const lost = { white: [], black: [] }
  let lead = 0
  for (const k of ['q', 'r', 'b', 'n', 'p']) {
    const w = has(k.toUpperCase()), b = has(k)
    lead += (w - b) * WORTH[k]
    for (let i = w; i < START[k]; i++) lost.white.push(k)
    for (let i = b; i < START[k]; i++) lost.black.push(k)
  }
  return { lost, lead }
}

export const sideToMove = (fen) => (fen.split(' ')[1] === 'b' ? 'black' : 'white')

export function formatScore(cp) {
  if (cp === null || cp === undefined) return '0.0'
  if (Math.abs(cp) >= 20000) return cp > 0 ? 'Mate' : '-Mate'
  const v = (cp / 100).toFixed(1)
  return cp > 0 ? `+${v}` : v
}

export function resultText(result, winner) {
  switch (result) {
    case 'checkmate': return `Checkmate. ${winner === 'white' ? 'White' : 'Black'} wins.`
    case 'stalemate': return 'Draw by stalemate.'
    case 'draw_fifty_move': return 'Draw by the fifty-move rule.'
    case 'draw_insufficient_material': return 'Draw: not enough pieces to mate.'
    case 'draw_repetition': return 'Draw by repetition.'
    default: return ''
  }
}
