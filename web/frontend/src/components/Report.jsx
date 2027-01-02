import { useEffect, useMemo, useState } from 'react'
import { maiaStyle } from '../lib/api'
import { estimate, ratingText } from '../lib/rating'
import { accuracyOf, countLabels, LABELS, phases } from '../lib/review'
import { Count } from '../views/Play'
import Sign from './Sign'

const PHASES = [['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame']]
/** The whole game at a glance, before going through it: accuracy, every sign counted, and how each phase went.
 * onPick(label, white): go to the next move of that kind. */
export default function Report({ moves, helped, engine, rows, fens, names, result, ready, total, graph, onPick, onStart, mistakes, onTalk }) {
  const white = countLabels(rows, true), black = countLabels(rows, false), part = useMemo(() => phases(rows, fens || []), [rows, fens])
  const most = Math.max(1, ...Object.values(white), ...Object.values(black)), done = ready >= total
  // the estimate needs the whole game. An engine does not play like a person, so it gets none
  const [style, setStyle] = useState(null)
  useEffect(() => { const ctl = new AbortController(); maiaStyle(moves, ctl.signal).then(setStyle).catch(() => {}); return () => ctl.abort() }, [moves])
  const played = (s) => (done && style && engine !== s ? estimate(rows, style[s], s === 'white') : null), rated = { white: played('white'), black: played('black') }
  const cell = (key, n, side) => <button disabled={!n} aria-label={`${n} ${key} by ${side}`} style={{ '--share': n / most }} onClick={() => onPick(key, side === 'white')}>{n}</button>
  return (
    <>
      <header className="report-head">{['white', 'black'].map((s) => (
        <div key={s} className={s}><span>{names[s]}</span><b><Count to={accuracyOf(rows, s === 'white')} /></b><em>{result?.[s]}</em></div>))}<p>Accuracy</p></header>
      <div className={`played ${done && style ? '' : 'wait'}`}><b>{done ? ratingText(rated.white) : ''}</b><span title="From the moves alone, on the scale of the opponents here. One game can be off by 200 points.">Estimated rating{helped && <small>{helped === 'white' ? '← with hints' : 'with hints →'}</small>}</span><b>{done ? ratingText(rated.black) : ''}</b></div>
      {graph}
      <div className="report">
        <ul className="counts">{LABELS.filter((l) => white[l.key] || black[l.key]).map((l) => (
          <li key={l.key} style={{ '--sign': l.color }} className={white[l.key] || black[l.key] ? '' : 'none'}>{cell(l.key, white[l.key], 'white')}<span className="tag"><Sign label={l.key} /></span><span className="what">{l.name}</span>{cell(l.key, black[l.key], 'black')}</li>))}</ul>
        <ul className="phases">{PHASES.map(([k, l]) => <li key={k}><b>{part[k].white?.toFixed(0) ?? '–'}</b><span>{l}</span><b>{part[k].black?.toFixed(0) ?? '–'}</b></li>)}</ul>
      </div>
      <div className="report-foot">{mistakes === null ? <button className="go big" onClick={onStart} autoFocus>Start review</button> : <>
        <button className="go big" onClick={mistakes ? onTalk : onStart} disabled={!done} autoFocus>{!done ? `Checking move ${Math.ceil((ready + 1) / 2)} of ${Math.ceil(total / 2)}` : mistakes ? `Go through ${mistakes === 1 ? 'your mistake' : `all ${mistakes} mistakes`}` : 'No mistakes. See the game'}</button>
        {(mistakes > 0 || !done) && <button className="text" onClick={onStart}>Look at every move instead</button>}</>}</div>
    </>
  )
}
