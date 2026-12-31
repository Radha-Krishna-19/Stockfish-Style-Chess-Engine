import { useEffect, useRef, useState } from 'react'
import { setSound, sound, soundOn } from '../lib/sound'
import { BOARDS } from '../lib/theme'
import { useStored } from '../lib/store'
import { useLook } from './Board'
import Icon from './Icon'

export default function Settings() {
  const [open, setOpen] = useState(false)
  const [look, setLook] = useLook()
  const [pace, setPace] = useStored('tempo', 'fast')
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
      <button className="nav-btn" aria-expanded={open} aria-label="Settings" onClick={() => setOpen(!open)}><Icon name="gear" size={20} /><span>Settings</span></button>
      {open && (
        <div className="settings-panel">
          <span className="label">Board</span>
          <div className="swatches">{Object.entries(BOARDS).map(([k, b]) => (
            <button key={k} aria-pressed={look.board === k} onClick={() => setLook({ ...look, board: k })}><i style={{ background: `conic-gradient(${b.dark} 25%, ${b.light} 0 50%, ${b.dark} 0 75%, ${b.light} 0)` }} />{b.name}</button>))}</div>
          <button className="sound" aria-pressed={snd} onClick={() => { setSound(!snd); setSnd(!snd); sound('move') }}><Icon name={snd ? 'sound' : 'mute'} />Sound {snd ? 'on' : 'off'}</button>
          <button className="sound" aria-pressed={pace === 'fast'} onClick={() => setPace(pace === 'fast' ? 'human' : 'fast')}><Icon name="clock" />Opponents move {pace === 'fast' ? 'fast' : 'at a human pace'}</button>
        </div>
      )}
    </div>
  )
}
