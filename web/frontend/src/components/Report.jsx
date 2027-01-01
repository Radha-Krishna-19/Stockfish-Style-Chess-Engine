import { useMemo } from 'react'
import { accuracyOf, countLabels, LABELS, phases } from '../lib/review'
import { Count } from '../views/Play'
import Sign from './Sign'

const PHASES = [['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame']]
/** The whole game at a glance, before going through it: accuracy, every sign counted, and how each phase went.
 * onPick(label, white): go to the next move of that kind. */
export default function Report({ rows, fens, names, result, ready, total, graph, onPick, onStart }) {
  const white = countLabels(rows, true), black = countLabels(rows, false), part = useMemo(() => phases(rows, fens || []), [rows, fens])
  const most = Math.max(1, ...Object.values(white), ...Object.values(black)), done = ready >= total
  const cell = (key, n, side) => <button disabled={!n} aria-label={`${n} ${key} by ${side}`} style={{ '--share': n / most }} onClick={() => onPick(key, side === 'white')}>{n}</button>
  return (
    <>
      <header className="report-head">{['white', 'black'].map((s) => (
        <div key={s} className={s}><span>{names[s]}</span><b><Count to={accuracyOf(rows, s === 'white')} /></b><em>{result?.[s]}</em></div>))}<p>Accuracy</p></header>
      {graph}
      <div className="report">
        <ul className="counts">{LABELS.filter((l) => l.key !== 'forced' || white.forced || black.forced).map((l) => (
          <li key={l.key} style={{ '--sign': l.color }} className={white[l.key] || black[l.key] ? '' : 'none'}>{cell(l.key, white[l.key], 'white')}<span className="tag"><Sign label={l.key} /></span><span className="what">{l.name}</span>{cell(l.key, black[l.key], 'black')}</li>))}</ul>
        <ul className="phases">{PHASES.map(([k, l]) => <li key={k}><b>{part[k].white?.toFixed(0) ?? '–'}</b><span>{l}</span><b>{part[k].black?.toFixed(0) ?? '–'}</b></li>)}</ul>
      </div>
      <div className="report-foot"><button className="go big" onClick={onStart} autoFocus>Start review</button>{!done && <p className="muted small">Checking move {Math.ceil((ready + 1) / 2)} of {Math.ceil(total / 2)}…</p>}</div>
    </>
  )
}
