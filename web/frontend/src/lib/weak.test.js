import { expect, it } from 'vitest'
import { honest, weakness } from './weak'

// knights out and back: everything stays on the board, so move 11 on is the middlegame
const SHUFFLE = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
const game = (opening, middle, more = {}) => ({ moves: Array.from({ length: 60 }, (_, i) => SHUFFLE[i % 4]), human: 'white', helped: false, reviews: Array.from({ length: 60 }, (_, i) => ({ label: 'good', loss: i < 20 ? opening : middle })), ...more })
it('counts only games without help', () => {
  expect(honest([game(1, 1), game(1, 1, { helped: true }), game(1, 1, { helped: undefined }), game(1, 1, { mode: 'lesson' })])).toHaveLength(1)
  expect(weakness([game(1, 1), game(1, 1)])).toBe(null)
})
it('finds the part that costs more than it should', () => {
  const w = weakness(Array.from({ length: 6 }, () => game(2, 9)))
  expect(w).toMatchObject({ weakest: 'middlegame', games: 6, sure: false }); expect(w.parts.endgame).toBeUndefined()
  expect(weakness(Array.from({ length: 12 }, () => game(9, 3)))).toMatchObject({ weakest: 'opening', sure: true })
})
it('names no weak part when you lose about what others do', () => { expect(weakness(Array.from({ length: 6 }, () => game(3.8, 5.3))).weakest).toBe(null) })
