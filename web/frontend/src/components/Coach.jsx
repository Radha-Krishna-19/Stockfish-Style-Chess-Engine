import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { Verdict } from './Moves'

const short = (name) => name.replace(/^.*: /, '')

/** Attackers against defenders around the enemy king: is there enough wood for a fire? */
export function AttackMeter({ attack, foe }) {
  const a = attack.attackers.length, d = attack.defenders.length
  const word = a === 0 ? 'No one is attacking yet' : d - a > 2 ? 'Too early. Get your pieces out first' : a > d ? 'You outnumber the defence' : a === d ? 'Level. One more piece tips it' : `Bring ${d - a + 1} more`
  return (
    <div className="meter" role="img" aria-label={`${a} pieces attacking ${foe}'s king, ${d} defending`}>
      <span className="muted">Attack on the {foe} king</span>
      <span className="pips"><span className="att">{Array.from({ length: a }, (_, i) => <i key={i} />)}</span><b>{a} v {d}</b><span className="def">{Array.from({ length: d }, (_, i) => <i key={i} />)}</span></span>
      <span className="small muted">{word}{attack.shield === 0 ? '. No pawns guard it.' : '.'}</span>
    </div>
  )
}

/**
 * Before your move: a question, then hints you ask for one step at a time.
 * onShow(null | {square} | {move} | {threat}) draws on the board.
 */
export function Prompt({ look, full, onShow, others = [], foe, youLeft, onAgain }) {
  const [step, setStep] = useState(0)
  const [threatOpen, setThreatOpen] = useState(false)
  const [changed, setChanged] = useState(false)
  const best = look?.lesson?.next?.[0]?.uci || look?.best
  const seen = useRef({ best, step: 0 })
  useEffect(() => {
    // the longer look replaced the quick one: if you already had a hint, say it changed
    if (best && seen.current.best && best !== seen.current.best) { setChanged(seen.current.step > 0); setStep(0); setThreatOpen(false); onShow(null) }
    seen.current.best = best
  }, [best]) // eslint-disable-line react-hooks/exhaustive-deps
  seen.current.step = step
  if (!look) return <p className="muted thinking">Looking at the position<span className="dots"><i /><i /><i /></span></p>
  const lesson = look.lesson?.next?.length ? look.lesson : null
  const hints = lesson
    ? [{ text: `Which piece? Look at ${lesson.next[0].uci.slice(0, 2)}.`, square: lesson.next[0].uci.slice(0, 2) }, { text: `${lesson.next[0].text}${lesson.note ? ` ${lesson.note}` : ''}`, move: lesson.next[0].uci }]
    : look.hints
  const plan = look.lesson
  const question = plan?.stage === 'line' && lesson ? `What comes next in the ${short(plan.name)}?`
    : plan?.stage === 'left' ? youLeft ? 'This is no longer the opening you chose, so play it on its merits. What is your plan?' : `${foe} avoided the ${short(plan.name)}. That happens in real games. What is your best plan now?`
      : lesson ? 'You are still in known theory. What is the best move here?'
        : plan?.reached ? `Theory ends here. Now it is your attack. ${look.question}` : look.question
  const done = step >= hints.length
  const more = () => { if (done) return; const h = hints[step]; onShow(h.move ? { move: h.move } : h.square ? { square: h.square } : null); setStep(step + 1) }
  const threat = lesson ? null : look.threat
  const reveal = () => { if (threat) { setThreatOpen(true); onShow({ threat: threat.uci }) } }
  return (
    <div className="prompt">
      <Keys h={more} t={reveal} />
      {(full || lesson) && !step && !threatOpen && !changed && <p className="question">{question}</p>}
      {changed && !step && <p className="hint">I looked deeper and found something better. Ask me again.</p>}
      {threatOpen && threat && <p className="hint threat">{threat.text}</p>}
      {step > 0 && <p key={step} className={`hint ${done ? 'answer' : ''}`}>{hints[step - 1].text}</p>}
      {plan && !step && !threatOpen && (others.length > 0 || plan.stage !== 'line') && (
        <p className="others">
          {others.length > 0 && <span>{foe} could also play {others.map((o, i) => <span key={o.uci}>{i > 0 && (i === others.length - 1 ? ' or ' : ', ')}<b className={o.met ? 'met' : ''} title={o.met ? 'You have faced this one' : 'You have not faced this one yet'}>{o.san}</b></span>)}. </span>}
          <button className="text" onClick={onAgain}>Try another variation</button>
        </p>
      )}
      <div className="actions">
        <button className="hint-btn" onClick={more} disabled={done}><Icon name="hint" size={22} />{done ? 'Shown on the board' : step === 0 ? 'Hint' : step === hints.length - 1 ? 'Show the best move' : 'Tell me more'}{!done && <kbd>H</kbd>}</button>
        <button className="threat-btn" onClick={reveal} disabled={!threat || threatOpen}><Icon name="eye" size={20} />{threat ? 'Their threat' : 'No threat'}{threat && !threatOpen && <kbd>T</kbd>}</button>
      </div>
    </div>
  )
}

function Keys(map) {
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

/** A bad move, caught before the bot can answer it. */
export function Warning({ row, opening, onBack, onKeep }) {
  const off = row.off_line
  return (
    <div className="warning" role="alertdialog" aria-label="Are you sure?">
      {off
        ? <div className="verdict"><p className="verdict-head"><b>{row.san}</b><span className="muted">leaves the {short(opening)}</span></p><p>The line goes {off.map((n) => n.san).join(' or ')} here. {off[0].text}</p></div>
        : <Verdict row={row} />}
      <div className="actions"><button className="hint-btn" onClick={onBack} autoFocus>Take it back</button><button className="threat-btn" onClick={onKeep}>Play it anyway</button></div>
    </div>
  )
}
