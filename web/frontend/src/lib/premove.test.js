import { expect, test } from 'vitest'
import { START_FEN } from './game'
import { ahead, asCastle, next, reach } from './premove'

const board = (f) => f.split(' ')[0]
test('queued moves are shown as made, the same piece twice too', () => {
  const r = ahead(START_FEN, ['g1f3', 'f3e5', 'e2e4'], 'white')
  expect(board(r.fen)).toBe('rnbqkbnr/pppppppp/8/4N3/4P3/8/PPPP1PPP/RNBQKB1R'); expect(r.count).toBe(3)
})
test('castling brings the rook, also when the king is dropped on it', () => {
  const f = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
  expect(asCastle(f, 'white', 'e1h1')).toBe('e1g1'); expect(asCastle(f, 'black', 'e8a8')).toBe('e8c8'); expect(asCastle(f, 'white', 'e1e2')).toBe('e1e2')
  expect(board(ahead(f, ['e1g1'], 'white').fen)).toBe('r3k2r/8/8/8/8/8/8/R4RK1')
})
test('a premove may take back on a square your own piece stands on, and a pawn may take on an empty one', () => {
  const r = reach(START_FEN, 'white')
  expect(r.get('g1')).toContain('e2'); expect(r.get('e2')).toContain('d3'); expect(r.get('a1')).toContain('a8'); expect(r.has('e7')).toBe(false)
  expect(board(ahead('4k3/8/8/3p4/8/3P4/8/4K3 w - - 0 1', ['d3e4'], 'white').fen)).toBe('4k3/8/8/3p4/4P3/8/8/4K3')
})
test('the first move is played if it is legal, otherwise everything is dropped', () => {
  expect(next(['g1f3', 'f3e5'], ['g1f3', 'e2e4'], START_FEN, 'white')).toEqual({ uci: 'g1f3', rest: ['f3e5'] })
  expect(next(['f3e5', 'e2e4'], ['g1f3', 'e2e4'], START_FEN, 'white')).toEqual({ uci: null, rest: [] })
  expect(next(['a7a8n'], ['a7a8q', 'a7a8n'], '8/P7/8/8/8/8/8/K1k5 w - - 0 1', 'white').uci).toBe('a7a8n')
})
test('a queued move whose piece has been taken is dropped with what follows', () => {
  expect(next(['a1a2', 'h1h2', 'a2a3'], ['a1a2'], '4k3/8/8/8/8/8/8/K6q w - - 0 1', 'white')).toEqual({ uci: 'a1a2', rest: [] })
})
