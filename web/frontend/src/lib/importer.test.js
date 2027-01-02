import { afterEach, expect, test, vi } from 'vitest'
import { asSaved, clocksFrom, fromPgn, gamesOf, splitPgn } from './importer'

const ONE = '[Event "Live Chess"]\n[White "Me"]\n[Black "Foe"]\n[Result "0-1"]\n[WhiteElo "1302"]\n[BlackElo "1350"]\n[UTCDate "2025.03.02"]\n\n1. e4 {[%clk 0:09:58.9]} 1... e5 {[%clk 0:09:57]} 2. Qh5 {[%clk 0:00:07]} 2... Nc6 0-1'
afterEach(() => vi.unstubAllGlobals())
test('a PGN with clocks', () => {
  const g = fromPgn(ONE, 'me')
  expect(g).toMatchObject({ sans: ['e4', 'e5', 'Qh5', 'Nc6'], human: 'white', black: 'Foe', blackElo: 1350, tag: '0-1' })
  expect(clocksFrom(ONE)).toEqual({ 0: 599, 1: 597, 2: 7 })
  expect(asSaved(g, 'white', ['e2e4'])).toMatchObject({ bot: 'Foe 1350', outcome: 'loss', opponent: 1350, accuracy: null })
  expect(fromPgn(ONE).human).toBe(null)
})
test('a file with two games', () => expect(splitPgn(`${ONE}\n\n${ONE}`)).toHaveLength(2))
test('chess.com: newest month first', async () => {
  const long = ONE.replace('2... Nc6', '2... Nc6 3. Bc4 Nf6 4. d3 d6 5. Nc3 Be7 6. a3 a6'), seen = []
  vi.stubGlobal('fetch', async (u) => { seen.push(u); return { ok: true, status: 200, json: async () => (u.endsWith('archives') ? { archives: ['m1', 'm2'] } : { games: [{ pgn: long, rules: 'chess', end_time: u === 'm2' ? 20 : 10 }, { pgn: long, rules: 'chess960', end_time: 9 }] }) } })
  const g = await gamesOf('chesscom', ' Me ')
  expect(seen).toEqual(['https://api.chess.com/pub/player/me/games/archives', 'm2', 'm1']); expect(g.map((x) => x.date)).toEqual([20000, 10000])
})
test('lichess', async () => {
  const line = JSON.stringify({ moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', clocks: [30003, 29900], createdAt: 5, winner: 'black', players: { white: { user: { name: 'Foe' }, rating: 1500 }, black: { user: { name: 'Me' }, rating: 1480 } } })
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: async () => `${line}\n` }))
  expect((await gamesOf('lichess', 'me'))[0]).toMatchObject({ human: 'black', tag: '0-1', clocks: { 0: 300 } })
})
test('no such player', async () => { vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 })); await expect(gamesOf('chesscom', 'x')).rejects.toThrow('no player') })

test('side lines inside side lines, comments and marks are skipped', () => { expect(fromPgn('[TimeControl "600+5"]\n\n1. e4! {good (really)} (1. d4 d5 (1... Nf6 2. c4) 2. c4) e5?! 2. Nf3 $1 Nc6 *')).toMatchObject({ sans: ['e4', 'e5', 'Nf3', 'Nc6'], inc: 5 }) })
