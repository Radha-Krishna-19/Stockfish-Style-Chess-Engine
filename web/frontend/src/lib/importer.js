// Bringing in games played somewhere else: pasted PGN, or the public games of a Chess.com or Lichess account.
import { sansFromPgn } from './review'

const header = (pgn, name) => pgn.match(new RegExp(`\\[${name} "([^"]*)"\\]`))?.[1] || ''
const seconds = (t) => t.split(':').reduce((n, x) => n * 60 + Number(x), 0)
/** Seconds left after each move, when the PGN has them: {0: 598, 1: 597, ...} */
export const clocksFrom = (pgn) => Object.fromEntries([...pgn.matchAll(/\[%clk ([\d:.]+)\]/g)].map((m, i) => [i, Math.round(seconds(m[1]))]))
/** A PGN file can hold many games. */
export const splitPgn = (text) => text.replace(/\r/g, '').split(/\n(?=\[Event )/).map((t) => t.trim()).filter((t) => sansFromPgn(t).length)
const outcomeOf = (tag, human) => (tag === '1/2-1/2' ? 'draw' : tag === '1-0' || tag === '0-1' ? ((tag === '1-0') === (human === 'white') ? 'win' : 'loss') : 'draw')

/** One game out of PGN text. `user` decides which side you were; without it, human is null and the page asks. */
export function fromPgn(pgn, user) {
  const white = header(pgn, 'White'), black = header(pgn, 'Black'), me = user?.toLowerCase()
  const human = me && white.toLowerCase() === me ? 'white' : me && black.toLowerCase() === me ? 'black' : null, tag = header(pgn, 'Result') || '*'
  const rating = (side) => Number(header(pgn, `${side}Elo`)) || null
  const inc = header(pgn, 'TimeControl').match(/^\d+(?:\+(\d+))?$/)
  return { sans: sansFromPgn(pgn), inc: inc ? Number(inc[1] || 0) : null, clocks: clocksFrom(pgn), white: white || 'White', black: black || 'Black', whiteElo: rating('White'), blackElo: rating('Black'), human, tag, date: Date.parse(header(pgn, 'UTCDate').replaceAll('.', '-') || header(pgn, 'Date').replaceAll('.', '-')) || null }
}
/** The same game as the Games page keeps it. moves: the uci moves, worked out by the server. */
export function asSaved(g, human, moves) {
  const foe = human === 'white' ? 'black' : 'white', rating = g[`${foe}Elo`]
  return { id: `in-${g.date || 0}-${moves.slice(0, 24).join('')}`, date: g.date || Date.now(), bot: rating ? `${g[foe]} ${rating}` : g[foe], opponent: rating, human, moves, sans: g.sans, reviews: {}, clocks: g.clocks, inc: g.inc ?? null, outcome: outcomeOf(g.tag, human), accuracy: null, opening: null, tag: g.tag, mode: 'import' }
}

const ask = async (url, init) => {
  let r
  try { r = await fetch(url, init) } catch { throw new Error('That site did not answer. Check your connection, or paste the game instead.') }
  if (r.status === 404) throw new Error('There is no player with that name.')
  if (!r.ok) throw new Error('That site is busy. Try again in a minute, or paste the game instead.')
  return r
}
const MOST = 20
async function chesscom(user) {
  const name = encodeURIComponent(user.toLowerCase()), { archives = [] } = await (await ask(`https://api.chess.com/pub/player/${name}/games/archives`)).json(), out = []
  for (const url of archives.reverse().slice(0, 4)) {                       // newest month first, until there are enough
    const { games = [] } = await (await ask(url)).json()
    for (const g of games.reverse()) if (g.pgn && g.rules === 'chess' && out.length < MOST) out.push({ ...fromPgn(g.pgn, user), date: g.end_time * 1000 })
    if (out.length >= MOST) break
  }
  return out
}
async function lichess(user) {
  const text = await (await ask(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${MOST}&clocks=true&perfType=bullet,blitz,rapid,classical`, { headers: { Accept: 'application/x-ndjson' } })).text()
  return text.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((g) => g.moves).map((g) => {
    const who = (s) => g.players[s].user?.name || (g.players[s].aiLevel ? `Stockfish level ${g.players[s].aiLevel}` : 'Anonymous')
    return { sans: g.moves.split(' '), inc: g.clock?.increment ?? null, clocks: Object.fromEntries((g.clocks || []).map((c, i) => [i, Math.round(c / 100)])), white: who('white'), black: who('black'), whiteElo: g.players.white.rating || null, blackElo: g.players.black.rating || null,
      human: who('white').toLowerCase() === user.toLowerCase() ? 'white' : 'black', tag: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2', date: g.createdAt }
  })
}
/** The newest games of an account. site: 'chesscom' or 'lichess'. */
export async function gamesOf(site, user) {
  const list = (await (site === 'lichess' ? lichess : chesscom)(user.trim())).filter((g) => g.human && g.sans.length > 9)
  if (!list.length) throw new Error('No normal games found for that name.')
  return list
}
