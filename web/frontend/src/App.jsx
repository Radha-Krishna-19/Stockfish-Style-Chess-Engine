import { useEffect, useState } from 'react'
import Icon from './components/Icon'
import Settings from './components/Settings'
import { trainingState } from './lib/api'
import { newGame } from './lib/newgame'
import Analyse from './views/Analyse'
import Engine from './views/Engine'
import Games from './views/Games'
import Play from './views/Play'
import Review from './views/Review'
import Openings from './views/Openings'
import Puzzles from './views/Puzzles'
import Tal from './views/Tal'
import Zero from './views/Zero'

// Five things to do, and two to read about at the bottom. Review and Analysis open from Games.
const MENU = [['play', 'Play', 'board'], ['puzzles', 'Puzzles', 'target'], ['tal', 'Tal', 'flame'], ['openings', 'Openings', 'book'], ['games', 'Games', 'list'], ['zero', 'Zero', 'spark'], ['engine', 'About', 'chip']]
const UNDER = { review: 'games', analyse: 'games' }
const fromHash = () => { const h = location.hash.slice(1); return MENU.some(([k]) => k === h) || UNDER[h] ? h : 'play' }

export default function App() {
  const [tab, setTab] = useState(fromHash)
  const [visit, setVisit] = useState(0)              // pressing a menu item always opens its first page
  const [reviewing, setReviewing] = useState(null)
  useEffect(() => { const f = () => setTab(fromHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const [learning, setLearning] = useState(false)      // Zero trains in the background: say so on its tab
  useEffect(() => {
    const ask = () => trainingState().then((s) => setLearning(s.running)).catch(() => setLearning(false))
    ask()
    const id = setInterval(ask, 10000)
    return () => clearInterval(id)
  }, [tab])
  const go = (t) => { location.hash = t; setTab(t); setVisit((v) => v + 1); scrollTo(0, 0) }
  const review = (game) => { setReviewing(game); go('review') }
  const playZero = () => { newGame({ bot: 'zero', human: 'white' }); go('play') }

  return (
    <div className="app">
      <header className="top">
        <a className="mark" href="#play" onClick={(e) => { e.preventDefault(); go('play') }}>
          <svg viewBox="8.5 9 24 24" aria-hidden="true"><path d="M12 33h17l-1.5-4c-2-1-3-3-2.5-6l3-4c.5-3-1-6-4-7l-1-3-2 2c-4 1-7 4-7.5 8l3 .5L13 24c0 3 1 5 2.5 5z" fill="currentColor" /></svg>
          <span>Chess Engine</span>
        </a>
        <nav aria-label="Main">{MENU.map(([k, l, icon]) => <a key={k} className={k === 'zero' ? 'low' : ''} href={`#${k}`} aria-current={(UNDER[tab] || tab) === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(k) }}><Icon name={icon} size={20} /><span>{l}</span>{k === 'zero' && learning && <i className="on-air" role="img" aria-label="training now" />}</a>)}</nav>
        <Settings />
      </header>
      <main key={`${tab}${visit}`} className="view">
        {tab === 'play' && <Play onReview={review} onLeave={go} />}
        {tab === 'puzzles' && <Puzzles />}
        {tab === 'tal' && <Tal onStart={() => go('play')} />}
        {tab === 'openings' && <Openings onStart={() => go('play')} />}
        {tab === 'review' && <Review given={reviewing} onBack={() => go('games')} />}
        {tab === 'analyse' && <Analyse />}
        {tab === 'games' && <Games onReview={review} onPlay={() => go('play')} onPaste={() => { setReviewing(null); go('review') }} onAnalyse={() => go('analyse')} />}
        {tab === 'zero' && <Zero onPlay={playZero} />}
        {tab === 'engine' && <Engine />}
      </main>
    </div>
  )
}
