async function post(path, body, signal) {
  const res = await fetch((import.meta.env.VITE_API || '') + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`)
  return data
}

export const getPosition = (moves, signal) => post('/api/position', { moves }, signal)
export const getBestMove = (moves, level, signal) => post('/api/bestmove', { moves, level }, signal)
export const analyse = ({ fen, moves = [], movetime_ms = 400 }, signal) => post('/api/analyse', { fen: fen || undefined, moves, movetime_ms }, signal)
export const positionOf = ({ fen, moves = [] }, signal) => post('/api/position', { fen: fen || undefined, moves }, signal)
export const sanToUci = (san, fen) => post('/api/san-to-uci', { san, fen: fen || undefined })
