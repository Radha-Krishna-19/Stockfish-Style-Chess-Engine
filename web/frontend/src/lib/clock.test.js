import { expect, test } from 'vitest'
import { canMate, thinkTime } from './clock'
import { LEVELS, assisted, levelOf } from './challenge'
import { START_FEN } from './game'

// a seeded game: 40 moves each, and what is left at the end
const spend = (seconds, plus, count, rating, seed) => {
  let x = seed, left = seconds
  const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647 }
  for (let k = 0; k < count && left > 0; k++) left += plus - thinkTime({ seconds, plus, left, moves: 2 * k, doubt: rnd(), easy: rnd() < 0.25, rating }, rnd(), rnd()) / 1000
  return left
}
test('it uses most of its time in a normal game, and does not fall over early', () => {
  for (const s of [60, 300, 600]) for (let seed = 1; seed < 40; seed++) { const left = spend(s, 0, 40, 1300, seed * 991); expect(left).toBeGreaterThan(0); expect(left).toBeLessThan(s * 0.8) }
})
test('a long game can run it out of time', () => { expect([...Array(40)].filter((_, i) => spend(60, 0, 110, 1000, 77 + i * 13) <= 0).length).toBeGreaterThan(20) })
test('an obvious move comes sooner', () => { const c = { seconds: 600, left: 400, moves: 40, doubt: 0.5 }; expect(thinkTime({ ...c, easy: true }, 0.5, 0.5)).toBeLessThan(thinkTime(c, 0.5, 0.5)) })
test('a bare king cannot win on time', () => { expect(canMate('4k3/8/8/8/8/8/P7/4K3 w - - 0 1', 'black')).toBe(false); expect(canMate('4k3/8/8/8/8/8/P7/4K3 w - - 0 1', 'white')).toBe(true); expect(canMate(START_FEN, 'black')).toBe(true) })
test('the switches know which ready choice they make', () => { for (const l of LEVELS) expect(levelOf({ ...l.help })).toBe(l); expect(levelOf({ ...LEVELS[0].help, bar: true })).toBe(null); expect(assisted(LEVELS[1].help)).toBe(false); expect(assisted(LEVELS[2].help)).toBe(true) })
