import { useState } from 'react'
import { MiniBoard } from '../components/Board'
import Icon from '../components/Icon'
import Weak from '../components/Weak'
import { useStored } from '../lib/store'

const MARK = { win: ['+', 'Won'], loss: ['\u2212', 'Lost'], draw: ['=', 'Drew'] }
export default function Games({ onReview, onPlay, onPaste, onAnalyse, onGo }) {
  const [games, setGames] = useStored('games', [])
  const [sure, setSure] = useState(false)
  const count = (o) => games.filter((g) => g.outcome === o).length
  const rated = games.filter((g) => g.accuracy !== null)
  const tools = <div className="page-tools"><button onClick={onPaste}><Icon name="check" size={20} />Bring in games</button><button onClick={onAnalyse}><Icon name="scope" size={20} />Analysis board</button></div>
  if (!games.length) {
    return (
      <section className="page empty">
        <span className="pic"><MiniBoard fen="r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1" /></span>
        <h1>No games yet</h1><p className="muted">Play one here, or bring in games you played somewhere else.</p><button className="go big" onClick={onPlay}>Play one</button>{tools}
      </section>
    )
  }
  return (
    <section className="page mid">
      <header className="page-head"><h1>Your games</h1>{tools}</header>
      <div className="tally">
        <div><b>{count('win')}</b><span>won</span></div><div><b>{count('draw')}</b><span>drawn</span></div><div><b>{count('loss')}</b><span>lost</span></div>
        {rated.length > 0 && <div><b>{(rated.reduce((s, g) => s + g.accuracy, 0) / rated.length).toFixed(0)}%</b><span>accuracy</span></div>}
      </div>
      <Weak games={games} onGo={onGo} />
      <ul className="game-list">{games.map((g) => (
        <li key={g.id}><button onClick={() => onReview(g)}>
          <span className={`swatch ${g.human}`} title={`You were ${g.human === 'white' ? 'White' : 'Black'}`} /><span className="who"><b>{g.bot}</b><span className="muted">{g.opening || `${Math.ceil(g.moves.length / 2)} moves`}</span></span>
          <span className="acc">{g.accuracy !== null ? `${g.accuracy.toFixed(0)}%` : 'Not reviewed'}</span><time className="muted">{new Date(g.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</time>
          <span className={`res ${g.outcome}`} role="img" aria-label={MARK[g.outcome][1]}>{MARK[g.outcome][0]}</span></button></li>))}</ul>
      {sure ? <div className="row"><span>Delete all {games.length} games?</span><button className="danger" onClick={() => { setGames([]); setSure(false) }}>Delete</button><button onClick={() => setSure(false)}>Keep</button></div>
        : <button className="quiet" onClick={() => setSure(true)}>Delete all</button>}
    </section>
  )
}
