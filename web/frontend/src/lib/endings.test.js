import { expect, it } from 'vitest'
import { LAST, mirror, mirrorSquare, proved, slipped } from './endings'

it('knows when a win or a draw has slipped', () => {
  expect(slipped('win', 500, 40)).toBe(true); expect(slipped('win', 500, 380)).toBe(false); expect(slipped('win', 100, 40)).toBe(false)
  expect(slipped('draw', 0, -400)).toBe(true); expect(slipped('draw', 0, -40)).toBe(false); expect(slipped('draw', -500, -600)).toBe(false)
})
it('knows when nothing is left to prove', () => { expect(proved('win', 2500, 0)).toBe(true); expect(proved('win', 500, 40)).toBe(false); expect(proved('draw', 0, LAST)).toBe(true) })
it('mirrors a position', () => {
  const f = '4k3/R7/8/3KP3/8/8/8/1r6 b - - 0 1'
  expect(mirror(f)).toBe('3k4/7R/8/3PK3/8/8/8/6r1 b - - 0 1'); expect(mirror(mirror(f))).toBe(f); expect(mirrorSquare('a6')).toBe('h6')
})
