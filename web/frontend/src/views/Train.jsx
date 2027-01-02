import Board from '../components/Board'
import Icon from '../components/Icon'
import { aim } from '../lib/focus'
import { START_FEN, sideToMove } from '../lib/game'
import { dueNow, useStored } from '../lib/store'

const NONE = []
const REST = [
  ['puzzles', { mode: 'rated' }, 'target', 'Puzzles', 'Real positions near your rating'],
  ['vision', { drill: 'ahead' }, 'scope', 'See further', 'Hold a line in your head, one move longer each time'],
  ['puzzles', { mode: 'end' }, 'flag', 'Endgames', 'Win what is won, save what can be saved'],
  ['puzzles', { mode: 'sacrifice' }, 'flame', 'Sacrifices', 'When giving something up works, and when it does not'],
  ['vision', {}, 'eye', 'Without looking', 'Square names, paths and games with hidden pieces'],
]
const day = (t) => { const d = Math.ceil((t - Date.now()) / 86400000); return d <= 1 ? 'tomorrow' : `in ${d} days` }

/** Your own mistakes first. Everything else is below them. */
export default function Train({ onGo }) {
  const [all] = useStored('mistakes', NONE)
  const due = dueNow(all), next = due[0], later = all.filter((m) => !m.solved && m.due > Date.now()).sort((a, b) => a.due - b.due), learned = all.filter((m) => m.solved).length
  const go = (page, more) => { aim({ page, ...more }); onGo(page) }
  return (
    <section className="stage train">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={next?.fen || START_FEN} orientation={next ? sideToMove(next.fen) : 'white'} />
        <p className="caption">{next ? <>You played <b>{next.bad}</b> here. What is better?</> : ''}</p></div>
      <aside className="side welcome">
        <div><h1>{due.length ? `${due.length} of your own ${due.length === 1 ? 'position' : 'positions'}` : all.length ? 'All done for today' : 'Your mistakes come here'}</h1>
          <p className="lead">{due.length ? 'From games you played. Solve one, and it comes back later to see if it stayed.' : later.length ? `The next ones come back ${day(later[0].due)}.` : 'Play or bring in a game, go through it with the coach, and the positions wait for you here.'}</p></div>
        {all.length > 0 && <ul className="tri"><li><b>{due.length}</b><span>today</span></li><li><b>{later.length}</b><span>coming back</span></li><li><b>{learned}</b><span>learned</span></li></ul>}
        <button className="go big" onClick={() => (due.length ? go('puzzles', { mode: 'mine' }) : onGo(all.length ? 'play' : 'home'))}>{due.length ? 'Train them' : all.length ? 'Play a game' : 'Start with a game'}</button>
        <ul className="begin">{REST.map(([page, more, icon, title, text]) => <li key={title}><button onClick={() => go(page, more)}><Icon name={icon} size={24} /><span><b>{title}</b><span>{text}</span></span><Icon name="next" size={20} /></button></li>)}</ul>
      </aside>
    </section>
  )
}
