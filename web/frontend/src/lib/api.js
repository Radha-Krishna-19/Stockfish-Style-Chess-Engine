async function post(path, body, signal) {
  const res = await fetch(path, {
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
