import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Icon from './components/Icon'
import Logo from './components/Logo'
import Settings from './components/Settings'
import { START_FEN } from './lib/game'
import { glide } from './lib/motion'
import { dueNow, useStored, write } from './lib/store'
import Analyse from './views/Analyse'
import Basics from './views/Basics'
import Engine from './views/Engine'
import Games from './views/Games'
import Home from './views/Home'
import Play from './views/Play'
import Review from './views/Review'
import Openings from './views/Openings'
import Puzzles from './views/Puzzles'
import Train from './views/Train'
import Vision from './views/Vision'

// Six places to go. The others open from one of them.
const MENU = [['home', 'Home', 'home'], ['play', 'Play', 'board'], ['games', 'Review', 'check'], ['train', 'Train', 'target'], ['openings', 'Openings', 'book'], ['analyse', 'Analysis', 'scope']]
const UNDER = { review: 'games', puzzles: 'train', vision: 'train', basics: 'home', engine: 'home' }
const fromHash = () => { const h = location.hash.slice(1); return MENU.some(([k]) => k === h) || UNDER[h] ? h : 'home' }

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
  const [mistakes] = useStored('mistakes', []), due = dueNow(mistakes).length
  const go = (t) => { const way = placeOf(t) - placeOf(tab); now.current = t; location.hash = t; glide(() => { setTab(t); setVisit((v) => v + 1); scrollTo(0, 0) }, way) }
  const review = (game) => { setReviewing(game); go('review') }
  // a position from a game or a review, opened on the analysis board; the game waits
  const analyse = (from, moves, cursor, flip) => { write('analysis', { root: START_FEN, moves, cursor, flip, from }); go('analyse') }
  const bring = () => { setReviewing(null); go('review') }

  return (
    <div className="app">
      <header className="top">
        <a className="mark" href="#home" onClick={(e) => { e.preventDefault(); go('home') }}><Logo /><span>Outplay</span></a>
        <nav aria-label="Main" ref={nav}><i className="marker" ref={mark} aria-hidden="true" />{MENU.map(([k, l, icon], i) => <a key={k} style={{ '--i': i }} href={`#${k}`} aria-current={(UNDER[tab] || tab) === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(k) }}><Icon name={icon} size={20} /><span>{l}</span>{k === 'train' && due > 0 && <em className="due" aria-label={`${due} to train`}>{due > 99 ? '99+' : due}</em>}</a>)}</nav>
        <Settings onAbout={() => go('engine')} />
      </header>
      <main key={`${tab}${visit}`} className="view">
        {tab === 'home' && <Home onGo={go} onReview={review} onBring={bring} onBasics={() => go('basics')} />}
        {tab === 'basics' && <Basics onBack={() => go('home')} onPlay={() => go('play')} />}
        {tab === 'train' && <Train onGo={go} />}
        {tab === 'play' && <Play onReview={review} onLeave={go} onAnalyse={analyse} />}
        {tab === 'puzzles' && <Puzzles />}
        {tab === 'openings' && <Openings onStart={() => go('play')} />}
        {tab === 'vision' && <Vision onStart={() => go('play')} />}
        {tab === 'review' && <Review given={reviewing} onBack={() => go('games')} onTrain={() => go('train')} onPlay={() => go('play')} onAnalyse={(game, ...at) => { setReviewing(game); analyse('review', ...at) }} />}
        {tab === 'analyse' && <Analyse onBack={go} />}
        {tab === 'games' && <Games onReview={review} onPlay={() => go('play')} onPaste={bring} onAnalyse={() => go('analyse')} onGo={go} />}
        {tab === 'engine' && <Engine />}
      </main>
    </div>
  )
}
