import Board, { EvalBar, useLook } from '../components/Board'
import Elo from '../components/Elo'
import Icon from '../components/Icon'
import Roll from '../components/Roll'
import Player, { YOU } from '../components/Player'
import { HELPS, LEVELS, levelOf } from '../lib/challenge'
import { START_FEN } from '../lib/game'
import { glide } from '../lib/motion'
import { CLOCKS, newGame } from '../lib/newgame'
import { find, MAX, MIN, STEP } from '../lib/opponents'
import { useStored } from '../lib/store'
import { pieceSrc } from '../lib/theme'

const FIRST = { kind: 'elo', elo: 1200, human: 'white', clockId: 'none', talk: true, help: LEVELS[1].help }
const FIRST_MOVE = [{ startSquare: 'e2', endSquare: 'e4', kind: 'best' }], NONE = []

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

export default function Setup() {
  const [was, setS] = useStored('setup4', FIRST), s = { ...was, kind: 'elo' }
  const set = (patch) => setS({ ...s, ...patch })
  const help = s.help || FIRST.help, level = levelOf(help)
  const turn = (k) => set({ help: { ...help, [k]: !help[k] } })
  const bot = find(`elo-${s.elo}`)
  const side = s.human === 'black' ? 'black' : 'white', far = side === 'white' ? 'black' : 'white'
  const nudge = (d) => set({ elo: Math.min(MAX, Math.max(MIN, s.elo + d)) })
  return (
    <section className="stage play">
      {help.bar ? <EvalBar cp={20} orientation={side} label="0.2" /> : <span className="evalbar-gap" />}
      <div className="board-col">
        <Player side={far} who={bot} />
        <Board fen={START_FEN} orientation={side} arrows={help.hints && side === 'white' ? FIRST_MOVE : NONE} />
        <Player side={side} who={YOU} />
      </div>
      <aside className="side setup new-game">
        <div className="panel-title"><h1>Play a game</h1></div>
        <div className="strength">
          <div className="elo-row"><button className="icon-btn" aria-label="Weaker" disabled={s.elo <= MIN} onClick={() => nudge(-STEP)}>−</button><output><Roll value={s.elo >= MAX ? 'Max' : s.elo} /></output><button className="icon-btn" aria-label="Stronger" disabled={s.elo >= MAX} onClick={() => nudge(STEP)}>+</button></div>
          <p className="level" key={bot.level}>{bot.level}</p>
          <Elo value={s.elo} onChange={(elo) => set({ elo })} />
          <div className="elo-ends"><span>{MIN}</span><span>Max</span></div>
        </div>
        <div className="challenge">
          <div className="levels" role="group" aria-label="How much help">{LEVELS.map((l, i) => (
            <button key={l.id} aria-pressed={level === l} onClick={() => set({ help: l.help })}>
              <span className="bars" aria-hidden="true">{[3, 2, 1].map((n) => <i key={n} className={n <= 3 - i ? 'on' : ''} />).reverse()}</span><b>{l.name}</b><span>{l.text}</span></button>))}</div>
          <div className="helps" role="group" aria-label="Help during the game">{HELPS.map(([k, l, why]) => <Toggle key={k} on={help[k]} label={l} title={why} onClick={() => turn(k)} />)}
            <Toggle on={s.talk !== false} label="Opponent chat" title="Short remarks during the game" onClick={() => set({ talk: s.talk === false })} /></div>
        </div>
        <div className="start">
          <div className="clocks" role="group" aria-label="Clock">{CLOCKS.map(([v, l]) => <button key={v} aria-pressed={s.clockId === v} aria-label={l} onClick={() => set({ clockId: v })}>{v === 'none' ? 'No clock' : l}</button>)}</div>
          <div className="start-row"><Sides value={s.human} onPick={(v) => set({ human: v })} />
            <button className="go big" onClick={() => glide(() => newGame({ bot: bot.id, human: s.human, clockId: s.clockId, mode: 'play', talk: s.talk !== false, help }))}>Play</button></div>
        </div>
      </aside>
    </section>
  )
}
const Toggle = ({ on, label, title, onClick }) => <button className="toggle" aria-pressed={Boolean(on)} title={title} onClick={onClick}><Icon name={on ? 'tick' : 'close'} size={16} />{label}</button>
