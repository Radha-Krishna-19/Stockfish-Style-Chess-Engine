import { useEffect, useRef } from 'react'
import { LABEL, isNotable } from '../lib/review'

/** The scoresheet. Click any move to see that position; `ply` counts moves already made. */
export default function Moves({ sans, reviews = [], ply, onPick, empty = 'Moves appear here.' }) {
  const box = useRef(null)
  useEffect(() => {
    const el = box.current?.querySelector('.cur')
    if (el) { const b = box.current; const top = el.offsetTop - b.offsetTop; if (top < b.scrollTop || top + el.offsetHeight > b.scrollTop + b.clientHeight) b.scrollTop = top - b.clientHeight / 2 }
  }, [ply, sans.length])
  return (
    <ol className="moves" aria-label="Moves" ref={box}>
      {!sans.length && empty && <li className="muted empty">{empty}</li>}
      {sans.map((_, i) => i % 2 === 0 && (
        <li key={i}><span className="n">{i / 2 + 1}.</span>
          {[i, i + 1].map((j) => {
            if (j >= sans.length) return <span key={j} />
            const l = isNotable(reviews[j]?.label) ? LABEL[reviews[j].label] : null
            return (
              <button key={j} className={ply === j + 1 ? 'cur' : ''} aria-current={ply === j + 1 || undefined} onClick={() => onPick(j + 1)}>
                {sans[j]}{l && <span className="mini" style={{ background: l.color, color: l.ink }} title={l.name}>{l.icon}</span>}
              </button>
            )
          })}
        </li>
      ))}
    </ol>
  )
}

/** `brief`: a good move gets one quiet paragraph, so the next question can lead. */
export function Verdict({ row, brief = false, people, children }) {
  const l = LABEL[row.label]
  if (brief && !isNotable(row.label)) {
    return <p className="verdict-brief"><span className="tag" style={{ background: l.color, color: l.ink }}>{l.icon}</span><span><b>{l.name}.</b> {row.text}{people && ` ${people}`}</span></p>
  }
  return (
    <div className="verdict">
      <p className="verdict-head"><span className="tag" style={{ background: l.color, color: l.ink }}>{l.icon}</span><b>{row.san}</b><span className="muted">{l.name}</span></p>
      <p>{row.text}{people && <span className="people"> {people}</span>}</p>
      {children}
    </div>
  )
}

const firstSentence = (t) => (t.match(/^.*?[.!?](?=\s+[A-Z(]|$)/) || [t])[0]
/** One line about one move. */
export function Comment({ row, onShow, children }) {
  const l = LABEL[row.label]
  return <p className="comment"><span className="tag" style={{ background: l.color, color: l.ink }}>{l.icon}</span><span><b>{row.san}</b> {firstSentence(row.text).replace(new RegExp(`^${row.san.replace(/[+#=]/g, '\\$&')} `), '')} {onShow && <button className="text" onClick={onShow}>Show {row.best_san}</button>}{children}</span></p>
}
