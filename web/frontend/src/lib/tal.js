import { read, write } from './store'

// Sharp openings to start a Tal game from: [name, you play, moves].
export const SHARP = [
  ['King\'s Gambit', 'white', 'e4 e5 f4 exf4 Nf3'], ['Evans Gambit', 'white', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4'], ['Danish Gambit', 'white', 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2'],
  ['Smith-Morra Gambit', 'white', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3'], ['Alien Gambit', 'white', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7 Nf3'], ['Fried Liver Attack', 'white', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+'],
  ['Vienna Gambit', 'white', 'e4 e5 Nc3 Nf6 f4'], ['Scotch Gambit', 'white', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 O-O'], ['Yugoslav Attack', 'white', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4'],
  ['Marshall Attack', 'black', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6'], ['Modern Benoni', 'black', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6'],
  ['King\'s Indian', 'black', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'], ['Budapest Gambit', 'black', 'd4 Nf6 c4 e5 dxe5 Ng4'], ['Najdorf', 'black', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
].map(([name, side, line]) => ({ name, side, line: line.split(' ') }))

/** What happened with sacrifices in one game: found, missed, and played though they did not work. */
export function sacrificesOf(g) {
  const out = { found: [], missed: [], early: [] }
  const white = g.human === 'white', from = g.start?.length || 0
  for (let i = from; i < g.moves.length; i++) {
    if ((i % 2 === 0) !== white) continue
    const row = g.reviews[i], chance = g.chances?.[i]
    if (!row) continue
    if (row.sacrifice === 'sound' || chance?.uci === row.uci) out.found.push({ ply: i + 1, san: row.san })
    else if (row.sacrifice && row.loss > 5) out.early.push({ ply: i + 1, san: row.san })
    else if (chance && row.loss > 5) out.missed.push({ ply: i + 1, san: chance.san })
  }
  return out
}
export function fileTal(g, outcome) {
  const s = sacrificesOf(g), all = read('talgames', [])
  write('talgames', [{ id: g.id, date: Date.now(), outcome, found: s.found.length, missed: s.missed.length, early: s.early.length }, ...all.filter((x) => x.id !== g.id)].slice(0, 100))
}

// ---- a rating for solving, moved by each first try ---------------------------------------
export const RATE = { r: 1200, n: 0, streak: 0, best: 0, seen: [] }
export function rate(was, item, ok) {
  const expected = 1 / (1 + 10 ** ((item.rating - was.r) / 400))
  const r = Math.max(100, Math.round(was.r + (was.n < 20 ? 40 : 20) * ((ok ? 1 : 0) - expected)))
  const streak = ok ? was.streak + 1 : 0
  return { r, n: was.n + 1, streak, best: Math.max(was.best, streak), seen: [item.id, ...was.seen].slice(0, 1500) }
}
