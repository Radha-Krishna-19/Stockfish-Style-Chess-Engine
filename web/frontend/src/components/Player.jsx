const GLYPH = { q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
const fmt = (s) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}` }

/** The strip above and below the board: who it is, what they captured, their clock. */
export default function Player({ side, name, rating, lost = [], lead = 0, time = null, active, thinking }) {
  return (
    <div className={`player ${active ? 'on' : ''}`}>
      <span className={`avatar ${side}`} aria-hidden="true">♚</span>
      <b>{name}</b>{rating && <span className="muted">({rating})</span>}
      <span className="lost" aria-label={lost.length ? `Captured ${lost.length} pieces` : undefined}>{lost.map((p, i) => <i key={i} className={p === lost[i - 1] ? 'same' : ''}>{GLYPH[p]}</i>)}{lead > 0 && <em>+{lead}</em>}</span>
      {thinking && <span className="dots" aria-label="thinking"><i /><i /><i /></span>}
      {time !== null && <span className={`clock ${active ? 'run' : ''} ${time < 20 ? 'low' : ''}`}>{fmt(time)}</span>}
    </div>
  )
}
