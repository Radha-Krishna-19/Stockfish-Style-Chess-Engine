import { expect, test } from 'vitest'
import { moment, rude, rudest, speak, talks } from './taunt'

test('only the rated opponent talks, only in a normal game', () => {
  expect(talks({ mode: 'play', bot: 'elo-1200' })).toBe(true)
  for (const g of [{ mode: 'play', bot: 'elo-1200', talk: false }, { mode: 'play', bot: 'zero' }, { mode: 'lesson', bot: 'elo-1200' }, { mode: 'tal', bot: 'elo-1200' }]) expect(talks(g)).toBe(false)
})
test('a line is never repeated, and small moments keep quiet after one', () => {
  let said = {}; const seen = new Set()
  for (let i = 0; i < 20; i++) { const l = speak('undo', { said, ply: 9 }); if (!l) break; expect(seen.has(l.text)).toBe(false); seen.add(l.text); said = l.said }
  expect(speak('undo', { said, ply: 9 })).toBe(null)
  expect(speak('mistake', { said: { used: [], at: 9 }, ply: 11 }, () => 0)).toBe(null)
  expect(speak('mistake', { said: { used: [], at: 5 }, ply: 11 }, () => 0)).toBeTruthy()
})
test('it says nothing about its own slip until you have answered it', () => {
  const g = { moves: ['e2e4', 'e7e5'], fens: ['', '4k3/8/8/8/8/8/8/4K3 b - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 1'], sans: ['e4', 'e5'], human: 'white' }
  expect(moment({ ...g, rows: { 1: { label: 'blunder' } } })).toBe(null)
  const next = { ...g, moves: [...g.moves, 'g1f3'], fens: [...g.fens, ''], sans: [...g.sans, 'Nf3'] }
  expect(moment({ ...next, rows: { 1: { label: 'blunder' }, 2: { label: 'best', uci: 'a', best: 'a' } } })).toBe('caught')
  expect(moment({ ...next, rows: { 1: { label: 'blunder' }, 2: { label: 'mistake', uci: 'a', best: 'b' } } })).toBe('missed')
})
test('rude moves only when far ahead, and only if they still win', () => {
  const fen = '8/P6k/8/8/7p/8/1R6/K6R w - - 0 1', legal = ['a7a8q', 'a7a8n', 'h1h4', 'a1b1']
  const t = rude({ fen, legal, best: 'a7a8q' })
  expect(t.map((x) => x.kind)).toEqual(['knight', 'pawn', 'walk'])
  expect(rudest(t, [{ uci: 'a7a8n', score: 1500 }]).kind).toBe('knight')
  expect(rudest(t, [{ uci: 'a7a8n', score: 300 }, { uci: 'h1h4', score: 0 }])).toBe(null)
  expect(rude({ fen: '8/P6k/8/8/7p/8/7r/K6R w - - 0 1', legal, best: 'a7a8q' })).toEqual([])
})
