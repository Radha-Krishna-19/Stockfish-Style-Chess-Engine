import { recentOpenings, write } from './store'

export const CLOCKS = [['none', 'No clock', 0, 0], ['1+0', '1 min', 60, 0], ['3+2', '3 | 2', 180, 2], ['5+0', '5 min', 300, 0], ['10+0', '10 min', 600, 0], ['15+10', '15 | 10', 900, 10]]

/** A fresh game. mode: 'play', 'lesson' (an opening) or 'tal' (starts from `moves`). */
export function newGame({ bot, human, clockId = 'none', coach = 'off', opening = null, variations = true, mode = 'play', moves = [], talk = true, people = false, blind = null, help = null }) {
  const side = human === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : human
  const c = CLOCKS.find((x) => x[0] === clockId) || CLOCKS[0]
  write('clock', { white: c[2], black: c[2] })
  const g = { id: Date.now(), bot, human: side, clockId: c[0], coach, opening, variations, mode, talk, people, blind, help, inc: c[3], said: {}, shows: 0, start: moves, moves, recent: recentOpenings(), reviews: {}, options: {}, chances: {}, ended: null, saved: false }
  write('game', g)
  return g
}
export const rematch = (g) => newGame({ ...g, moves: g.start || [] })
