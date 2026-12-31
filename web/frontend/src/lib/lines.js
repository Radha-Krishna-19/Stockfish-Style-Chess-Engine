import { useEffect, useState } from 'react'
import { positionOf } from './api'
import { think, toWin } from './coach'

/** Stockfish's best lines for the position after `moves`, best winning try first. Scores are White's. */
export function useLines(moves, on) {
  const [out, setOut] = useState(null)
  const key = moves.join(' ')
  useEffect(() => {
    if (!on) { setOut(null); return undefined }
    const ctl = new AbortController(), { signal } = ctl, sign = moves.length % 2 ? -1 : 1
    const show = async (t) => {
      const lines = toWin(t).lines.filter((l, i, all) => all.findIndex((x) => x.uci === l.uci) === i).slice(0, 3)
      const said = await Promise.all(lines.map((l) => positionOf({ moves: [...moves, ...l.pv.slice(0, 8)] }, signal).then((p) => ({ uci: l.uci, cp: sign * l.score, text: p.san.slice(moves.length).join(' ') }))))
      if (!signal.aborted) setOut({ key, lines: said })
    }
    // a moment's grace, so stepping quickly through moves does not start a search for each
    const id = setTimeout(async () => {
      try {
        const quick = await think({ moves, ms: 350, lines: 4, signal }); await show(quick)
        if (quick.lines.length) await show(await think({ moves, ms: 2000, lines: 4, signal }))
      } catch { /* stopped, or no engine here: the panel stays empty */ }
    }, 120)
    return () => { clearTimeout(id); ctl.abort() }
  }, [key, on])         // eslint-disable-line react-hooks/exhaustive-deps
  return out?.key === key ? out.lines : null
}
