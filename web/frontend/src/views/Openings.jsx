import { useEffect, useState } from 'react'
import Board from '../components/Board'
import OpeningPicker from '../components/OpeningPicker'
import { positionOf, sanToUci } from '../lib/api'
import { START_FEN } from '../lib/game'
import { newGame } from '../lib/newgame'
import { find, PEOPLE, ZERO } from '../lib/opponents'
import { sansFromPgn } from '../lib/review'
import { useStored } from '../lib/store'
import { Sides } from './Setup'

export default function Openings({ onStart }) {
  const [s, setS] = useStored('lesson', { opening: null, human: 'white', bot: 'maia-1700', variations: true })
  const [preview, setPreview] = useState(null)
  const { opening } = s
  useEffect(() => {
    if (!opening) { setPreview(null); return undefined }
    const ctl = new AbortController()
    sanToUci(sansFromPgn(opening.moves)).then((r) => positionOf({ moves: r.moves }, ctl.signal).then((p) => setPreview({ fen: p.fen, last: r.moves.at(-1) }))).catch(() => {})
    return () => ctl.abort()
  }, [opening])
  const set = (patch) => setS({ ...s, ...patch })
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={preview?.fen || START_FEN} lastMove={preview?.last} orientation={s.human === 'black' ? 'black' : 'white'} /></div>
      <aside className="side setup">
        <div className="panel-title"><h1>Openings</h1></div>
        <div className="setup-form"><OpeningPicker value={opening} onPick={(o) => set({ opening: o, human: o.side })} /></div>
        <div className="start">
          <div className="start-row">
            <Sides value={s.human} onPick={(v) => set({ human: v })} />
            <select aria-label="Opponent" value={s.bot} onChange={(e) => set({ bot: e.target.value })}>{[...PEOPLE, ZERO].map((o) => <option key={o.id} value={o.id}>{o.name}{o.rating ? ` ${o.rating}` : ''}</option>)}</select>
            <select aria-label="Replies" value={s.variations ? 'all' : 'main'} onChange={(e) => set({ variations: e.target.value === 'all' })}><option value="all">All replies</option><option value="main">Main line</option></select>
          </div>
          <button className="go big" disabled={!opening} onClick={() => { newGame({ ...s, bot: find(s.bot).id, opening: opening.name, coach: 'on', mode: 'lesson' }); onStart() }}>{opening ? 'Practise' : 'Pick an opening'}</button>
        </div>
      </aside>
    </section>
  )
}
