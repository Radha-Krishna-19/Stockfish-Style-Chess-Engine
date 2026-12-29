import { useEffect, useRef, useState } from 'react'
import { useStored } from '../lib/store'
import { setSound, sound, soundOn } from '../lib/sound'
import { BOARDS, PIECES } from '../lib/theme'
import Icon from './Icon'

export default function Settings() {
  const [open, setOpen] = useState(false)
  const [look, setLook] = useStored('look', { board: 'walnut', pieces: 'classic' })
  const [snd, setSnd] = useState(soundOn())
  const box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const off = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !box.current?.contains(e.target))) setOpen(false) }
    addEventListener('pointerdown', off); addEventListener('keydown', off)
    return () => { removeEventListener('pointerdown', off); removeEventListener('keydown', off) }
  }, [open])
  return (
    <div className="settings" ref={box}>
      <button className="icon-btn" aria-expanded={open} aria-label="Board and sound settings" onClick={() => setOpen(!open)}><Icon name="gear" size={20} /></button>
      {open && (
        <div className="settings-panel">
          <span className="label">Board</span>
          <div className="swatches">{Object.entries(BOARDS).map(([k, b]) => (
            <button key={k} aria-pressed={look.board === k} onClick={() => setLook({ ...look, board: k })}><i style={{ background: `conic-gradient(${b.dark} 25%, ${b.light} 0 50%, ${b.dark} 0 75%, ${b.light} 0)` }} />{b.name}</button>))}</div>
          <span className="label">Pieces</span>
          <div className="swatches">{Object.entries(PIECES).map(([k, p]) => (
            <button key={k} aria-pressed={look.pieces === k} onClick={() => setLook({ ...look, pieces: k })}><i style={{ background: `linear-gradient(135deg, ${p.w} 50%, ${p.b} 50%)` }} />{p.name}</button>))}</div>
          <button className="sound" aria-pressed={snd} onClick={() => { setSound(!snd); setSnd(!snd); sound('move') }}><Icon name={snd ? 'sound' : 'mute'} />Sound {snd ? 'on' : 'off'}</button>
        </div>
      )}
    </div>
  )
}
