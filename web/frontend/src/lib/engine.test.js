import { describe, expect, it } from 'vitest'
import { parseInfo } from './engine'
import { applyUci, START_FEN } from './game'
import { find, pause } from './opponents'
import { peopleSay } from './coach'

describe('parseInfo', () => {
  it('reads a line of analysis', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp -31 nodes 4200 nps 1 pv e7e5 g1f3')).toEqual({ k: 2, depth: 12, nodes: 4200, uci: 'e7e5', score: -31, pv: ['e7e5', 'g1f3'] })
  })
  it('ranks a quick mate above a slow one, for both sides', () => {
    const s = (m) => parseInfo(`info depth 5 multipv 1 score mate ${m} nodes 9 pv a1a2`).score
    expect(s(1)).toBeGreaterThan(s(4)); expect(s(-1)).toBeLessThan(s(-4)); expect(s(4)).toBeGreaterThan(99000); expect(s(-4)).toBeLessThan(-99000)
  })
  it('ignores bounds and chatter', () => {
    expect(parseInfo('info depth 9 score cp 20 lowerbound nodes 1 pv e2e4')).toBeNull(); expect(parseInfo('info string hello')).toBeNull()
  })
})
describe('applyUci', () => {
  const rows = (f) => f.split(' ')[0]
  it('moves, castles, takes en passant and promotes', () => {
    expect(rows(applyUci(START_FEN, 'e2e4'))).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR')
    expect(rows(applyUci('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1g1'))).toBe('4k3/8/8/8/8/8/8/R4RK1')
    expect(rows(applyUci('r3k3/8/8/8/8/8/8/4K3 b q - 0 1', 'e8c8'))).toBe('2kr4/8/8/8/8/8/8/4K3')
    expect(rows(applyUci('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6'))).toBe('4k3/8/3P4/8/8/8/8/4K3')
    expect(rows(applyUci('4k3/8/8/8/8/8/p7/4K3 b - - 0 1', 'a2a1q'))).toBe('4k3/8/8/8/8/8/8/q3K3')
  })
})
describe('opponents', () => {
  it('answers fast when the move is obvious and slower when it is not', () => {
    expect(pause({ pace: 'fast', doubt: 1, ply: 30 })).toBe(250)
    expect(pause({ pace: 'human', doubt: 0.9, ply: 30 }, 0.5)).toBeGreaterThan(pause({ pace: 'human', doubt: 0.05, ply: 30 }, 0.5))
    expect(pause({ pace: 'human', doubt: 1, ply: 30, left: 10 }, 1)).toBeLessThanOrEqual(300)
  })
  it('still knows a bot from an old saved game', () => { expect(find('otto').name).toBe('Otto') })
})
describe('peopleSay', () => {
  const row = { label: 'blunder', uci: 'a', best: 'b', best_san: 'Nf6' }
  it('says how common a slip is', () => {
    expect(peopleSay({ ...row, people: { rating: 1500, played: 0.4, best: 0.1 } })).toMatch(/common slip: about 40%/)
    expect(peopleSay({ ...row, people: { rating: 1500, played: 0.02, best: 0.001 } })).toMatch(/fewer than 1%/)
    expect(peopleSay({ ...row, label: 'best', best: 'a', people: { rating: 1500, played: 0.6, best: 0.6 } })).toBeNull()
  })
})
