import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

// All movement stops for people who have turned animations off on their computer.
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Change the page inside a view transition: the side panel slides the way you moved, the board stays. */
export function glide(change, way = 1) {
  if (calm() || !document.startViewTransition) { change(); return }
  document.documentElement.dataset.way = way < 0 ? 'up' : 'down'
  const t = document.startViewTransition(() => flushSync(change))
  t.ready.catch(() => {}); t.finished.catch(() => {})       // a newer change may cut this one short
}

/** A number that counts up to its value. */
export function useCount(to, ms = 700) {
  const [n, setN] = useState(calm() ? to : 0)
  useEffect(() => {
    if (to === null || calm()) { setN(to); return undefined }
    let id, from = null, was = 0
    setN((x) => { was = x || 0; return was })
    const step = (t) => { from ??= t; const k = Math.min(1, (t - from) / ms); setN(was + (to - was) * (1 - (1 - k) ** 3)); if (k < 1) id = requestAnimationFrame(step) }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [to, ms])
  return to === null ? null : n ?? to
}

/** Squares that differ between two positions. */
export function changed(a, b) {
  const open = (f) => (f || '').split(' ')[0].replace(/\d/g, (d) => '.'.repeat(d)).replaceAll('/', '')
  const x = open(a), y = open(b)
  let n = 0
  for (let i = 0; i < 64; i++) if (x[i] !== y[i]) n++
  return n
}
