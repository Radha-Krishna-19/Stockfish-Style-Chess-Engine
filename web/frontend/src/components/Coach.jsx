import { useEffect } from 'react'
import { Verdict } from './Moves'

export const short = (name) => name.replace(/^.*: /, '')

/** Attackers against defenders around the enemy king: is there enough wood for a fire? */
export function AttackMeter({ attack, foe }) {
  const a = attack.attackers.length, d = attack.defenders.length
  const word = a === 0 ? 'nobody is attacking yet' : d - a > 2 ? 'too early' : a > d ? 'you outnumber them' : a === d ? 'one more piece tips it' : `bring ${d - a + 1} more`
  return (
    <div className="meter" role="img" aria-label={`${a} pieces attacking ${foe}'s king, ${d} defending`}>
      <span>Attack on the king</span>
      <span className="pips"><span className="att">{Array.from({ length: a }, (_, i) => <i key={i} />)}</span><b>{a} v {d}</b><span className="def">{Array.from({ length: d }, (_, i) => <i key={i} />)}</span></span>
      <span className="muted">{word}</span>
    </div>
  )
}

/** What the coach can say before your move: one question, then hints one step at a time. */
export function guide(look, { foe, youLeft }) {
  if (!look) return null
  const plan = look.lesson, lesson = plan?.next?.length ? plan : null
  const hints = lesson
    ? [{ text: `Which piece? Look at ${lesson.next[0].uci.slice(0, 2)}.`, square: lesson.next[0].uci.slice(0, 2) }, { text: `${lesson.next[0].text}${lesson.note ? ` ${lesson.note}` : ''}`, move: lesson.next[0].uci }]
    : look.hints
  const question = plan?.stage === 'line' && lesson ? `What comes next in the ${short(plan.name)}?`
    : plan?.stage === 'left' ? youLeft ? 'This is no longer the opening you chose, so play it on its merits.' : `${foe} avoided the ${short(plan.name)}. That happens in real games. What is your plan now?`
      : lesson ? 'You are still in known theory. What is the best move here?'
        : plan?.reached ? `Theory ends here. ${look.question}` : look.question
  return { hints, question, plan, lesson, threat: lesson ? null : look.threat, best: lesson?.next[0].uci || look.best }
}

/** The replies your opponent could have chosen instead, in an opening lesson. */
export function Others({ list, foe, onAgain }) {
  return (
    <p className="others">
      {list.length > 0 && <span>{foe} could also play {list.map((o, i) => <span key={o.uci}>{i > 0 && (i === list.length - 1 ? ' or ' : ', ')}<b className={o.met ? 'met' : ''} title={o.met ? 'You have faced this one' : 'You have not faced this one yet'}>{o.san}</b></span>)}. </span>}
      <button className="text" onClick={onAgain}>Try another variation</button>
    </p>
  )
}

export function Keys({ map }) {
  useEffect(() => {
    const k = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
      const f = map[e.key.toLowerCase()]
      if (f) { e.preventDefault(); f() }
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })
  return null
}

/** A bad move, caught before the opponent answers it. */
export function Warning({ row, opening, people }) {
  const off = row.off_line
  return off
    ? <div className="verdict" role="alert"><p className="verdict-head"><b>{row.san}</b><span className="muted">leaves the {short(opening)}</span></p><p>The line goes {off.map((n) => n.san).join(' or ')} here. {off[0].text}</p></div>
    : <div role="alert"><Verdict row={row} people={people} /></div>
}
