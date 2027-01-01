import { describe, expect, it } from 'vitest'
import { bestTrap, candidates, cost, trapWords, weighReplies } from './people'

describe('the best move against people', () => {
  it('asks only about moves that do not risk too much', () => {
    expect(candidates([{ uci: 'a', score: 10 }, { uci: 'b', score: -40 }, { uci: 'c', score: -300 }]).map((l) => l.uci)).toEqual(['a', 'b'])
  })
  it('counts how many people go wrong, and what that is worth', () => {
    const r = weighReplies([['x', 'Nc6', 0.6], ['y', 'hxg5', 0.2]], [{ uci: 'x', score: 30 }, { uci: 'y', score: -390 }])
    expect(r.wrong).toBeCloseTo(0.2)
    expect(r.replies.map((x) => x.wrong)).toEqual([false, true])
    expect(r.value).toBeGreaterThan(50)
  })
  it('measures a good answer even if nobody of that rating finds it', () => {
    expect(weighReplies([['y', 'hxg5', 0.9]], [{ uci: 'x', score: 30 }, { uci: 'y', score: -390 }]).wrong).toBeCloseTo(0.9)
  })
  it('offers a trap only when it does better than the engine move', () => {
    const t = [{ uci: 'e', score: 0, value: 52, wrong: 0.02, cost: 0 }, { uci: 'trap', score: -30, value: 58, wrong: 0.3, cost: 0.3 }, { uci: 'wild', score: -200, value: 35, wrong: 0.4, cost: 2 }]
    expect(bestTrap(t).uci).toBe('trap')
    expect(bestTrap([t[0], t[2]])).toMatchObject({ uci: 'e', same: true })
  })
  it('says what goes wrong and what it costs', () => {
    expect(trapWords({ wrong: 0.31, cost: 0.4, replies: [{ san: 'Nc6' }, { san: 'hxg5', wrong: true }] })).toEqual({ often: 'About 31% go wrong', bad: ['hxg5'], price: "If they don't, it costs you 0.4 pawns." })
    expect(trapWords({ same: true, wrong: 0.01, cost: 0, replies: [] })).toBe(null)
    expect(cost(20, -10)).toBe(0.3)
    expect(cost(2500, 1800)).toBe(null)
  })
})
