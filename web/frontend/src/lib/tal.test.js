import { describe, expect, it } from 'vitest'
import { RATE, rate, sacrificesOf, SHARP } from './tal'

describe('rate', () => {
  const item = { id: 'a', rating: 1200 }
  it('goes up for a solved puzzle, down for a missed one, and remembers it', () => {
    const up = rate(RATE, item, true), down = rate(RATE, item, false)
    expect(up.r).toBe(1220); expect(down.r).toBe(1180); expect(up.streak).toBe(1); expect(down.streak).toBe(0); expect(up.seen).toEqual(['a'])
  })
  it('gives more for a harder puzzle', () => { expect(rate(RATE, { id: 'b', rating: 1700 }, true).r).toBeGreaterThan(rate(RATE, item, true).r) })
})
describe('sacrificesOf', () => {
  const g = { human: 'white', start: [], moves: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], chances: { 2: { uci: 'x', san: 'Nxf7' } },
    reviews: { 0: { uci: 'a', san: 'Bxh7+', sacrifice: 'sound', loss: 0 }, 1: { uci: 'b', sacrifice: 'sound', loss: 0 }, 2: { uci: 'c', san: 'h3', loss: 14 }, 4: { uci: 'e', san: 'Qxg7+', sacrifice: 'unsound', loss: 40 }, 6: { uci: 'g', san: 'Kh1', loss: 0 } } }
  it('sorts your own moves only', () => {
    const s = sacrificesOf(g)
    expect(s.found.map((x) => x.san)).toEqual(['Bxh7+']); expect(s.missed.map((x) => x.san)).toEqual(['Nxf7']); expect(s.early.map((x) => x.san)).toEqual(['Qxg7+'])
  })
})
it('every sharp opening leaves a full move pair or your turn soon', () => { for (const o of SHARP) expect(o.line.length).toBeGreaterThan(4) })
