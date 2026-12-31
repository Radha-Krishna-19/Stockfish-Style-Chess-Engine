import { expect, test } from 'vitest'
import { wheelSteps } from './wheel'

test('a mouse notch is one move, small trackpad movements add up, and turning back starts again', () => {
  const s = { sum: 0, at: 0, stepped: 0 }
  expect(wheelSteps(s, 100, 1000)).toBe(1)
  expect(wheelSteps(s, 100, 1010)).toBe(0)                        // too soon after the last
  expect(wheelSteps(s, -100, 1100)).toBe(-1)
  expect([1200, 1220, 1240].map((t) => wheelSteps(s, 15, t))).toEqual([0, 0, 1])
  expect(wheelSteps(s, 30, 1300)).toBe(0); expect(wheelSteps(s, 30, 2000)).toBe(0)      // a long pause forgets
})
