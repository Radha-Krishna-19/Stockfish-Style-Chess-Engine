import { useEffect, useState } from 'react'
import Board, { useLook } from '../components/Board'
import OpeningPicker from '../components/OpeningPicker'
import Player from '../components/Player'
import { positionOf, sanToUci } from '../lib/api'
import { START_FEN } from '../lib/game'
import { find, kindOf, MACHINES, PEOPLE, ZERO } from '../lib/opponents'
import { sansFromPgn } from '../lib/review'
import { useStored } from '../lib/store'
import { pieceSrc } from '../lib/theme'

export const CLOCKS = [['none', 'No clock', 0, 0], ['1+0', '1 minute', 60, 0], ['3+2', '3 minutes + 2 s', 180, 2], ['5+0', '5 minutes', 300, 0], ['10+0', '10 minutes', 600, 0]]
const COACH = [['full', 'Stops me before a blunder'], ['quiet', 'Reviews, never interrupts'], ['off', 'Off']]
const KINDS = [['people', 'Human-like'], ['machines', 'Stockfish'], ['ours', 'My engines']]
export const FIRST = { bot: 'maia-1200', human: 'white', clockId: 'none', coach: 'full', opening: null, pace: 'human' }

function Pick({ label, value, items, onPick }) {
  return <label className="pick"><span>{label}</span><select value={value} onChange={(e) => onPick(e.target.value)}>{items.map(([v, l, off]) => <option key={v} value={v} disabled={off}>{l}</option>)}</select></label>
}

export default function Setup({ ours, onStart }) {
  const [saved, setS] = useStored('setup', FIRST)
  const s = { ...FIRST, ...saved, ...(saved.pace && saved.bot !== 'sf-2200' ? {} : { bot: FIRST.bot }) }
  const [learning, setLearning] = useState(Boolean(s.opening))
  const [kind, setKind] = useState(kindOf(s.bot))
  const [preview, setPreview] = useState(null)
  const [look] = useLook()
  const set = (patch) => setS({ ...s, ...patch })
  const lists = { people: PEOPLE, machines: MACHINES, ours: [...ours, ZERO] }
  const bot = find(s.bot, ours)
  const level = PEOPLE.findIndex((o) => o.id === s.bot)
  const { opening } = s
  const choose = (k) => { setKind(k); if (kindOf(s.bot) !== k) set({ bot: k === 'people' ? FIRST.bot : lists[k][0].id }) }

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
        <Player side={far} name={bot.name} rating={bot.rating} face={bot.face} />
        <Board fen={preview?.fen || START_FEN} lastMove={preview?.last} orientation={side} />
        <Player side={side} name="You" face="K" />
      </div>
      <aside className="side setup">
        <div className="tabs" role="group" aria-label="What to play">
          <button aria-pressed={!learning} onClick={() => { setLearning(false); set({ opening: null }) }}>Play</button>
          <button aria-pressed={learning} onClick={() => setLearning(true)}>Learn an opening</button>
        </div>
        <div className="setup-form">
          {learning && <OpeningPicker value={opening} onPick={(o) => set({ opening: o, human: o.side, clockId: 'none', coach: s.coach === 'off' ? 'full' : s.coach })} />}
          <div className="foe">
            <span className={`avatar big ${far}`}><img src={pieceSrc(look.pieces, far[0] + (bot.face || 'P'))} alt="" /></span>
            <div><h1>{bot.name}{bot.rating && <span> {bot.rating}</span>}</h1><p className="muted">{bot.blurb}</p></div>
          </div>
          <div className="seg" role="group" aria-label="Kind of opponent">{KINDS.map(([k, l]) => <button key={k} aria-pressed={kind === k} onClick={() => choose(k)}>{l}</button>)}</div>
          {kind === 'people' ? (
            <div className="level">
              <input type="range" min="0" max={PEOPLE.length - 1} step="1" value={Math.max(0, level)} onChange={(e) => set({ bot: PEOPLE[e.target.value].id })} aria-label="Opponent's rating" aria-valuetext={String(bot.rating)} style={{ '--at': `${(Math.max(0, level) / (PEOPLE.length - 1)) * 100}%` }} />
              <div className="level-ends"><span>600 Beginner</span><span>Master 2300</span></div>
            </div>
          ) : <div className="seg wrap" role="group" aria-label="Opponent">{lists[kind].map((o) => <button key={o.id} aria-pressed={s.bot === o.id} onClick={() => set({ bot: o.id })}>{o.short || o.name}</button>)}</div>}
          <div className="sides" role="group" aria-label="Your colour">
            <span>I play as</span>
            {[['white', 'White'], ['random', 'Random'], ['black', 'Black']].map(([v, l]) => (
              <button key={v} aria-pressed={s.human === v} aria-label={l} title={l} onClick={() => set({ human: v })}>
                {v === 'random' ? <span className="half"><img src={pieceSrc(look.pieces, 'wK')} alt="" /><img src={pieceSrc(look.pieces, 'bK')} alt="" /></span> : <img src={pieceSrc(look.pieces, `${v[0]}K`)} alt="" />}
              </button>
            ))}
          </div>
          <div className="picks">
            <Pick label="Time" value={s.clockId} items={CLOCKS.map(([v, l]) => [v, l])} onPick={(v) => set({ clockId: v })} />
            <Pick label="Coach" value={s.coach} items={COACH.map(([v, l]) => [v, l, learning && v === 'off'])} onPick={(v) => set({ coach: v })} />
            <Pick label="Opponent moves" value={s.pace} items={[['human', 'At a human pace'], ['fast', 'Fast']]} onPick={(v) => set({ pace: v })} />
            {learning && <Pick label="Replies" value={s.variations === false ? 'main' : 'all'} items={[['all', 'Every variation'], ['main', 'Main line only']]} onPick={(v) => set({ variations: v === 'all' })} />}
          </div>
        </div>
        <button className="go big" disabled={wait} onClick={() => onStart(s)}>{wait ? 'Choose an opening' : 'Play'}</button>
      </aside>
    </section>
  )
}
