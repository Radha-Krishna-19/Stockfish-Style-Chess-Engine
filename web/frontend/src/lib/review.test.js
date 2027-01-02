import { expect, test } from 'vitest'
import { LABEL, accuracyOf, countLabels, sansFromPgn, toPgn, winChance } from './review'
import { captured } from './game'
import { dueNow, markMissed, markSolved, read, recentOpenings, saveGame, saveMistake } from './store'

test('accuracy averages one side and ignores gaps', () => {
  const rows = [{ white: true, loss: 0, label: 'best' }, undefined, { white: true, loss: 30, label: 'blunder' }, { white: false, loss: 0, label: 'book' }]
  expect(accuracyOf(rows, false)).toBeCloseTo(100, 0)
  expect(accuracyOf(rows, true)).toBeLessThan(70)
  expect(accuracyOf([], true)).toBeNull()
  expect(countLabels(rows, true).blunder).toBe(1)
})
test('win chance is even at zero and symmetric', () => { expect(winChance(0)).toBe(50); expect(winChance(200) + winChance(-200)).toBeCloseTo(100) })
test('every label the coach can send has a look', () => {
  for (const k of ['brilliant', 'great', 'brave', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder']) expect(LABEL[k].color).toBeTruthy()
})
test('PGN survives a round trip', () => { const s = ['e4', 'e5', 'Nf3']; expect(sansFromPgn(toPgn(s, { result: '1-0', opening: "King's Pawn" }))).toEqual(s) })
test('captured pieces and the lead come from the board', () => {
  const c = captured('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPP1/RNBQKBNR w KQkq - 0 1')
  expect(c.lost).toEqual({ white: ['p'], black: ['q'] }); expect(c.lead).toBe(8)
})
test('games feed the list of recent openings; saving twice keeps one copy', () => {
  saveGame({ id: 1, opening: 'Ruy Lopez' }); saveGame({ id: 2, opening: null }); saveGame({ id: 1, opening: 'Ruy Lopez' })
  expect(read('games', [])).toHaveLength(2); expect(recentOpenings()).toEqual(['Ruy Lopez'])
})
test('a repeated mistake is one puzzle, and can be solved', () => {
  const fen = '4k3/8/8/8/8/8/8/4K2R w K - 0 1'
  saveMistake({ fen }); saveMistake({ fen: fen.replace('0 1', '3 9') })
  expect(read('mistakes', [])).toHaveLength(1)
  const id = read('mistakes', [])[0].id, day = 86400000
  markSolved(id, 0); expect(dueNow(read('mistakes', []), day - 1)).toHaveLength(0); expect(dueNow(read('mistakes', []), day)).toHaveLength(1)      // back after a day
  markMissed(id); expect(dueNow(read('mistakes', []), 0)).toHaveLength(1)
  for (let i = 0; i < 5; i++) markSolved(id, 0)
  expect(read('mistakes', [])[0].solved).toBe(true)                                                                                                  // solved five times over a month: learned
})
