import { formatScore } from '../lib/game'

/** The engine's three best lines. ply: half-moves already made. onPick(pv, n): put the first n moves of a line on the board; without it the lines are only to read. */
export default function Lines({ lines, ply, onPick }) {
  return (
    <ol className="engine-lines" aria-label="Engine lines">
      {[0, 1, 2].map((i) => {
        const l = lines?.[i]
        if (!l) return <li key={i} className="wait">{!lines ? <i /> : i === 0 && !lines.length ? <span>The game is over here.</span> : null}</li>
        return (
          <li key={i}><b className={l.cp <= -5 ? 'black' : ''}>{formatScore(l.cp)}</b>
            <span>{l.sans.map((san, k) => {
              const at = ply + k
              return <button key={k} tabIndex={k ? -1 : 0} disabled={!onPick} onClick={() => onPick(l.pv, k + 1)}>{(at % 2 === 0 || !k) && <i>{Math.floor(at / 2) + 1}{at % 2 ? '…' : '.'}</i>}{san}</button>
            })}</span></li>)
      })}
    </ol>
  )
}
