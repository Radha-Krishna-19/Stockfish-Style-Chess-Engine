import { useEffect, useState } from 'react'
import Board from '../components/Board'
import Elo from '../components/Elo'
import OpeningPicker from '../components/OpeningPicker'
import { listOpenings, positionOf, sanToUci } from '../lib/api'
import { newGame } from '../lib/newgame'
import { MAX } from '../lib/opponents'
import { sansFromPgn } from '../lib/review'
import { useStored } from '../lib/store'
import { Sides } from './Setup'

export default function Openings({ onStart }) {
  const [s, setS] = useStored('lesson2', { opening: null, human: 'white', elo: 1700, variations: true, people: true })
  const [preview, setPreview] = useState(null)
  const { opening } = s
  useEffect(() => {
    if (!opening) { setPreview(null); return undefined }
    const ctl = new AbortController()
    sanToUci(sansFromPgn(opening.moves)).then((r) => positionOf({ moves: r.moves }, ctl.signal).then((p) => setPreview({ fen: p.fen, last: r.moves.at(-1) }))).catch(() => {})
    return () => ctl.abort()
  }, [opening])
  // never an empty page: start with one worth learning
  useEffect(() => { if (!opening) listOpenings().then((l) => { const o = l.find((x) => x.name.includes('Alien Gambit')) || l[0]; setS((x) => ({ ...x, opening: o, human: o.side })) }).catch(() => {}) }, [opening, setS])
  const set = (patch) => setS({ ...s, ...patch })
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={preview?.fen} lastMove={preview?.last} orientation={s.human === 'black' ? 'black' : 'white'} /></div>
      <aside className="side setup">
        <div className="panel-title"><h1>Openings</h1></div>
        <div className="setup-form"><OpeningPicker value={opening} onPick={(o) => set({ opening: o, human: o.side })} /></div>
        <div className="start">
          <div className="start-row">
            <Sides value={s.human} onPick={(v) => set({ human: v })} />
            <select aria-label="Replies" value={s.people !== false ? 'people' : s.variations ? 'all' : 'main'} onChange={(e) => set({ variations: e.target.value !== 'main', people: e.target.value === 'people' })}><option value="people">Real people</option><option value="all">All lines</option><option value="main">Main line</option></select>
          </div>
          <div className="elo-line"><Elo value={s.elo} onChange={(elo) => set({ elo })} /><output>{s.elo >= MAX ? 'Max' : s.elo}</output></div>
          <button className="go big" disabled={!opening} onClick={() => { newGame({ ...s, bot: `elo-${s.elo}`, opening: opening.name, coach: 'on', mode: 'lesson', people: s.people !== false }); onStart() }}>Practise</button>
        </div>
      </aside>
    </section>
  )
}
