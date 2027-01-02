import { useState } from 'react'
import Board from '../components/Board'
import Icon from '../components/Icon'
import { sanToUci } from '../lib/api'
import { START_FEN } from '../lib/game'
import { asSaved, fromPgn, gamesOf, splitPgn } from '../lib/importer'
import { glide } from '../lib/motion'
import { saveGame, useStored } from '../lib/store'
import { Sides } from './Setup'

const SITES = [['chesscom', 'Chess.com'], ['lichess', 'Lichess'], ['paste', 'Paste']]
const MARK = { win: ['+', 'Won'], loss: ['−', 'Lost'], draw: ['=', 'Drew'] }
const outcome = (g) => (g.tag === '1/2-1/2' ? 'draw' : (g.tag === '1-0') === (g.human === 'white') ? 'win' : 'loss')

/** Bring in games from somewhere else. onGame(game) opens one, ready to go through. */
export default function Bring({ onGame, onBack }) {
  const [who, setWho] = useStored('accounts', {})
  const [site, setSite] = useState('chesscom')
  const [text, setText] = useState('')
  const [side, setSide] = useState('white')
  const [list, setList] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (job) => { setError(''); setBusy(true); try { await job() } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const open = (g, human) => run(async () => {
    const r = await sanToUci(g.sans)
    if (!r.moves.length) throw new Error('There are no moves in that text.')
    const game = asSaved(g, human, r.moves)
    saveGame(game); glide(() => onGame(game))
  })
  const fetchAll = (e) => { e.preventDefault(); run(async () => { const games = await gamesOf(site, who[site]); glide(() => setList(games)) }) }
  const paste = () => run(async () => {
    const found = splitPgn(text).map((t) => fromPgn(t))
    if (!found.length) throw new Error('There are no moves in that text.')
    if (found.length === 1) { await open(found[0], side); return }
    setList(found.map((g) => ({ ...g, human: side })))
  })
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={START_FEN} /></div>
      <aside className="side setup bring">
        <div className="panel-title"><button className="icon-btn" aria-label="Back" onClick={() => (list ? glide(() => setList(null), -1) : onBack())}><Icon name="prev" /></button><h1>{list ? 'Pick a game' : 'Bring in your games'}</h1></div>
        {list ? (
          <ul className="bring-list">{list.map((g, n) => { const foe = g.human === 'white' ? 'black' : 'white', o = outcome(g); return (
            <li key={n}><button disabled={busy} onClick={() => open(g, g.human)}><span className={`swatch ${g.human}`} /><span><b>{g[foe]}{g[`${foe}Elo`] ? ` ${g[`${foe}Elo`]}` : ''}</b><span className="muted small">{Math.ceil(g.sans.length / 2)} moves{g.date ? `, ${new Date(g.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span></span><span className={`res ${o}`} role="img" aria-label={MARK[o][1]}>{MARK[o][0]}</span></button></li>) })}</ul>
        ) : (
          <>
            <div className="tabs three" role="group" aria-label="From">{SITES.map(([k, l]) => <button key={k} aria-pressed={site === k} onClick={() => { setSite(k); setError('') }}>{l}</button>)}</div>
            {site === 'paste' ? (
              <><div className="paste"><label className="muted" htmlFor="pgn">Paste the game (PGN). Any site can export it.</label>
                <textarea id="pgn" className="pgn" value={text} onChange={(e) => setText(e.target.value)} placeholder="1. e4 e5 2. Nf3 Nc6 …" />
                <div className="start-row"><span>You played</span><Sides value={side} onPick={(v) => setSide(v === 'random' ? 'white' : v)} /></div>
                {error && <p className="error">{error}</p>}</div>
              <div className="solve-foot"><button className="go big" onClick={paste} disabled={!text.trim() || busy}>{busy ? 'Reading…' : 'Go through it'}</button></div></>
            ) : (
              <form className="bring-form" onSubmit={fetchAll}>
                <div className="paste"><label className="muted" htmlFor="user">Your username on {site === 'lichess' ? 'Lichess' : 'Chess.com'}</label>
                  <input id="user" autoComplete="username" spellCheck="false" value={who[site] || ''} onChange={(e) => setWho({ ...who, [site]: e.target.value })} />
                  <p className="muted small">Only your public games are read. No password is needed.</p>
                  {error && <p className="error">{error}</p>}</div>
                <div className="solve-foot"><button className="go big" disabled={!who[site]?.trim() || busy}>{busy ? 'Looking…' : 'Find my games'}</button></div>
              </form>)}
          </>)}
      </aside>
    </section>
  )
}
