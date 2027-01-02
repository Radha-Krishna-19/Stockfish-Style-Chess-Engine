import { useEffect, useState } from 'react'
import { listOpenings } from '../lib/api'
import { coverage } from '../lib/store'

const KINDS = [['romantic', 'Attacking'], ['all', 'All'], ['gambit', 'Gambits'], ['sharp', 'Sharp'], ['solid', 'Solid']]

/** Search and choose one opening to learn. */
export default function OpeningPicker({ value, onPick }) {
  const [all, setAll] = useState(null)
  const [error, setError] = useState('')
  const [kind, setKind] = useState('romantic')
  const [q, setQ] = useState('')
  useEffect(() => { listOpenings().then(setAll).catch((e) => setError(e.message)) }, [])
  if (error) return <p className="error">{error}</p>
  if (!all) return <p className="muted">Loading the opening book…</p>
  const words = q.toLowerCase().replace(/defense/g, 'defence').split(/\s+/).filter(Boolean)
  const hits = all.filter((o) => (words.length ? words.every((w) => `${o.name} ${o.moves}`.toLowerCase().includes(w)) : o.featured && (kind === 'all' ? o.kind !== 'romantic' : o.kind === kind)))
  const found = hits.slice(0, 80)
  const seen = value ? coverage(value.name) : null
  return (
    <div className="picker">
      <div className="picker-top">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search all ${all.length.toLocaleString("en-IN")} openings`} aria-label="Search openings" />
        <div className="seg">{KINDS.map(([k, l]) => <button key={k} aria-pressed={!q && kind === k} onClick={() => { setKind(k); setQ('') }}>{l}</button>)}</div>
      </div>
      <ul className="picker-list" aria-label="Openings">
        {found.map((o) => (
          <li key={o.name}><button className={o.kind === 'romantic' && !o.pace ? 'whole' : ''} aria-pressed={value?.name === o.name} onClick={() => onPick(o)}>
            <span className={`swatch ${o.side}`} title={`Usually learned as ${o.side}`} /><b>{o.name.replace(/^Romantic: /, '')}{o.pace === 'fast' && <i className="fast">Fast games</i>}</b><span className="muted small">{o.against || o.moves}</span></button></li>
        ))}
        {hits.length > found.length && <li className="muted small">{hits.length - found.length} more. Keep typing to narrow it down.</li>}
        {!found.length && <li className="muted">No opening in the book matches “{q}”.</li>}
      </ul>
      {value && (value.note || seen.met > 0) && <p className="picker-note">{value.note}{seen.met > 0 && ` ${seen.met} of ${seen.known} replies met.`}</p>}
    </div>
  )
}
