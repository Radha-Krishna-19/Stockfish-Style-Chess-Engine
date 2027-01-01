import { Fragment, useEffect, useRef } from 'react'
import { LABEL, isNotable } from '../lib/review'
import Sign from './Sign'

/** The scoresheet. Click any move to see that position; `ply` counts moves already made. `branch` is a line being tried out. */
export default function Moves({ sans, reviews = [], ply, onPick, branch, empty = 'Moves appear here.' }) {
  const box = useRef(null)
  // the list stays where it is; it moves only when the current move is out of sight, and only just enough
  useEffect(() => {
    const b = box.current
    if (!b) return undefined
    const keep = () => {
      const el = b.querySelector('.cur')
      if (!el) { if (ply === 0) b.scrollTop = 0; return }
      const top = el.offsetTop, end = top + el.offsetHeight
      if (top < b.scrollTop) b.scrollTop = top - 2
      else if (end > b.scrollTop + b.clientHeight) b.scrollTop = end - b.clientHeight + 2
    }
    keep()
    const ro = new ResizeObserver(keep); ro.observe(b)           // the list shrinks when something above it grows
    return () => ro.disconnect()
  }, [ply, sans.length, branch?.at, branch?.from, branch?.sans.length])
  const lastRow = sans.length ? sans.length - 1 - ((sans.length - 1) % 2) : 0
  const tried = (i) => branch && Math.min(branch.from - (branch.from % 2), lastRow) === i && (
    <li className="branch">{branch.sans.map((s, k) => {
      const at = branch.from + k
      return <button key={k} className={branch.at === k + 1 ? 'cur' : ''} onClick={() => branch.onPick(k + 1)}>{(at % 2 === 0 || !k) && <span className="n">{Math.floor(at / 2) + 1}{at % 2 ? '…' : '.'}</span>}{s}</button>
    })}</li>)
  return (
    <ol className="moves" aria-label="Moves" ref={box}>
      {!sans.length && empty && <li className="muted empty">{empty}</li>}
      {sans.map((_, i) => i % 2 === 0 && (
        <Fragment key={i}><li><span className="n">{i / 2 + 1}.</span>
          {[i, i + 1].map((j) => {
            if (j >= sans.length) return <span key={j} />
            const l = isNotable(reviews[j]?.label) ? LABEL[reviews[j].label] : null
            return (
              <button key={j} className={ply === j + 1 ? 'cur' : ''} aria-current={ply === j + 1 || undefined} onClick={() => onPick(j + 1)}>
                {sans[j]}{l && <span className="mini" style={{ '--sign': l.color }} title={l.name}><Sign label={l.key} /></span>}
              </button>
            )
          })}
        </li>{tried(i)}</Fragment>
      ))}
    </ol>
  )
}

const firstSentence = (t) => (t.match(/^.*?[.!?](?=\s+[A-Z(]|$)/) || [t])[0]
/** One line about one move. */
export function Comment({ row, onShow, children }) {
  const l = LABEL[row.label]
  return <p className="comment"><span className="tag" style={{ '--sign': l.color }}><Sign label={l.key} /></span><span><b>{row.san}</b> {firstSentence(row.text).replace(new RegExp(`^${row.san.replace(/[+#=]/g, '\\$&')} `), '')} {onShow && <button className="text" onClick={onShow}>Show {row.best_san}</button>}{children}</span></p>
}
