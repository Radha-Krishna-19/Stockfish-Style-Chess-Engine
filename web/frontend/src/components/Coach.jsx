import { useEffect } from 'react'

export const short = (name) => name.replace(/^.*: /, '')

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
export const Others = ({ list, foe }) => <p className="muted">{foe} could also play {list.map((o, i) => <span key={o.uci}>{i > 0 && (i === list.length - 1 ? ' or ' : ', ')}<b>{o.san}</b></span>)}.</p>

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

export const BAD = ['inaccuracy', 'mistake', 'blunder', 'miss'], GOOD = ['best', 'excellent', 'good', 'great', 'brilliant', 'forced']
/** Real people leave the book. row: their move, judged. answer: your reply, once it is judged.
 * shown: what the coach sees, after a hint. first: this is where the book ended. */
export function Astray({ row, answer, foe, shown, first }) {
  const bad = BAD.includes(row.label)
  if (answer) {
    if (!bad) return <p><b>{answer.san}.</b> {GOOD.includes(answer.label) ? 'Good. Keep the plan going.' : answer.best_text || `${answer.best_san} was better.`}</p>
    return GOOD.includes(answer.label) ? <p><b>Right.</b> {answer.text}</p>
      : <p><b>{answer.best_san}</b> was the answer to {row.san}. {(answer.best_text || '').replace(`${answer.best_san} `, 'It ')}</p>
  }
  if (shown) return <p>{shown.hints?.at(-1)?.text || 'Keep developing.'}</p>
  if (bad) return <p><b>{row.san}</b> is {row.label === 'inaccuracy' ? 'not in the book, and not quite right' : `a ${row.label === 'miss' ? 'mistake' : row.label}`}. What did it allow?</p>
  return first ? <p><b>{row.san}</b> is not in the book, but it is fine. Ask what it threatens, then carry on with your plan: centre, pieces out, castle, open lines.</p>
    : <p className="muted">{foe} plays {row.san}. Any threat? If not, carry on with your plan.</p>
}
