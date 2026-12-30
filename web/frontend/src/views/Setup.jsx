import { useEffect, useState } from 'react'
import Board from '../components/Board'
import OpeningPicker from '../components/OpeningPicker'
import { positionOf, sanToUci } from '../lib/api'
import { START_FEN } from '../lib/game'
import { find, kindOf, MACHINES, PEOPLE, ZERO } from '../lib/opponents'
import { sansFromPgn } from '../lib/review'
import { useStored } from '../lib/store'
import Player from '../components/Player'

export const CLOCKS = [['none', 'No clock', 0, 0], ['1+0', '1 min', 60, 0], ['3+2', '3 | 2', 180, 2], ['5+0', '5 min', 300, 0], ['10+0', '10 min', 600, 0]]
const COACH = [
  ['full', 'Full', 'Reviews every move, asks questions and stops you before a blunder.'],
  ['quiet', 'Quiet', 'Reviews every move, gives hints when asked. Never interrupts.'],
  ['off', 'Off', 'A serious game: no reviews, hints or evaluation.'],
]
const KINDS = [['people', 'Like a person'], ['machines', 'Stockfish'], ['ours', 'Home-made']]
export const FIRST = { bot: 'maia-1200', human: 'white', clockId: 'none', coach: 'full', opening: null, pace: 'human' }
const cap = (s) => s[0].toUpperCase() + s.slice(1)

function Seg({ label, value, items, onPick }) {
  return (
    <div className="field"><span className="label">{label}</span>
      <div className="seg" role="group" aria-label={label}>{items.map(([v, l, off]) => <button key={v} aria-pressed={value === v} disabled={off} onClick={() => onPick(v)}>{l}</button>)}</div>
    </div>
  )
}

export default function Setup({ ours, onStart }) {
  const [saved, setS] = useStored('setup', FIRST)
  const s = saved.pace ? { ...FIRST, ...saved } : { ...FIRST, ...saved, bot: FIRST.bot }      // saved before Maia existed
  const [learning, setLearning] = useState(Boolean(s.opening))
  const [kind, setKind] = useState(kindOf(s.bot))
  const [preview, setPreview] = useState(null)
  const set = (patch) => setS({ ...s, ...patch })
  const list = kind === 'people' ? PEOPLE : kind === 'machines' ? MACHINES : [...ours, ZERO]
  const bot = find(s.bot, ours)
  const { opening } = s

  // the board shows the opening you are about to learn
  useEffect(() => {
    if (!opening) { setPreview(null); return undefined }
    const ctl = new AbortController()
    sanToUci(sansFromPgn(opening.moves)).then((r) => positionOf({ moves: r.moves }, ctl.signal).then((p) => setPreview({ fen: p.fen, last: r.moves.at(-1) }))).catch(() => {})
    return () => ctl.abort()
  }, [opening])
  const side = s.human === 'black' ? 'black' : 'white', far = side === 'white' ? 'black' : 'white'
  const wait = learning && !opening

  return (
    <section className="stage play">
      <span className="evalbar-gap" />
      <div className="board-col">
        <Player side={far} name={bot.name} rating={bot.rating} />
        <Board id="setup" fen={preview?.fen || START_FEN} lastMove={preview?.last} orientation={side} />
        <Player side={side} name="You" />
      </div>
      <aside className="side setup">
        <div className="tabs" role="group" aria-label="What to play">
          <button aria-pressed={!learning} onClick={() => { setLearning(false); set({ opening: null }) }}>New game</button>
          <button aria-pressed={learning} onClick={() => setLearning(true)}>Learn an opening</button>
        </div>
        <div className="setup-form">
          {learning && <OpeningPicker value={opening} onPick={(o) => set({ opening: o, human: o.side, clockId: 'none', coach: s.coach === 'off' ? 'full' : s.coach })} />}
          <div className="field"><span className="label">Opponent</span>
            <div className="seg kinds" role="group" aria-label="Kind of opponent">{KINDS.map(([k, l]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
            <div className={`rates ${kind}`} role="group" aria-label="Opponent">{list.map((o) => <button key={o.id} aria-pressed={s.bot === o.id} onClick={() => set({ bot: o.id })}>{o.short || o.name}</button>)}</div>
            <p className="muted small blurb"><b>{bot.name}{bot.rating ? ` ${bot.rating}` : ''}.</b> {bot.blurb}</p>
          </div>
          {learning && <Seg label="Replies" value={s.variations === false ? 'main' : 'all'} items={[['all', 'Every variation'], ['main', 'Main line']]} onPick={(v) => set({ variations: v === 'all' })} />}
          <Seg label="You play" value={s.human} items={['white', 'random', 'black'].map((v) => [v, <><span key="s" className={`swatch ${v}`} />{cap(v)}</>])} onPick={(v) => set({ human: v })} />
          <Seg label="Coach" value={s.coach} items={COACH.map(([v, l]) => [v, l, learning && v === 'off'])} onPick={(v) => set({ coach: v })} />
          <p className="muted small blurb">{COACH.find((c) => c[0] === s.coach)[2]}</p>
          <Seg label="Clock" value={s.clockId} items={CLOCKS.map(([v, l]) => [v, l])} onPick={(v) => set({ clockId: v })} />
          <Seg label="Opponent's pace" value={s.pace} items={[['human', 'Like a person'], ['fast', 'Fast']]} onPick={(v) => set({ pace: v })} />
        </div>
        <button className="cta big" disabled={wait} onClick={() => onStart(s)}>{wait ? 'Choose an opening' : 'Play'}</button>
      </aside>
    </section>
  )
}
