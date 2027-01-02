import { useMemo } from 'react'
import { aim } from '../lib/focus'
import { START_FEN } from '../lib/game'
import { phaseOf } from '../lib/review'
import { dueNow, read } from '../lib/store'
import { ENOUGH, honest, PARTS, SURE, weakness } from '../lib/weak'

const NAME = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' }
const WORK = {
  opening: [['puzzles', { mode: 'rated', phase: 'opening' }, 'Opening puzzles'], ['openings', {}, 'Learn an opening']],
  middlegame: [['vision', { drill: 'ahead' }, 'See ahead'], ['puzzles', { mode: 'rated', phase: 'middlegame' }, 'Middlegame puzzles']],
  endgame: [['puzzles', { mode: 'end' }, 'Endgame lessons'], ['puzzles', { mode: 'rated', phase: 'endgame' }, 'Endgame puzzles']],
}
/** The part of the game that costs you most, and what to do about it. onGo(page) opens the practice. */
export default function Weak({ games, onGo }) {
  const w = useMemo(() => weakness(games), [games]), n = honest(games).length
  const go = (page, more) => { aim({ page, ...more }); onGo(page) }
  if (!w) {
    return (
      <section className="weak"><h2>Your weak part</h2>
        <p>{n >= ENOUGH ? 'Longer games are needed to compare the parts of your game.' : <>Play <b>{ENOUGH - n}</b> more {ENOUGH - n === 1 ? 'game' : 'games'} without hints. Then this shows which part of your game costs you most.</>}</p>
        <div className="weak-dots" role="img" aria-label={`${Math.min(n, ENOUGH)} of ${ENOUGH} games`}>{Array.from({ length: ENOUGH }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</div></section>)
  }
  const top = Math.max(...Object.values(w.parts).flatMap((p) => [p.loss, p.usual])), part = w.weakest, p = part && w.parts[part]
  const mine = part ? dueNow(read('mistakes', [])).filter((m) => where(m.fen) === part).length : 0
  return (
    <section className="weak">
      <h2>{part ? <>Your weak part: <b>the {part}</b></> : 'No weak part stands out'}</h2>
      <p>{part ? <>There you give away <b>{(p.loss / p.usual).toFixed(1)} times</b> as much as other players of your strength.</> : 'You lose about as much in each part as other players of your strength.'}{!w.sure && <span className="muted"> A first impression from {w.games} games. It gets reliable after {SURE}.</span>}</p>
      <ul className="weak-parts">{PARTS.map((k) => { const x = w.parts[k]; return (
        <li key={k} className={k === part ? 'on' : ''}><span>{NAME[k]}</span>{x ? <div role="img" aria-label={`You lose ${x.loss.toFixed(1)} per move, usual is ${x.usual.toFixed(1)}`}><i style={{ '--to': x.loss / top }} /><u style={{ left: `${(x.usual / top) * 100}%` }} /></div> : <em className="muted">Too few moves yet</em>}</li>) })}</ul>
      <p className="muted small">Shorter is better. The line marks what is usual.</p>
      {part && <div className="weak-work">{mine > 0 && <button className="go" onClick={() => go('puzzles', { mode: 'mine', phase: part })}>Your {part} mistakes ({mine})</button>}{WORK[part].map(([page, more, label]) => <button key={label} className={mine ? '' : label === WORK[part][0][2] ? 'go' : ''} onClick={() => go(page, more)}>{label}</button>)}</div>}
    </section>
  )
}
/** The part of the game a position belongs to, going by its move number. */
export const where = (fen = START_FEN) => phaseOf(fen, Number(fen.split(' ')[5] || 1) * 2)
