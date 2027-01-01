import { FILES, SQUARES } from '../lib/vision'
import { BOARDS, pieceSrc } from '../lib/theme'
import { useLook } from './Board'

/** A board to answer on, for the vision drills. It shows only what it is given:
 * pieces {e4: 'P'}, marks {e4: 'right' | 'wrong' | 'lit' | 'goal' | 'step'}, notes {e4: '2'}, tint {e4: 0..1}. */
export default function Grid({ orientation = 'white', pieces = {}, marks = {}, notes = {}, tint, coords = false, onPick, label = 'Board' }) {
  const [look] = useLook()
  const list = orientation === 'white' ? SQUARES : [...SQUARES].reverse(), low = orientation === 'white' ? '1' : '8', left = orientation === 'white' ? 'a' : 'h'
  return (
    <div className="board-wrap">
      <div className="grid-board" role="group" aria-label={label} style={{ '--light': BOARDS[look.board].light, '--dark': BOARDS[look.board].dark }}>
        {list.map((s) => {
          const light = (FILES.indexOf(s[0]) + Number(s[1])) % 2 === 0, p = pieces[s]
          return (
            <button key={s} type="button" data-sq={s} tabIndex={-1} disabled={!onPick} className={`${light ? 'light' : ''} ${marks[s] || ''}`} aria-label={coords ? s : 'square'} onPointerDown={onPick ? (e) => { if (e.button === 0) onPick(s) } : undefined}>
              {tint && <i className="tint" style={{ opacity: tint[s] || 0 }} />}
              {p && <img src={pieceSrc((p === p.toUpperCase() ? 'w' : 'b') + p.toUpperCase())} alt="" draggable="false" />}
              {notes[s] && <em>{notes[s]}</em>}
              {coords && s[1] === low && <span className="f">{s[0]}</span>}{coords && s[0] === left && <span className="r">{s[1]}</span>}
            </button>)
        })}
      </div>
    </div>
  )
}
