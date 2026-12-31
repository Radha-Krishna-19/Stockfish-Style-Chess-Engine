import { useState } from 'react'
import Board, { useLook } from '../components/Board'
import Icon from '../components/Icon'
import Player, { Face, YOU } from '../components/Player'
import { START_FEN } from '../lib/game'
import { CLOCKS, newGame } from '../lib/newgame'
import { find, PEOPLE, ZERO } from '../lib/opponents'
import { useStored } from '../lib/store'
import { pieceSrc } from '../lib/theme'

export const FIRST = { bot: 'maia-1200', human: 'white', clockId: 'none', coach: 'off' }

export function Sides({ value, onPick }) {
  const [look] = useLook()
  return (
    <div className="sides" role="group" aria-label="Your colour">
      {[['white', 'White'], ['random', 'Random'], ['black', 'Black']].map(([v, l]) => (
        <button key={v} aria-pressed={value === v} aria-label={`Play ${l}`} title={l} onClick={() => onPick(v)}>
          {v === 'random' ? <span className="half"><img src={pieceSrc('wK')} alt="" /><img src={pieceSrc('bK')} alt="" /></span> : <img src={pieceSrc(`${v[0]}K`)} alt="" />}
        </button>
      ))}
    </div>
  )
}

/** Pick a face, press Play. The last tile swaps in the engines made in this project. */
export function Opponents({ value, ours, onPick }) {
  const mine = [...ours, ZERO]
  const [own, setOwn] = useState(() => mine.some((o) => o.id === value))
  return (
    <div className="roster faces">
      {(own ? mine : PEOPLE).map((o) => (
        <button key={o.id} aria-pressed={value === o.id} onClick={() => onPick(o.id)} aria-label={`${o.name} ${o.rating || o.tag || ''}`}><Face who={o} side="black" /><span>{own ? o.name : o.rating}</span></button>))}
      <button className="swap" onClick={() => setOwn(!own)}><span className="face"><Icon name={own ? 'undo' : 'chip'} size={22} /></span><span>{own ? 'People' : 'Engines'}</span></button>
    </div>
  )
}

export default function Setup({ ours }) {
  const [s, setS] = useStored('setup3', FIRST)
  const set = (patch) => setS({ ...s, ...patch })
  const bot = find(s.bot, ours)
  const side = s.human === 'black' ? 'black' : 'white', far = side === 'white' ? 'black' : 'white'
  return (
    <section className="stage play">
      <span className="evalbar-gap" />
      <div className="board-col">
        <Player side={far} who={bot} />
        <Board fen={START_FEN} orientation={side} />
        <Player side={side} who={YOU} />
      </div>
      <aside className="side setup">
        <div className="hero"><Face who={bot} side="black" /><div><h1>{bot.name}{(bot.rating || bot.tag) && <span> {bot.rating || bot.tag}</span>}</h1><p className="says">{bot.says || 'Ready when you are.'}</p></div></div>
        <Opponents value={s.bot} ours={ours} onPick={(id) => set({ bot: id })} />
        <div className="start">
          <div className="start-row">
            <Sides value={s.human} onPick={(v) => set({ human: v })} />
            <select aria-label="Clock" value={s.clockId} onChange={(e) => set({ clockId: e.target.value })}>{CLOCKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="switch" title="Shows the evaluation and comments on moves"><input type="checkbox" checked={s.coach !== 'off'} onChange={(e) => set({ coach: e.target.checked ? 'on' : 'off' })} /><i />Coach</label>
          </div>
          <button className="go big" onClick={() => newGame({ ...s, mode: 'play' })}>Play</button>
        </div>
      </aside>
    </section>
  )
}
