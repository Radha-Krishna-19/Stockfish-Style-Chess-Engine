import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { sanToUci } from '../lib/api'
import { typed } from '../lib/vision'

/** Type a move: Nf3, exd5, O-O, or e2e4. For blindfold games. */
export default function TypeMove({ fen, legal, ready, onMove, peeks, onPeek }) {
  const [text, setText] = useState(''), [error, setError] = useState('')
  const box = useRef(null)
  useEffect(() => { if (ready && matchMedia('(pointer: fine)').matches) box.current?.focus({ preventScroll: true }) }, [ready])
  const go = async (e) => {
    e.preventDefault()
    const t = text.trim()
    if (!t || !ready) return
    const raw = t.toLowerCase().replace(/[\s-]/g, '')
    let uci = legal.find((u) => u === raw || u === `${raw}q`)
    for (const san of uci ? [] : typed(t)) { try { uci = (await sanToUci([san], fen)).moves[0] } catch { /* try the next reading */ } if (uci) break }
    if (uci && legal.includes(uci)) { setText(''); setError(''); onMove(uci) } else setError(`${t} is not possible here.`)
  }
  return (
    <form className="type-move" onSubmit={go}>
      <input ref={box} value={text} onChange={(e) => { setText(e.target.value); setError('') }} placeholder={ready ? 'Your move, like Nf3' : 'Waiting…'} aria-label="Your move" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck="false" />
      <button className="go" disabled={!ready || !text.trim()}>Move</button>
      <button type="button" className="peek" aria-label={`Peek at the board while held. Used ${peeks} times`} title="Hold to see the board" onPointerDown={() => onPeek(true)} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === ' ' && !e.repeat) onPeek(true) }} onKeyUp={() => onPeek(false)}><Icon name="eye" size={20} /><span>Peek{peeks ? ` ${peeks}` : ''}</span></button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}
