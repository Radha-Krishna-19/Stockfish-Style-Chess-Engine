import { expect, test } from 'vitest'
import { equals } from './coach'
import { clockSay, holds, momentsOf, paceSay, punishSay } from './moments'

const r = (label, loss) => ({ label, loss })
test('every mistake is there, the costliest first, and only yours', () => {
  const rows = [r('best', 0), r('blunder', 40), r('inaccuracy', 6), r('book', 0), r('mistake', 14), r('best', 0), r('blunder', 33), undefined]
  expect(momentsOf(rows, 'white')).toEqual([6, 4, 2])
  expect(momentsOf(rows, 'black')).toEqual([1])
  expect(momentsOf(Array.from({ length: 30 }, (_, i) => r('mistake', i)), 'white')).toHaveLength(15)
})
test('a good answer counts, a slightly worse one does not', () => { expect(holds(r('good', 2))).toBe(true); expect(holds(r('good', 6))).toBe(false); expect(holds(r('inaccuracy', 3))).toBe(false) })
test('the clock is mentioned only when it mattered', () => { expect(clockSay(undefined)).toBe(null); expect(clockSay(400)).toBe(null); expect(clockSay(1)).toMatch('1 second left'); expect(clockSay(45)).toMatch('45 seconds') })
test('moves that are just as good all count', () => { expect(equals([{ uci: 'a', score: 60 }, { uci: 'b', score: 40 }, { uci: 'c', score: 20 }])).toEqual(['a', 'b']); expect(equals([])).toEqual([]) })
test('a fast move with time left is named, also with seconds added', () => {
  expect(paceSay({ 4: 400, 6: 397 }, 6, 0)).toMatch('3 seconds, with 7 minutes'); expect(paceSay({ 4: 400, 6: 407 }, 6, 10)).toMatch('3 seconds')
  expect(paceSay({ 4: 400, 6: 397 }, 6, null)).toBe(null); expect(paceSay({ 4: 400, 6: 380 }, 6, 0)).toBe(null); expect(paceSay({ 4: 40, 6: 39 }, 6, 0)).toBe(null)
})
test('a mistake few people punish is still a mistake', () => { expect(punishSay(0, 1300)).toMatch('learn the better move'); expect(punishSay(0.62, 1300)).toMatch('62 in 100'); expect(punishSay(null, 1300)).toBe(null) })
