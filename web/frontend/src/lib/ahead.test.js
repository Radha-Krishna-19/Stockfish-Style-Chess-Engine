import { describe, expect, it } from 'vitest'
import { ask, climb, loose, looking, nextDepth, numbered, SEE } from './ahead'
import { pieces } from './vision'

describe('how deep you see', () => {
  it('takes two clean lines in a row to go up, and three misses to go down', () => {
    let s = climb(SEE, 2, true); expect(s.see).toBe(1); s = climb(s, 2, true); expect(s.see).toBe(2); expect(nextDepth(s)).toBe(3)
    s = climb(climb(s, 3, true), 3, false); expect(s).toMatchObject({ see: 2, up: 0 })
    s = climb(climb(s, 3, false), 3, false); expect(s.see).toBe(1); expect(nextDepth(SEE)).toBe(2)
  })
  it('never goes below one move, and easy lines prove nothing new', () => {
    let s = SEE; for (let i = 0; i < 9; i++) s = climb(s, 2, false)
    expect(s.see).toBe(1); expect(climb({ see: 4, up: 0, down: 0 }, 3, true).see).toBe(4)
  })
})
describe('reading a position', () => {
  it('numbers the moves from either side', () => {
    expect(numbered('8/8/8/8/8/8/8/8 b - - 0 24', ['Rxe7', 'Nxe7', 'Kh8'])).toEqual(['24…Rxe7', '25.Nxe7', 'Kh8'])
    expect(numbered('8/8/8/8/8/8/8/8 w - - 0 3', ['e4', 'e5'])).toEqual(['3.e4', 'e5'])
  })
  it('knows what is protected, through the lines and no further', () => {
    const men = pieces('4k3/8/8/3n4/8/8/3R4/3QK3 w - - 0 1')
    expect(looking(men, 'd5', true)).toEqual(['d2']); expect(looking(men, 'd2', true).sort()).toEqual(['d1', 'e1'])
    expect(loose(men, false)).toEqual(['d5']); expect(loose(men, true)).toEqual([])
  })
  it('asks things that are true', () => {
    const a = '4k3/8/8/3n4/8/8/3R4/3QK3 w - - 0 1', b = '4k3/8/8/3R4/8/8/8/3QK3 b - - 0 1'
    for (let i = 0; i < 200; i++) { const q = ask(a, b, 'd5'), men = pieces(b); expect(men[q.square] || null).toBe(q.piece); if (!q.loose) expect(q.square).not.toBe('d5') }
  })
})
