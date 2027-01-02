import { expect, it } from 'vitest'
import { clue, done, ends, learned, nextLine, pathTo, question, share, standing, tree } from './learn'

//  e4 - e5 - d4 - exd4 - c3
//       |         d6 - Nf3
//       c5 - c3
const N = [['e4', null], ['e5', 0], ['d4', 1], ['exd4', 2], ['c3', 3], ['d6', 2], ['Nf3', 5], ['c5', 0], ['c3', 7]].map(([san, up]) => ({ san, up, words: '' }))
const t = tree(N, 'white')
it('knows lines, paths and whose move it is', () => {
  expect(ends(t)).toEqual([4, 6, 8]); expect(pathTo(t, 6)).toEqual([0, 1, 2, 5, 6])
  expect(t.all[3].mine).toBe(false); expect(t.all[4].mine).toBe(true)
})
it('goes on with the next unfinished line, from where it leaves what you know', () => {
  expect(nextLine(t, new Set())).toEqual({ end: 4, start: -1 })
  expect(nextLine(t, new Set([4]), 4)).toEqual({ end: 6, start: 2 })
  expect(nextLine(t, new Set([4, 8]), 8)).toEqual({ end: 6, start: 2 })
  expect(nextLine(t, new Set([4, 6, 8]))).toBe(null)
  expect(done(t, new Set([4, 6]), 1)).toBe(true); expect(done(t, new Set([4]), 1)).toBe(false)
})
it('teaches the common lines first, and counts them more', () => {
  const s = { 5: 0.1, 3: 0.3, 7: 0.6, 1: 0.2 }, w = tree(N.map((n, i) => (s[i] ? { ...n, share: { 1300: s[i] } } : n)), 'white')
  expect(nextLine(w, new Set(), -1, 1300).end).toBe(8); expect(nextLine(w, new Set([8]), 8, 1300)).toEqual({ end: 4, start: 0 })
  expect(learned(w, new Set([8]), 1300)).toBeCloseTo(0.75); expect(learned(w, new Set([4, 6, 8]), 1300)).toBeCloseTo(1)
})
it('knows which question a move answers, and gives a clue without the move', () => {
  expect(question({ san: 'Bxf7+' })).toBe(0); expect(question({ san: 'Nc3', words: 'Block with the knight.' })).toBe(1); expect(question({ san: 'Nf3', words: 'Develop.' })).toBe(2)
  expect(clue({ san: 'Bxf7+' })).toEqual(['Look for a capture that gives check.', 'It is a bishop move.'])
})
it('takes the nearest rating, and speaks from your side', () => {
  expect(share({ share: { 1100: 0.5, 1300: 0.4 } }, 1250)).toBe(0.4)
  expect(standing(-60, 'white')).toBe('A bit worse'); expect(standing(-60, 'black')).toBe('Better')
})
