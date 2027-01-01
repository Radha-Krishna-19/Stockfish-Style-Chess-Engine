import { expect, test } from 'vitest'
import { START_FEN } from './game'
import { hops, isLight, journey, mark, nextSquare, pieces, question, route, spoken, SQUARES, typed, weak, whyColour } from './vision'

test('colours, and the rule that explains them', () => {
  expect(['a1', 'h8', 'd4', 'f6'].map(isLight)).toEqual([false, false, false, false])
  expect(['h1', 'a8', 'e4', 'd5'].map(isLight)).toEqual([true, true, true, true])
  expect(SQUARES.filter(isLight)).toHaveLength(32)
  for (const s of SQUARES) expect(whyColour(s).includes('light')).toBe(isLight(s))
})
test('a missed square comes back more often, and leaves the list once learned', () => {
  let seen = mark(mark({}, 'g6', false), 'g6', false)
  let n = 0; for (let i = 0; i < 4000; i++) if (nextSquare(seen) === 'g6') n++
  expect(n / 4000).toBeGreaterThan(1.8 / 64); expect(weak(seen)).toEqual(['g6'])
  for (let i = 0; i < 3; i++) seen = mark(seen, 'g6', true)
  expect(weak(seen)).toEqual([]); expect(nextSquare({}, 'a8', () => 0)).not.toBe('a8')
})
test('journeys have the length they promise', () => {
  expect(hops('n', 'a1').sort()).toEqual(['b3', 'c2']); expect(route('n', 'b1', 'f5')).toHaveLength(5); expect(route('b', 'a1', 'a2')).toBe(null)
  for (let l = 0; l < 12; l++) { const j = journey(l); expect(route(j.kind, j.from, j.to)).toHaveLength(j.moves + 1) }
})
test('questions are about what really stands there', () => {
  const after = 'rnbqkb1r/pppp1ppp/5n2/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'
  for (let i = 0; i < 200; i++) {
    const q = question(START_FEN, after), now = pieces(after)
    if (q.kind === 'where') expect(now[q.square]).toBe(q.piece); else expect(now[q.square] || null).toBe(q.piece)
  }
})
test('moves are read out and typed the way people do', () => {
  expect(spoken('Nbxd7+')).toBe('knight B takes D 7, check'); expect(spoken('O-O')).toBe('castles king side'); expect(spoken('exd8=Q#')).toBe('E takes D 8 promotes to queen, checkmate'); expect(spoken('e4')).toBe('E 4')
  expect(typed('nf3')).toEqual(['nf3', 'Nf3']); expect(typed('0-0')).toEqual(['O-O']); expect(typed('ooo')).toEqual(['O-O-O']); expect(typed('bxc3')).toEqual(['bxc3', 'Bxc3']); expect(typed('e8q')).toEqual(['e8=Q']); expect(typed('Nb5')).toEqual(['Nb5'])
})
