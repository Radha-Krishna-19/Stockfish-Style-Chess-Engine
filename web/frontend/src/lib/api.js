const BASE = import.meta.env.VITE_API || ''

async function answer(res) {
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : `The server could not answer (${res.status}).`)
  return data
}
async function send(path, init) {
  let res
  try { res = await fetch(BASE + path, init) } catch (e) {
    if (e.name === 'AbortError') throw e
    throw new Error('Cannot reach the engine. Is the server still running?')
  }
  return answer(res)
}
const post = (path, body, signal) => send(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
const get = (path) => send(path)

export const positionOf = ({ fen, moves = [] }, signal) => post('/api/position', { fen, moves }, signal)
export const botMove = (body, signal) => post('/api/bestmove', body, signal)
export const analyse = ({ fen, moves = [], movetime_ms = 400 }, signal) => post('/api/analyse', { fen, moves, movetime_ms }, signal)
export const sanToUci = (san, fen) => post('/api/san-to-uci', { san, fen })
export const coachLook = ({ fen, moves, opening, movetime_ms }, signal) => post('/api/coach/look', { fen, moves, opening, movetime_ms }, signal)
export const coachReview = ({ fen, moves, opening, movetime_ms }, signal) => post('/api/coach/review', { fen, moves, opening, movetime_ms }, signal)
export const coachWords = (body, signal) => post('/api/coach/words', body, signal)
export const coachExplain = (body, signal) => post('/api/coach/explain', body, signal)
export const maiaMove = (body, signal) => post('/api/maia/move', body, signal)
export const maiaStyle = (moves, signal) => post('/api/maia/style', { moves }, signal)
export const maiaReplies = (body, signal) => post('/api/maia/replies', body, signal)
export const zeroMove = (body, signal) => post('/api/zero/move', body, signal)
export const zeroInfo = () => get('/api/zero')
export const trainingState = () => get('/api/zero/training')
export const startTraining = (minutes) => post('/api/zero/training/start', { minutes })
export const stopTraining = () => post('/api/zero/training/stop', {})
export const nextPuzzle = (set, rating, seen, more) => post('/api/train/next', { set, rating, seen, ...more })
export const openingLesson = (name, side, signal) => post('/api/opening-lesson', { name, side }, signal)
export const rookEndgame = (fen, signal, test = false) => post('/api/rook-endgame', { fen, test }, signal)
export const endgamePractice = (body) => post('/api/endgame-practice', body)
let lessons
export const endgameLessons = () => (lessons ||= get('/api/endgame-lessons').catch((e) => { lessons = null; throw e }))
export const endgame = (body, signal) => post('/api/endgame', body, signal)
let tal
export const talGames = () => (tal ||= get('/api/train/tal').then((r) => r.games).catch((e) => { tal = null; throw e }))
let openings, bots
export const listOpenings = () => (openings ||= get('/api/openings').catch((e) => { openings = null; throw e }))
export const listBots = () => (bots ||= get('/api/bots').catch((e) => { bots = null; throw e }))
