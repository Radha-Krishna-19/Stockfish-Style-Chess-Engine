import { useEffect, useRef, useState } from 'react'
import { useStored } from '../lib/store'
import { setSound, sound, soundOn } from '../lib/sound'
import { BOARDS, LAYOUT, LOOK, PIECES, setLayout, setPieces, THEMES } from '../lib/theme'
import { useLook } from './Board'
import Icon from './Icon'

const Row = ({ label, children }) => <div className="set-row"><span>{label}</span>{children}</div>
const Pick = ({ value, options, onPick, label }) => <div className="seg" role="group" aria-label={label}>{options.map(([k, l]) => <button key={String(k)} aria-pressed={value === k} onClick={() => onPick(k)}>{l}</button>)}</div>
const Switch = ({ label, on, onChange }) => <label className="switch wide">{label}<input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /><i /></label>

/** Everything about how it looks. Changes show at once on the page behind. */
export default function Settings({ onAbout }) {
  const [open, setOpen] = useState(false)
  const [look, setLook] = useLook()
  const [set] = useStored('pieces', 'staunty')
  const [saved] = useStored('layout', {}), lay = { ...LAYOUT, ...saved }
  const [aids, setAids] = useStored('aids', { bar: false, lines: false })
  const [pace, setPace] = useStored('pace', 'human')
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
        <div className="drawer" role="dialog" aria-label="Settings">
          <header className="talk-head"><h2>Make it yours</h2><button className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}><Icon name="close" /></button></header>
          <h3>Colours</h3>
          <div className="themes" role="group" aria-label="Theme">{Object.entries(THEMES).map(([k, l]) => <button key={k} data-theme={k} aria-pressed={lay.theme === k} onClick={() => setLayout({ theme: k })}><i><u /><s /></i>{l}</button>)}</div>
          <h3>Board</h3>
          <div className="boards" role="group" aria-label="Board colours">{Object.entries(BOARDS).map(([k, b]) => <button key={k} aria-pressed={look.board === k} title={b.name} aria-label={b.name} onClick={() => setLook({ ...look, board: k })}><i style={{ background: `repeating-conic-gradient(${b.dark} 0 25%, ${b.light} 0 50%) 0 0 / 50% 50%` }} /></button>)}</div>
          <div className="sets" role="group" aria-label="Pieces">{Object.entries(PIECES).map(([k, name]) => <button key={k} aria-pressed={set === k} onClick={() => setPieces(k)}><span><img src={`/pieces/${k}/wK.svg`} alt="" /><img src={`/pieces/${k}/bN.svg`} alt="" /></span>{name}</button>)}</div>
          <Switch label="Letters and numbers on the board" on={lay.coords} onChange={(coords) => setLayout({ coords })} />
          <Switch label="Move signs on the board" on={lay.signs} onChange={(signs) => setLayout({ signs })} />
          <h3>Layout</h3>
          <Row label="Panel"><Pick label="Panel side" value={lay.panel} options={[['left', 'Left'], ['right', 'Right']]} onPick={(panel) => setLayout({ panel })} /></Row>
          <Row label="Panel width"><Pick label="Panel width" value={lay.width} options={[['narrow', 'S'], ['medium', 'M'], ['wide', 'L']]} onPick={(width) => setLayout({ width })} /></Row>
          <Row label="Board size"><Pick label="Board size" value={lay.board} options={[['small', 'S'], ['medium', 'M'], ['large', 'L']]} onPick={(b) => setLayout({ board: b })} /></Row>
          <h3>Games</h3>
          <Switch label="Sound" on={snd} onChange={(v) => { setSound(v); setSnd(v); sound('move') }} />
          <Switch label="Evaluation bar in opening lessons" on={aids.bar} onChange={(bar) => setAids({ ...aids, bar })} />
          <Switch label="Engine lines in opening lessons" on={aids.lines} onChange={(lines) => setAids({ ...aids, lines })} />
          <Switch label="Instant replies when there is no clock" on={pace === 'fast'} onChange={(v) => setPace(v ? 'fast' : 'human')} />
          <div className="set-foot"><button className="text" onClick={() => { setLayout(LAYOUT); setLook({ board: LOOK.board }); setPieces('staunty') }}>Back to the original look</button><button className="text" onClick={() => { setOpen(false); onAbout() }}>About Outplay</button></div>
        </div>
      )}
    </div>
  )
}
