import Board, { useLook } from '../components/Board'
import Elo from '../components/Elo'
import Roll from '../components/Roll'
import Player, { YOU } from '../components/Player'
import { START_FEN } from '../lib/game'
import { glide } from '../lib/motion'
import { CLOCKS, newGame } from '../lib/newgame'
import { find, MAX, MIN, STEP } from '../lib/opponents'
import { useStored } from '../lib/store'
import { pieceSrc } from '../lib/theme'

const FIRST = { kind: 'elo', elo: 1200, human: 'white', clockId: 'none', talk: true }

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

const KINDS = [['elo', 'Rating'], ['zero', 'Zero'], ['professor', 'My engine']]

export default function Setup() {
  const [s, setS] = useStored('setup4', FIRST)
  const set = (patch) => setS({ ...s, ...patch })
  const [aids, setAids] = useStored('aids', { bar: false, lines: false })      // help during a game: off unless you want it
  const bot = find(s.kind === 'elo' ? `elo-${s.elo}` : s.kind)
  const side = s.human === 'black' ? 'black' : 'white', far = side === 'white' ? 'black' : 'white'
  const nudge = (d) => set({ elo: Math.min(MAX, Math.max(MIN, s.elo + d)) })
  return (
    <section className="stage play">
      <span className="evalbar-gap" />
      <div className="board-col">
        <Player side={far} who={bot} />
        <Board fen={START_FEN} orientation={side} />
        <Player side={side} who={YOU} />
      </div>
      <aside className="side setup new-game">
        <div className="tabs three" role="group" aria-label="Opponent">{KINDS.map(([k, l]) => <button key={k} aria-pressed={s.kind === k} onClick={() => set({ kind: k })}>{l}</button>)}</div>
        <div className="strength">
          {s.kind === 'elo' ? (
            <>
              <div className="elo-row"><button className="icon-btn" aria-label="Weaker" disabled={s.elo <= MIN} onClick={() => nudge(-STEP)}>−</button><output><Roll value={s.elo >= MAX ? 'Max' : s.elo} /></output><button className="icon-btn" aria-label="Stronger" disabled={s.elo >= MAX} onClick={() => nudge(STEP)}>+</button></div>
              <p className="level" key={bot.level}>{bot.level}</p>
              <Elo value={s.elo} onChange={(elo) => set({ elo })} />
              <div className="elo-ends"><span>{MIN}</span><span>Max</span></div>
              <label className="switch wide">Bot chat<input type="checkbox" checked={s.talk !== false} onChange={(e) => set({ talk: e.target.checked })} /><i /></label>
            </>
          ) : <><div className="elo-row"><output>{bot.name}</output></div><p className="level">{bot.level}</p></>}
          <label className="switch wide">Evaluation bar<input type="checkbox" checked={aids.bar} onChange={(e) => setAids({ ...aids, bar: e.target.checked })} /><i /></label>
          <label className="switch wide">Engine lines<input type="checkbox" checked={aids.lines} onChange={(e) => setAids({ ...aids, lines: e.target.checked })} /><i /></label>
        </div>
        <div className="start">
          <div className="start-row">
            <Sides value={s.human} onPick={(v) => set({ human: v })} />
            <select aria-label="Clock" value={s.clockId} onChange={(e) => set({ clockId: e.target.value })}>{CLOCKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </div>
          <button className="go big" onClick={() => glide(() => newGame({ bot: bot.id, human: s.human, clockId: s.clockId, mode: 'play', talk: s.talk !== false }))}>Play</button>
        </div>
      </aside>
    </section>
  )
}
