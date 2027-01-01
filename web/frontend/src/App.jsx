import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Icon from './components/Icon'
import Settings from './components/Settings'
import { trainingState } from './lib/api'
import { START_FEN } from './lib/game'
import { glide } from './lib/motion'
import { newGame } from './lib/newgame'
import { useStored, write } from './lib/store'
import Analyse from './views/Analyse'
import Engine from './views/Engine'
import Games from './views/Games'
import Play from './views/Play'
import Review from './views/Review'
import Openings from './views/Openings'
import Puzzles from './views/Puzzles'
import Tal from './views/Tal'
import Vision from './views/Vision'
import Zero from './views/Zero'

// Seven things to do, and two to read about at the bottom. Review opens from Games.
const MENU = [['play', 'Play', 'board'], ['puzzles', 'Puzzles', 'target'], ['tal', 'Tal', 'flame'], ['openings', 'Openings', 'book'], ['vision', 'Vision', 'eye'], ['analyse', 'Analysis', 'scope'], ['games', 'Games', 'list'], ['zero', 'Zero', 'spark'], ['engine', 'About', 'chip']]
const UNDER = { review: 'games' }
const fromHash = () => { const h = location.hash.slice(1); return MENU.some(([k]) => k === h) || UNDER[h] ? h : 'play' }

const placeOf = (t) => MENU.findIndex(([k]) => k === (UNDER[t] || t))

/** The light behind the current menu item. It slides to the next one. */
function useMarker(tab) {
  const nav = useRef(null), mark = useRef(null)
  useLayoutEffect(() => {
    const put = () => { const a = nav.current?.querySelector('[aria-current]'), m = mark.current; if (a && m) { m.style.transform = `translate(${a.offsetLeft}px, ${a.offsetTop}px)`; m.style.width = `${a.offsetWidth}px`; m.style.height = `${a.offsetHeight}px` } }
    put()
    const ro = new ResizeObserver(put); ro.observe(nav.current)
    document.fonts?.ready.then(put)
    return () => ro.disconnect()
  }, [tab])
  return [nav, mark]
}

export default function App() {
  const [tab, setTab] = useState(fromHash)
  const [visit, setVisit] = useState(0)              // pressing a menu item always opens its first page
  const [reviewing, setReviewing] = useState(null)
  const [nav, mark] = useMarker(tab)
  useStored('pieces', 'staunty')                     // small pictures of pieces follow the chosen set
  useEffect(() => { const root = document.documentElement; const id = setTimeout(() => root.classList.remove('opening'), 1300); return () => clearTimeout(id) }, [])
  const now = useRef(tab)
  now.current = tab
  useEffect(() => { const f = () => { const t = fromHash(); if (t !== now.current) glide(() => setTab(t), placeOf(t) - placeOf(now.current)) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const [learning, setLearning] = useState(false)      // Zero trains in the background: say so on its tab
  useEffect(() => {
    const ask = () => trainingState().then((s) => setLearning(s.running)).catch(() => setLearning(false))
    ask()
    const id = setInterval(ask, 10000)
    return () => clearInterval(id)
  }, [tab])
  const go = (t) => { const way = placeOf(t) - placeOf(tab); now.current = t; location.hash = t; glide(() => { setTab(t); setVisit((v) => v + 1); scrollTo(0, 0) }, way) }
  const review = (game) => { setReviewing(game); go('review') }
  // a position from a game or a review, opened on the analysis board; the game waits
  const analyse = (from, moves, cursor, flip) => { write('analysis', { root: START_FEN, moves, cursor, flip, from }); go('analyse') }
  const playZero = () => { newGame({ bot: 'zero', human: 'white' }); go('play') }

  return (
    <div className="app">
      <header className="top">
        <a className="mark" href="#play" onClick={(e) => { e.preventDefault(); go('play') }}>
          <svg viewBox="3 4 24 24" aria-hidden="true"><path d="M8.500 27.500h15.500v-1.500c0-1-.5-1.800-1.300-2.200.9-7.300-.7-14.900-8.700-16.500L12.500 4.300l-1.300 3.300c-1.600 1-2.600 2.600-3.200 4.500l-3 4.600c-.6 1-.2 2.200.8 2.700l1.500.7c.8.4 1.700.2 2.300-.4l1.700-1.600c1.200.1 2.300-.1 3.300-.7-.4 2.900-4.300 3.700-4.900 6.500-.7.4-1.200 1.200-1.200 2.100zM12.300 10.600a1.150 1.150 0 1 0 .01 0z" fill="currentColor" fillRule="evenodd" /></svg>
          <span>Chess Engine</span>
        </a>
        <nav aria-label="Main" ref={nav}><i className="marker" ref={mark} aria-hidden="true" />{MENU.map(([k, l, icon], i) => <a key={k} style={{ '--i': i }} className={k === 'zero' ? 'low' : ''} href={`#${k}`} aria-current={(UNDER[tab] || tab) === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(k) }}><Icon name={icon} size={20} /><span>{l}</span>{k === 'zero' && learning && <i className="on-air" role="img" aria-label="training now" />}</a>)}</nav>
        <Settings />
      </header>
      <main key={`${tab}${visit}`} className="view">
        {tab === 'play' && <Play onReview={review} onLeave={go} onAnalyse={analyse} />}
        {tab === 'puzzles' && <Puzzles />}
        {tab === 'tal' && <Tal onStart={() => go('play')} />}
        {tab === 'openings' && <Openings onStart={() => go('play')} />}
        {tab === 'vision' && <Vision onStart={() => go('play')} />}
        {tab === 'review' && <Review given={reviewing} onBack={() => go('games')} onAnalyse={(game, ...at) => { setReviewing(game); analyse('review', ...at) }} />}
        {tab === 'analyse' && <Analyse onBack={go} />}
        {tab === 'games' && <Games onReview={review} onPlay={() => go('play')} onPaste={() => { setReviewing(null); go('review') }} onAnalyse={() => go('analyse')} onGo={go} />}
        {tab === 'zero' && <Zero onPlay={playZero} />}
        {tab === 'engine' && <Engine />}
      </main>
    </div>
  )
}
