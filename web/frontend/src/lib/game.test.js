import { describe, expect, test } from 'vitest'
import { formatScore, movePairs, moveFor, resultText, targetsFrom, whiteShare } from './game'

const legal = ['e2e3', 'e2e4', 'g1f3', 'g1h3', 'a7a8q', 'a7a8r', 'a7a8n', 'a7a8b']

describe('targetsFrom', () => {
  test('lists each destination once', () => {
    expect(targetsFrom(legal, 'e2')).toEqual(['e3', 'e4'])
    expect(targetsFrom(legal, 'a7')).toEqual(['a8'])
  })
  test('is empty for a square with no moves', () => {
    expect(targetsFrom(legal, 'd4')).toEqual([])
  })
})

describe('moveFor', () => {
  test('returns the legal move or null', () => {
    expect(moveFor(legal, 'e2', 'e4')).toBe('e2e4')
    expect(moveFor(legal, 'e2', 'e5')).toBeNull()
  })
  test('promotes to a queen by default', () => {
    expect(moveFor(legal, 'a7', 'a8')).toBe('a7a8q')
  })
})

test('movePairs groups moves into numbered rows, with a half row at the end', () => {
  expect(movePairs(['e4', 'e5', 'Nf3'])).toEqual([
    { n: 1, white: 'e4', black: 'e5' },
    { n: 2, white: 'Nf3', black: '' },
  ])
})

describe('whiteShare / formatScore', () => {
  test('equal position is half the bar', () => {
    expect(whiteShare(0)).toBeCloseTo(0.5)
    expect(whiteShare(null)).toBe(0.5)
  })
  test('is bounded and monotonic', () => {
    expect(whiteShare(900)).toBeGreaterThan(whiteShare(100))
    expect(whiteShare(-100000)).toBeGreaterThanOrEqual(0)
    expect(whiteShare(100000)).toBeLessThanOrEqual(1)
  })
  test('score text', () => {
    expect(formatScore(135)).toBe('+1.4')
    expect(formatScore(-250)).toBe('-2.5')
    expect([99974, -99997, 100000].map(formatScore)).toEqual(['M13', '-M2', '#'])
  expect([-3, 0, 4].map(formatScore)).toEqual(['0.0', '0.0', '0.0'])
    expect(formatScore(null)).toBe('0.0')
  })
})

test('resultText covers the game endings', () => {
  expect(resultText('checkmate', 'black')).toBe('Checkmate. Black wins.')
  expect(resultText('stalemate', null)).toMatch(/stalemate/)
  expect(resultText(null, null)).toBe('')
})
