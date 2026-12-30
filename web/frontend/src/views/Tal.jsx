import { useEffect, useMemo, useRef, useState } from 'react'
import Board, { MiniBoard } from '../components/Board'
import Icon from '../components/Icon'
import { Comment } from '../components/Moves'
import { positionOf, sanToUci, talGames } from '../lib/api'
import { judge, wake } from '../lib/coach'
import { START_FEN } from '../lib/game'
import { newGame } from '../lib/newgame'
import { PEOPLE } from '../lib/opponents'
import { soundFor } from '../lib/sound'
import { useStored } from '../lib/store'
import { RATE, SHARP } from '../lib/tal'
import { Rated } from './Puzzles'

const NONE = []
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
// Three of the positions people remember him for, drawn on the cards.
const CARD = {
  guess: '2r3k1/1p2ppbp/p5p1/q2P4/2P1Pnn1/2N1B1P1/PP2RP1P/R2Q1BK1 w - - 0 1',
  sac: 'r1bq1rk1/ppp1nppp/3bp3/3p4/3P4/2PBPN2/PP3PPP/R1BQ1RK1 w - - 0 1',
}

export default function Tal({ onStart }) {
  const [mode, setMode] = useState(null)
  useEffect(() => { wake() }, [])
  const back = <div className="panel-title"><button className="icon-btn" aria-label="Back" onClick={() => setMode(null)}><Icon name="prev" /></button><h1>{mode === 'sac' ? 'Sacrifice or not?' : 'Be Tal'}</h1></div>
  if (mode === 'sac') return <Rated set="tal" tabs={back} title="It might work. It might not." />
  if (mode === 'guess') return <Guess back={back} />
  return <Home onPick={setMode} onStart={onStart} />
}

function Home({ onPick, onStart }) {
  const [games] = useStored('talgames', [])
  const [stars] = useStored('talstars', {})
  const [r] = useStored('rate.tal', RATE)
  const [s, setS] = useStored('talsetup', { bot: 'maia-1300' })
  const [busy, setBusy] = useState(false)
  const sum = (k) => games.reduce((n, g) => n + g[k], 0)
  const play = async () => {
    setBusy(true)
    try {
      const o = SHARP[Math.floor(Math.random() * SHARP.length)]
      const { moves } = await sanToUci(o.line)
      newGame({ bot: s.bot, human: o.side, coach: 'off', mode: 'tal', moves }); onStart()
    } finally { setBusy(false) }
  }
  return (
    <section className="page tal">
      <header className="tal-head"><h1>Play like Tal</h1></header>
      <div className="tal-cards">
        <button onClick={() => onPick('guess')}><Pic fen={CARD.guess} /><h2>Be Tal</h2><p>Find his moves in his own games.</p><span className="tal-meta">{Object.keys(stars).length} played</span></button>
        <button onClick={() => onPick('sac')}><Pic fen={CARD.sac} /><h2>Sacrifice or not?</h2><p>Some work. Some are traps.</p><span className="tal-meta">Rating {r.r}</span></button>
        <div className="tal-play"><Pic fen="rnbqkb1r/pp2pkp1/2p2n1p/8/3P4/5N2/PPP2PPP/R1BQKB1R b KQ - 0 1" /><h2>Tal game</h2><p>A sharp opening. No safety net.</p>
          <span className="tal-go"><select aria-label="Opponent" value={s.bot} onChange={(e) => setS({ bot: e.target.value })}>{PEOPLE.map((o) => <option key={o.id} value={o.id}>{o.name} {o.rating}</option>)}</select><button className="go" onClick={play} disabled={busy}>Play</button></span></div>
      </div>
      {games.length > 0 && (
        <div className="tal-report"><h2>Your sacrifices</h2>
          <div className="tally"><div><b>{sum('found')}</b><span>found</span></div><div><b>{sum('missed')}</b><span>missed</span></div><div><b>{sum('early')}</b><span>too early</span></div><div><b>{games.filter((g) => g.outcome === 'win').length}/{games.length}</b><span>Tal games won</span></div>
            {games.length > 2 && <figure className="stacks" aria-label="Sacrifices in your last games">{[...games].reverse().slice(-24).map((g) => <span key={g.id} title={`${g.found} found, ${g.missed} missed, ${g.early} too early`}>{['found', 'missed', 'early'].flatMap((k) => Array.from({ length: g[k] }, (_, i) => <i key={k + i} className={k} />))}</span>)}</figure>}</div>
        </div>
      )}
    </section>
  )
}
const Pic = ({ fen }) => <span className="pic"><MiniBoard fen={fen} /></span>

