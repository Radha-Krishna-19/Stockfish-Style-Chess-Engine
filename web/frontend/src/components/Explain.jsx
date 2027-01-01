import { useEffect, useState } from 'react'
import { LABEL } from '../lib/review'
import { peopleSay } from '../lib/coach'
import Icon from './Icon'
import Sign from './Sign'

/** Why a move got its label: the reason, the lines that prove it (click or play them on the board), and the pattern to remember.
 * ply: how many moves were made, this one included. shown: {k, at} for the line on the board, or null. */
export default function Explain({ row, why, ply, shown, onShow, failed }) {
  const l = LABEL[row.label]
  const [playing, setPlaying] = useState(null)
  const on = playing !== null && shown?.k === playing, length = why?.lines[playing]?.moves.length
  useEffect(() => {
    if (!on) return undefined
    if (shown.at >= length) { setPlaying(null); return undefined }
    const id = setTimeout(() => onShow(playing, shown.at + 1), 1300)
    return () => clearTimeout(id)
  }, [on, playing, shown?.at, length])       // eslint-disable-line react-hooks/exhaustive-deps
  const play = (k) => { if (on && playing === k) { setPlaying(null); return } setPlaying(k); onShow(k, 1) }
  return (
    <div className="say explain">
      <h2><span className="tag" style={{ '--sign': l.color }}><Sign label={l.key} /></span>{row.san}<span>{l.name}</span></h2>
      {why ? <p>{why.points.join(' ')}</p> : <p className="muted">{failed ? row.text : 'Working out why…'}</p>}
      {why?.lines.map((line, k) => {
        const active = shown?.k === k, step = active ? line.moves[shown.at - 1] : null, first = ply - line.back
        return (
          <div className={`proof ${active ? 'on' : ''}`} key={line.key}>
            <button className="proof-play" aria-label={`${on && playing === k ? 'Stop' : 'Play'}: ${line.title}`} onClick={() => play(k)}><Icon name={on && playing === k ? 'pause' : 'play'} size={16} /></button>
            <div><b>{line.title}</b>
              <p className="proof-moves">{line.moves.map((m, i) => {
                const at = first + i
                return <button key={i} className={active && shown.at === i + 1 ? 'cur' : ''} onClick={() => { setPlaying(null); onShow(k, i + 1) }}>{(at % 2 === 0 || !i) && <span className="n">{Math.floor(at / 2) + 1}{at % 2 ? '…' : '.'}</span>}{m.san}</button>
              })}</p>
              <p className="proof-note">{step && shown.at < line.moves.length ? step.note || `${step.white ? 'White' : 'Black'} plays ${step.san}.` : line.end}</p></div>
          </div>)
      })}
      {why && row.label !== 'tricky' && peopleSay(row) && <p className="muted people">{peopleSay(row)}</p>}
      {why?.pattern && <p className="pattern"><b>{why.pattern.name}</b> {why.pattern.detail} <span>{why.pattern.tip}</span></p>}
    </div>
  )
}
