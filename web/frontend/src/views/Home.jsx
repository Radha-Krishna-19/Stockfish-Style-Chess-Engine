import { useMemo } from 'react'
import Board from '../components/Board'
import Icon from '../components/Icon'
import Logo from '../components/Logo'
import Sign from '../components/Sign'
import { applyUci, START_FEN } from '../lib/game'
import { momentsOf } from '../lib/moments'
import { LABEL } from '../lib/review'
import { dueNow, useStored } from '../lib/store'
import { EvalGraph } from './Review'

const ITALIAN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'
const NONE = []
const Choice = ({ icon, title, text, onClick, first }) => <li><button className={first ? 'first' : ''} onClick={onClick}><Icon name={icon} size={24} /><span><b>{title}</b><span>{text}</span></span><Icon name="next" size={20} /></button></li>

/** The first page. New here: three ways to begin. Coming back: where your last game turned, and what is waiting. */
export default function Home({ onGo, onReview, onBring, onBasics }) {
  const [games] = useStored('games', NONE), [mistakes] = useStored('mistakes', NONE), [live] = useStored('game', null)
  const due = dueNow(mistakes).length, g = games[0]
  const rows = useMemo(() => (g ? g.moves.map((_, i) => g.reviews?.[i]) : NONE), [g])
  const list = useMemo(() => (g?.human ? momentsOf(rows, g.human) : NONE), [g, rows]), full = rows.length > 0 && rows.every(Boolean)
  const evals = useMemo(() => [20, ...rows.filter(Boolean).map((r) => r.score_after)], [rows]), top = list[0]
  const going = live && live.moves.length > 1 && !live.saved
  if (!g) {
    return (
      <section className="stage home">
        <span className="evalbar-gap" />
        <div className="board-col"><Board fen={ITALIAN} lastMove="f8c5" /></div>
        <aside className="side welcome">
          <Logo size={54} />
          <h1>Get better from your own games.</h1>
          <p className="lead">Play, and the coach goes through every mistake with you. Then those positions come back until you get them right.</p>
          <ul className="begin">
            <Choice first icon="board" title={going ? 'Back to your game' : 'Play a game'} text="Against an opponent who plays like a person of your strength" onClick={() => onGo('play')} />
            <Choice icon="save" title="Bring my games" text="From Chess.com, Lichess or a PGN" onClick={onBring} />
            <Choice icon="book" title="Teach me from zero" text="Eight small steps, then your first game" onClick={onBasics} />
          </ul>
        </aside>
      </section>)
  }
  const how = { win: 'You won', loss: 'You lost', draw: 'You drew' }[g.outcome]
  return (
    <section className="stage home">
      <span className="evalbar-gap" />
      <div className="board-col">
        <Board fen={top !== undefined ? fenAt(g.moves, top) : START_FEN} orientation={g.human || 'white'} arrows={top !== undefined ? [{ startSquare: rows[top].uci.slice(0, 2), endSquare: rows[top].uci.slice(2, 4) }] : NONE} />
        <p className="caption">{top !== undefined ? <><span className="tag" style={{ '--sign': LABEL[rows[top].label].color }}><Sign label={rows[top].label} /></span>Move {Math.floor(top / 2) + 1}: you played {rows[top].san}</> : ''}</p>
      </div>
      <aside className="side welcome back-home">
        <div><h1>{how} against {g.bot}.</h1><p className="lead">{!full ? 'The coach has not seen this game yet.' : list.length ? <>{top !== undefined && rows[top].loss >= 7 ? 'This is where it cost you most.' : 'A clean game.'} {list.length === 1 ? 'One mistake' : `${list.length} mistakes`} to go through.</> : 'The coach found nothing to correct.'}</p></div>
        {full && <EvalGraph evals={evals} total={evals.length} rows={rows} ply={top !== undefined ? top + 1 : 0} onPick={() => onReview(g)} lit={list} />}
        <button className="go big" onClick={() => onReview(g)}>{list.length || !full ? 'Go through it' : 'Look at it again'}</button>
        <ul className="begin">
          <Choice icon="target" title={due ? `${due} ${due === 1 ? 'position' : 'positions'} to train` : 'Nothing to train today'} text={due ? 'From your own games' : 'Your solved mistakes come back later'} onClick={() => onGo('train')} />
          <Choice icon="board" title={going ? 'Back to your game' : 'Play a game'} text={going ? `Move ${Math.floor(live.moves.length / 2) + 1}` : 'A new one, at your strength'} onClick={() => onGo('play')} />
          <Choice icon="list" title="All your games" text={`${games.length} so far`} onClick={() => onGo('games')} />
        </ul>
      </aside>
    </section>
  )
}
const fenAt = (moves, i) => moves.slice(0, i).reduce(applyUci, START_FEN)
