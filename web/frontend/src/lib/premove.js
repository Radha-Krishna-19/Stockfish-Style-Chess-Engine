// Premoves, the way chess.com plays them: queue as many as you like while the opponent thinks.
// Each piece is shown where it is going to be. When your turn comes the first one is played if it
// is legal; if it is not, the whole queue is dropped.
import { read as readFen } from 'chessground/fen'
import { premove } from 'chessground/premove'
import { moveFor } from './game'

export const COST = 0.1              // seconds on the clock for each premove
const grid = (fen) => fen.split(' ')[0].split('/').map((r) => [...r].flatMap((c) => (/\d/.test(c) ? Array(Number(c)).fill('') : [c])))
const at = (sq) => [8 - Number(sq[1]), sq.charCodeAt(0) - 97]
const isOf = (piece, side) => Boolean(piece) && (piece === piece.toUpperCase()) === (side === 'white')

/** The king dropped on its own rook means castling. */
export function asCastle(fen, side, uci) {
  const g = grid(fen), [r1, c1] = at(uci), [r2, c2] = at(uci.slice(2)), rank = side === 'white' ? 7 : 0
  if (g[r1][c1].toLowerCase() !== 'k' || r1 !== rank || r2 !== rank || c1 !== 4 || g[r2][c2].toLowerCase() !== 'r' || !isOf(g[r2][c2], side) || Math.abs(c1 - c2) < 2) return uci
  return uci.slice(0, 2) + (c2 > c1 ? 'g' : 'c') + uci[1]
}
/** The position with the queued moves already made: {fen, count} where count is how many still have their piece. */
export function ahead(fen, queue, side) {
  const g = grid(fen)
  let count = 0
  for (const uci of queue) {
    const [r1, c1] = at(uci), [r2, c2] = at(uci.slice(2)), piece = g[r1][c1]
    if (!isOf(piece, side)) break                                   // it has been taken
    if (/k/i.test(piece) && Math.abs(c1 - c2) === 2) { const [from, to] = c2 > c1 ? [7, 5] : [0, 3]; g[r1][to] = g[r1][from]; g[r1][from] = '' }
    g[r1][c1] = ''
    g[r2][c2] = uci[4] ? (side === 'white' ? uci[4].toUpperCase() : uci[4]) : piece
    count++
  }
  const rows = g.map((r) => r.map((c) => c || '1').join('').replace(/1+/g, (m) => m.length)).join('/')
  return { fen: [rows, ...fen.split(' ').slice(1)].join(' '), count }
}
/** Where each of your pieces could ever go, whatever stands in the way: the opponent may still clear it. */
export function reach(fen, side) {
  const pieces = readFen(fen.split(' ')[0]), rights = fen.split(' ')[2] || '-', out = new Map()
  const castle = (side === 'white' ? /[KQ]/ : /[kq]/).test(rights)
  for (const [key, p] of pieces) if (p.color === side) out.set(key, premove(pieces, key, castle))
  return out
}
/** Your turn: what to play from the queue, and what stays queued. {uci: null} drops everything. */
export function next(queue, legal, fen, side) {
  const [first, ...rest] = queue
  // a pawn can reach the last rank on another path than planned, so the piece only counts if it is needed
  const uci = legal.includes(first) ? first : moveFor(legal, first.slice(0, 2), first.slice(2, 4))
  if (!uci) return { uci: null, rest: [] }
  return { uci, rest: rest.slice(0, ahead(fen, [uci, ...rest], side).count - 1) }
}
