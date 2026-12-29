import { useEffect, useState } from 'react'
import { listOpenings } from '../lib/api'

const KINDS = [['all', 'All'], ['gambit', 'Gambits'], ['sharp', 'Sharp'], ['solid', 'Solid']]

/** Search and choose one opening to learn. */
export default function OpeningPicker({ value, onPick }) {
  const [all, setAll] = useState(null)
  const [error, setError] = useState('')
  const [kind, setKind] = useState('gambit')
  const [q, setQ] = useState('')
  useEffect(() => { listOpenings().then(setAll).catch((e) => setError(e.message)) }, [])
  if (error) return <p className="error">{error}</p>
  if (!all) return <p className="muted">Loading the opening book…</p>
  const found = all.filter((o) => (q ? `${o.name} ${o.moves}`.toLowerCase().includes(q.toLowerCase()) : kind === 'all' || o.kind === kind))
  return (
    <div className="picker">
      <div className="picker-top">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: alien, sicilian…" aria-label="Search openings" />
        <div className="seg">{KINDS.map(([k, l]) => <button key={k} aria-pressed={!q && kind === k} onClick={() => { setKind(k); setQ('') }}>{l}</button>)}</div>
      </div>
      <ul className="picker-list" aria-label="Openings">
        {found.map((o) => (
          <li key={o.name}><button aria-pressed={value?.name === o.name} onClick={() => onPick(o)}>
            <span className={`swatch ${o.side}`} title={`You play ${o.side}`} /><b>{o.name}</b><span className="muted small">{o.moves}</span></button></li>
        ))}
        {!found.length && <li className="muted">No opening in the book matches “{q}”.</li>}
      </ul>
      {value && <p className="picker-note">{value.note || `You play ${value.side}. The bot follows the line so you can learn it move by move.`}</p>}
    </div>
  )
}
