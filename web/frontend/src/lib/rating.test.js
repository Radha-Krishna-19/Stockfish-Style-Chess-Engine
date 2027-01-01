import { describe, expect, it } from 'vitest'
import { estimate, ratingText } from './rating'

const game = (n, loss, match) => Array.from({ length: n * 2 }, (_, i) => ({ white: i % 2 === 0, label: 'good', loss: i % 2 ? 0 : loss, uci: 'e2e4', best: i % 2 || match ? 'e2e4' : 'd2d4', score_after: 0 }))
describe('the estimated rating', () => {
  it('goes up with better moves and a stronger style', () => {
    const weak = estimate(game(20, 10, false), -0.3, true), mid = estimate(game(20, 4, false), 0, true), strong = estimate(game(20, 1, true), 0.2, true)
    expect(weak).toBeLessThan(mid); expect(mid).toBeLessThan(strong)
    expect(mid % 50).toBe(0)
  })
  it('says nothing about very short games or without the style', () => {
    expect(estimate(game(6, 2, true), 0, true)).toBe(null)
    expect(estimate(game(20, 2, true), null, true)).toBe(null)
  })
  it('does not pretend to know the ends', () => { expect(ratingText(2400)).toBe('2400+'); expect(ratingText(400)).toBe('under 450'); expect(ratingText(null)).toBe('–') })
})
