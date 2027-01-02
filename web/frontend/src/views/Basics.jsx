import { useEffect, useRef, useState } from 'react'
import Board from '../components/Board'
import Icon from '../components/Icon'
import { positionOf } from '../lib/api'
import { BASICS } from '../lib/basics'
import { applyUci } from '../lib/game'
import { newGame } from '../lib/newgame'
import { soundFor } from '../lib/sound'

const NONE = []
/** For somebody who has never played. */
export default function Basics({ onBack, onPlay }) {
  const [n, setN] = useState(0), [played, setPlayed] = useState(null), [legal, setLegal] = useState(NONE), [no, setNo] = useState(false)
  const s = BASICS[n], timer = useRef(0)
  useEffect(() => { setLegal(NONE); if (!s) return undefined; const ctl = new AbortController(); positionOf({ fen: s.fen }, ctl.signal).then((p) => setLegal(p.legal)).catch(() => {}); return () => ctl.abort() }, [s])
  useEffect(() => () => clearTimeout(timer.current), [])
  const play = (uci) => {
    setPlayed(uci)
    if (uci === s.move) { soundFor(n > 5 ? 'R+' : 'x', false); setNo(false); timer.current = setTimeout(() => { setPlayed(null); setN(n + 1) }, 1100) } else { setNo(true); timer.current = setTimeout(() => setPlayed(null), 650) }
  }
  const last = BASICS.at(-1), fen = s ? (played ? applyUci(s.fen, played) : s.fen) : applyUci(last.fen, last.move)
  const start = (elo) => { newGame({ bot: `elo-${elo}`, human: 'white', clockId: 'none', mode: 'play', talk: false }); onPlay() }
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={fen} legal={played ? NONE : legal} turn={fen.split(' ')[1] === 'b' ? 'black' : 'white'} canMove={(c) => Boolean(s) && !played && c === 'w'} onMove={play} lastMove={played || undefined}
        badges={played && played === s?.move ? [{ key: n, square: played.slice(2, 4), label: 'best' }] : NONE} /></div>
      <aside className="side basics">
        <header className="talk-head"><h1>The first moves</h1><button className="icon-btn" aria-label="Back" onClick={onBack}><Icon name="close" /></button></header>
        <ol className="bar-steps" aria-label={`Step ${Math.min(n + 1, BASICS.length)} of ${BASICS.length}`}>{BASICS.map((b, i) => <li key={b.title} className={i < n ? 'on' : i === n ? 'now' : ''} />)}</ol>
        {s ? <div className="ask-move" key={n}><h2>{s.title}</h2><p>{s.words}</p>{no && <p className="error">Only the {n > 5 ? 'rook to the last row' : 'capture'} counts here. Try again.</p>}</div>
          : <><div className="ask-move"><h2>You can play chess.</h2><p>That was checkmate, and every game is about reaching it. Now a real game against an opponent who just learned the rules, like you. Afterwards the coach goes through it with you.</p></div>
            <div className="solve-foot bare"><button className="go big" onClick={() => start(400)} autoFocus>Play my first game</button></div></>}
      </aside>
    </section>
  )
}
