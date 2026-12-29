import { useSyncExternalStore } from 'react'

// Everything the app remembers lives in this browser. Storage can be blocked or full,
// so every access is guarded and the app keeps working from memory.
const cache = new Map()
const listeners = new Set()

export function read(key, fallback) {
  if (cache.has(key)) return cache.get(key)
  let v = fallback
  try { const raw = localStorage.getItem(`chess.${key}`); if (raw !== null) v = JSON.parse(raw) } catch { /* blocked or damaged: use the default */ }
  cache.set(key, v)
  return v
}

export function write(key, value) {
  cache.set(key, value)
  try { localStorage.setItem(`chess.${key}`, JSON.stringify(value)) } catch { /* keep the copy in memory */ }
  listeners.forEach((f) => f())
}

export function useStored(key, fallback) {
  const value = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, () => read(key, fallback))
  const set = (next) => write(key, typeof next === 'function' ? next(read(key, fallback)) : next)
  return [value, set]
}

// ---- games played -----------------------------------------------------------
export function saveGame(game) {
  const all = read('games', [])
  write('games', [game, ...all.filter((g) => g.id !== game.id)].slice(0, 200))
}

// Openings of the last few games, newest first: the bots steer away from these.
export const recentOpenings = () => read('games', []).slice(0, 6).map((g) => g.opening).filter(Boolean)

// ---- positions worth another try --------------------------------------------
export function saveMistake(m) {
  const all = read('mistakes', [])
  const id = `${m.fen.split(' ').slice(0, 4).join(' ')}`
  write('mistakes', [{ ...m, id, solved: false }, ...all.filter((x) => x.id !== id)].slice(0, 150))
}
export const markSolved = (id) => write('mistakes', read('mistakes', []).map((m) => (m.id === id ? { ...m, solved: true } : m)))

// ---- opening lessons: which replies you have already faced, position by position --------
// { opening: { position: { o: [replies possible], m: { reply: times met } } } }
const spot = (fen) => fen.split(' ').slice(0, 3).join(' ')
export const metAt = (opening, fen) => read('courses', {})[opening]?.[spot(fen)]?.m || {}
export function saveMet(opening, fen, options, uci) {
  if (!options?.length) return
  const all = read('courses', {}), mine = all[opening] || {}, k = spot(fen), was = mine[k]?.m || {}
  write('courses', { ...all, [opening]: { ...mine, [k]: { o: options.map((x) => x.uci), m: { ...was, [uci]: (was[uci] || 0) + 1 } } } })
}
export function coverage(opening) {
  const spots = Object.values(read('courses', {})[opening] || {})
  return { met: spots.reduce((n, s) => n + s.o.filter((u) => s.m[u]).length, 0), known: spots.reduce((n, s) => n + s.o.length, 0) }
}
