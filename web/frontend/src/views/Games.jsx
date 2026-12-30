import { useState } from 'react'
import { useStored } from '../lib/store'

const WORD = { win: 'Won', loss: 'Lost', draw: 'Drew' }
export default function Games({ onReview, onPlay }) {
  const [games, setGames] = useStored('games', [])
  const [sure, setSure] = useState(false)
  if (!games.length) {
    return (
      <section className="page narrow"><h1>Your <em>games</em></h1>
        <p className="lead">Finished games are kept here, on this device, with their reviews.</p>
        <button className="cta" onClick={onPlay}>Play a game</button></section>
    )
  }
  const count = (o) => games.filter((g) => g.outcome === o).length
  const rated = games.filter((g) => g.accuracy !== null)
  const mean = (l) => l.reduce((s, g) => s + g.accuracy, 0) / l.length
  const by = Object.values(games.reduce((m, g) => { const k = g.opening || 'No named opening'; m[k] ||= { name: k, n: 0, win: 0 }; m[k].n += 1; if (g.outcome === 'win') m[k].win += 1; return m }, {})).sort((a, b) => b.n - a.n).slice(0, 6)
  const trend = [...rated].reverse().slice(-20)
  return (
    <section className="page">
      <h1>Your <em>games</em></h1>
      <div className="tally">
        <div><b>{count('win')}</b><span>won</span></div><div><b>{count('draw')}</b><span>drawn</span></div><div><b>{count('loss')}</b><span>lost</span></div>
        {rated.length > 0 && <div><b>{mean(rated).toFixed(0)}%</b><span>average accuracy</span></div>}
        {trend.length > 2 && <figure className="trend"><div>{trend.map((g) => <i key={g.id} title={`${g.accuracy.toFixed(0)}%`} style={{ height: `${Math.max(4, g.accuracy)}%` }} />)}</div><figcaption className="muted small">Accuracy, last {trend.length} games</figcaption></figure>}
      </div>
      <div className="columns">
        <div>
          <h2>Played</h2>
          <ul className="game-list">{games.map((g) => (
            <li key={g.id}><button onClick={() => onReview({ moves: g.moves, reviews: g.reviews, human: g.human })}>
              <span className={`res ${g.outcome}`}>{WORD[g.outcome]}</span><b>{g.bot}</b><span className="muted">{g.opening || 'No named opening'}</span>
              <span className="muted small">{Math.ceil(g.moves.length / 2)} moves{g.accuracy !== null ? `, ${g.accuracy.toFixed(0)}%` : ''}</span><time className="muted small">{new Date(g.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</time></button></li>))}</ul>
          {sure ? <div className="row"><span>Delete all {games.length} games?</span><button className="danger" onClick={() => { setGames([]); setSure(false) }}>Delete</button><button onClick={() => setSure(false)}>Keep them</button></div>
            : <button className="text" onClick={() => setSure(true)}>Delete all games</button>}
        </div>
        <div>
          <h2>Openings</h2>
          <ul className="bars">{by.map((o) => <li key={o.name}><span>{o.name}</span><span className="muted small">{o.win} of {o.n} won</span><i><u style={{ width: `${(o.win / o.n) * 100}%` }} /></i></li>)}</ul>
        </div>
      </div>
    </section>
  )
}
