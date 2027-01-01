import { useEffect, useState } from 'react'
import { positionOf } from './api'
import { thinkLines } from './coach'

const seen = new Map()         // positions already looked at, so stepping back shows them at once
/** Stockfish's three best lines for the position after `moves`: [{uci, cp, pv, sans}]. Scores are White's. Null while it starts. */
export function useLines(moves, on = true) {
  const key = moves.join(' ')
  const [out, setOut] = useState(null)
  useEffect(() => {
    if (!on) { setOut(null); return undefined }
    const ctl = new AbortController(), { signal } = ctl, sign = moves.length % 2 ? -1 : 1
    const show = async (t, done) => {
      const lines = t.lines.filter((l, i, all) => all.findIndex((x) => x.uci === l.uci) === i).slice(0, 3)     // a search cut short can name a move twice
      const said = await Promise.all(lines.map((l) => positionOf({ moves: [...moves, ...l.pv.slice(0, 10)] }, signal).then((p) => ({ uci: l.uci, cp: sign * l.score, pv: l.pv.slice(0, 10), sans: p.san.slice(moves.length) }))))
      if (signal.aborted) return
      if (done) { seen.set(key, said); if (seen.size > 300) seen.delete(seen.keys().next().value) }
      setOut({ key, lines: said })
    }
    if (seen.has(key)) { setOut({ key, lines: seen.get(key) }); return undefined }
    // a moment's grace, so stepping quickly through moves does not start a search for each
    const id = setTimeout(async () => {
      try {
        const quick = await thinkLines(moves, 300, signal); await show(quick, !quick.lines.length)
        if (quick.lines.length) await show(await thinkLines(moves, 2500, signal), true)
      } catch { /* stopped, or no engine here */ }
    }, 90)
    return () => { clearTimeout(id); ctl.abort() }
  }, [key, on])         // eslint-disable-line react-hooks/exhaustive-deps
  return out?.key === key ? out.lines : null
}
