import { pieceSrc } from '../lib/theme'
import { useLook } from './Board'
const fmt = (s) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}` }

/** A face, or a chess piece for those who have none. */
export function Face({ who, side = 'white', size }) {
  const [look] = useLook()
  return <span className={`face ${side}`} style={size ? { width: size, height: size } : undefined} aria-hidden="true"><img key={who.face} src={pieceSrc(side[0] + (who.face || 'P'))} alt="" /></span>
}
export const YOU = { name: 'You', face: 'K' }

/** The strip above and below the board: who it is, what they captured, their clock. */
export default function Player({ side, who, lost = [], lead = 0, time = null, active, thinking, says }) {
  const [look] = useLook()
  const taken = side === 'white' ? 'b' : 'w'
  return (
    <div className="player">
      <Face who={who} side={side} />
      <span className="who"><span><b>{who.name}</b>{(who.rating || who.tag) && <span className="muted"> ({who.rating || who.tag})</span>}{thinking && <span className="dots" aria-label="thinking"><i /><i /><i /></span>}</span>
        <span className="lost" aria-label={lost.length ? `Captured ${lost.length} pieces` : undefined}>{lost.map((p, i) => <img key={i} className={p === lost[i - 1] ? 'same' : ''} src={pieceSrc(taken + p.toUpperCase())} alt="" />)}{lead > 0 && <em>+{lead}</em>}</span></span>
      {says && <q className="says" key={says} role="status">{says}</q>}
      {time !== null && <span className={`clock ${active ? 'run' : ''} ${time < 20 ? 'low' : ''}`}>{fmt(time)}</span>}
    </div>
  )
}