function Guess({ back }) {
  const [games, setGames] = useState(null)
  const [error, setError] = useState('')
  const [stars] = useStored('talstars', {})
  const [g, setG] = useState(null)
  useEffect(() => { talGames().then(setGames).catch((e) => setError(e.message)) }, [])
  if (g) return <Chair key={g.id} g={g} onBack={() => setG(null)} onNext={() => { const i = games.indexOf(g); setG(games[(i + 1) % games.length]) }} />
  return (
    <section className="page tal">{back}
      {error && <p className="error">{error}</p>}
      <div className="tal-games">{(games || []).map((x) => (
        <button key={x.id} onClick={() => setG(x)}><Pic fen={x.fen} /><span><b>{x.foe}</b><em>{x.year}</em></span><Stars n={stars[x.id]} /></button>))}</div>
    </section>
  )
}
const Stars = ({ n = 0 }) => <span className="stars" aria-label={`${n} of 3 stars`}>{[1, 2, 3].map((i) => <i key={i} className={i <= n ? 'on' : ''}>★</i>)}</span>

/** One of Tal's games, from his chair. The game runs by itself and stops at his big moves. */
function Chair({ g, onBack, onNext }) {
  const [fens, setFens] = useState([START_FEN])
  const [ply, setPly] = useState(0)
  const [state, setState] = useState('run')        // run | ask | check | told | end
  const [legal, setLegal] = useState(NONE)
  const [tried, setTried] = useState(null)         // {uci, fen} while your own move is on the board
  const [talk, setTalk] = useState(null)
  const [points, setPoints] = useState([])
  const [error, setError] = useState('')
  const [stars, setStars] = useStored('talstars', {})
  const sans = useRef([])
  const asks = useMemo(() => new Map(g.moments.map((m) => [m[0], m])), [g])
  useEffect(() => { const c = new AbortController(); positionOf({ moves: g.moves }, c.signal).then((p) => { sans.current = p.san; setFens(p.fens) }).catch((e) => { if (e.name !== 'AbortError') setError(e.message) }); return () => c.abort() }, [g])
  const ready = fens.length > 1

  useEffect(() => {
    if (state !== 'run' || !ready) return undefined
    if (ply >= g.moves.length) {
      const max = g.moments.length * 3, got = points.reduce((a, b) => a + b, 0), n = got >= max * 0.7 ? 3 : got >= max * 0.4 ? 2 : got > 0 ? 1 : 0
      setStars((s) => ({ ...s, [g.id]: Math.max(s[g.id] || 0, n) })); setState('end'); return undefined
    }
    if (asks.has(ply) && points.length <= g.moments.findIndex((m) => m[0] === ply)) {
      const c = new AbortController()
      positionOf({ moves: g.moves.slice(0, ply) }, c.signal).then((p) => { setLegal(p.legal); setState('ask') }).catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
      return () => c.abort()
    }
    const near = g.moments.some((m) => m[0] - ply >= 0 && m[0] - ply <= 4) || (ply > 0 && asks.has(ply - 1))
    const id = setTimeout(() => { soundFor(sans.current[ply], ply === g.moves.length - 1); setPly(ply + 1) }, near ? 600 : 90)
    return () => clearTimeout(id)
  }, [state, ply, ready, g, asks, points, setStars])

  const guess = async (uci) => {
    const m = asks.get(ply), before = g.moves.slice(0, ply), his = g.moves[ply]
    setState('check')
    try {
      const mine = await positionOf({ moves: [...before, uci] })
      setTried({ uci, fen: mine.fen }); soundFor(mine.san.at(-1))
      const [row, tal] = await Promise.all([uci === his ? null : judge({ moves: [...before, uci] }), judge({ moves: [...before, his] })])
      const ok = uci === his, fine = !ok && ['best', 'excellent', 'good', 'brilliant'].includes(row.label)
      if (!ok) { await sleep(900); setTried(null) }
      setPly(ply + 1); if (!ok) soundFor(sans.current[ply])
      setTried(null)
      setPoints((p) => [...p, ok ? 3 : fine ? 1 : 0])
      const truth = m[1] !== 'sacrifice' ? null : m[2] <= 40 ? 'Sound.' : m[2] <= 150 ? 'Risky, and it worked.' : 'Unsound! He won anyway.'
      const row2 = m[1] === 'sacrifice' ? { ...tal, text: `${tal.san} gives up ${{ 1: 'a pawn', 2: 'two pawns’ worth', 3: 'a piece', 4: 'more than a piece', 5: 'a rook' }[m[4]] || 'the heavy pieces'}.` } : tal
      setTalk({ ok, fine, row: { ...row2, uci: his }, truth, mine: mine.san.at(-1), label: m[1] === 'sacrifice' ? (m[2] <= 40 ? 'brilliant' : 'brave') : 'best' })
      setState('told')
    } catch (e) { setError(e.message); setTried(null); setState('ask') }
  }
  const on = () => { setTalk(null); setState('run') }
  const you = state === 'ask'
  const fen = tried?.fen || fens[Math.min(ply, fens.length - 1)]
  const got = points.reduce((a, b) => a + b, 0)
  const head = state === 'told' ? (talk.ok ? 'Just like Tal!' : talk.fine ? 'Good move' : 'Tal played') : state === 'ask' || state === 'check' ? 'Your move, Misha' : state === 'end' ? 'Tal wins' : ' '
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col">
        <Board fen={fen} orientation={g.side} legal={you ? legal : NONE} turn={fen.split(' ')[1] === 'b' ? 'black' : 'white'} lastMove={tried ? tried.uci : g.moves[ply - 1]} canMove={(c) => you && c === g.side[0]} onMove={guess}
          inCheck={!tried && Boolean(sans.current[ply - 1]?.match(/[+#]/))} badges={state === 'told' ? [{ key: ply, square: g.moves[ply - 1].slice(2, 4), label: talk.label }] : NONE} />
      </div>
      <aside className="side setup">
        <div className="panel-title"><button className="icon-btn" aria-label="All games" onClick={onBack}><Icon name="prev" /></button><h1>{g.foe} <span>{g.year}</span></h1></div>
        <div className={`banner ${state === 'told' ? (talk.ok ? 'solved' : talk.fine ? 'shown' : 'wrong') : ''}`}><span className={`swatch ${g.side}`} /><h2>{head}</h2></div>
        <div className="solve">
          {error && <p className="error">{error}</p>}
          {talk && <Comment row={{ ...talk.row, label: talk.label }}>{talk.truth && <b>{talk.truth}</b>}</Comment>}
          {state === 'end' && <div className="end-stars"><Stars n={stars[g.id]} /></div>}
          <ul className="dots-row" aria-label={`${got} points`}>{g.moments.map((m, i) => <li key={m[0]} className={points[i] === 3 ? 'full' : points[i] === 1 ? 'half' : points[i] === 0 ? 'none' : ''} />)}</ul>
        </div>
        <div className="solve-foot">{state === 'told' ? <button className="go big" onClick={on} autoFocus>Continue</button> : state === 'end' ? <button className="go big" onClick={onNext}>Next game</button> : null}</div>
      </aside>
    </section>
  )
}
