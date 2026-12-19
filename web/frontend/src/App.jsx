import { useEffect, useState } from 'react'
import Play from './views/Play'
import Review from './views/Review'
import Analyse from './views/Analyse'
import Engine from './views/Engine'
import Icon from './components/Icon'
import { setSound, soundOn } from './lib/sound'

const TABS = [['play', 'Play'], ['review', 'Review'], ['analyse', 'Analyse'], ['engine', 'Engine']]
const fromHash = () => { const h = location.hash.slice(1); return TABS.some(([k]) => k === h) ? h : 'play' }

export default function App() {
  const [tab, setTab] = useState(fromHash)
  const [reviewMoves, setReviewMoves] = useState(null)
  const [snd, setSnd] = useState(soundOn())
  useEffect(() => { const f = () => setTab(fromHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const go = (t) => { location.hash = t; setTab(t) }

  return (
    <div className="app">
      <header className="top">
        <a className="mark" href="#play" onClick={() => go('play')}>
          <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M12 33h17l-1.5-4c-2-1-3-3-2.5-6l3-4c.5-3-1-6-4-7l-1-3-2 2c-4 1-7 4-7.5 8l3 .5L13 24c0 3 1 5 2.5 5z" fill="currentColor" /></svg>
          <span>Chess <em>Engine</em></span>
        </a>
        <nav aria-label="Main">{TABS.map(([k, l]) => <a key={k} href={`#${k}`} aria-current={tab === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(k) }}>{l}</a>)}</nav>
        <button className="icon-btn" onClick={() => { setSound(!snd); setSnd(!snd) }} aria-label={snd ? 'Turn sound off' : 'Turn sound on'}><Icon name={snd ? 'sound' : 'mute'} /></button>
      </header>
      <main key={tab} className="view">
        {tab === 'play' && <Play onReview={(m) => { setReviewMoves([...m]); go('review') }} />}
        {tab === 'review' && <Review moves={reviewMoves} />}
        {tab === 'analyse' && <Analyse />}
        {tab === 'engine' && <Engine />}
      </main>
      <footer className="foot">A chess engine written from scratch in Python · FastAPI · React · Board by react-chessboard</footer>
    </div>
  )
}
