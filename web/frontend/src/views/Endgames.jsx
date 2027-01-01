import { useCallback, useEffect, useRef, useState } from 'react'
import Board from '../components/Board'
import Icon from '../components/Icon'
import { endgame, positionOf } from '../lib/api'
import { applyUci, START_FEN } from '../lib/game'
import { glide } from '../lib/motion'
import { soundFor } from '../lib/sound'
import { useStored } from '../lib/store'
import { pieceSrc } from '../lib/theme'

const NONE = []
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const ALL = [
  ['q', 'Queen', 'Q', 'Never more than 10 moves. Learn this one first.'],
  ['r', 'Rook', 'R', 'Build a box and shrink it. At most 16 moves.'],
  ['bb', 'Two bishops', 'BB', 'Two diagonals make a wall. At most 19 moves.'],
  ['bn', 'Bishop and knight', 'BN', 'The hardest: up to 33 moves, and only in two of the corners.'],
  ['nn', 'Two knights', 'NN', 'Cannot be forced. See why, and when to take the draw.'],
]

export default function Endgames({ tabs }) {
  const [done, setDone] = useStored('endgames', {})             // {bn: [wins, fewest moves over the best]}
  const [kind, setKind] = useState(null)
  if (kind) return <Trainer key={kind} kind={kind} onBack={() => glide(() => setKind(null), -1)} onWin={(extra) => setDone((d) => { const [n, x] = d[kind] || [0, 99]; return { ...d, [kind]: [n + 1, Math.min(x, extra)] } })} />
  return (
    <section className="stage">
      <span className="evalbar-gap" /><div className="board-col"><Board fen="8/8/8/3k4/8/3KBN2/8/8 w - - 0 1" /></div>
      <aside className="side setup">{tabs}
        <ul className="drills ends">{ALL.map(([k, name, ps, text]) => (
          <li key={k}><button onClick={() => glide(() => setKind(k), 1)}><span className="pair">{[...ps].map((p, i) => <img key={i} src={pieceSrc(`w${p}`)} alt="" />)}</span><b>{name}</b><span className="muted">{text}</span>{done[k] ? <output>{done[k][0]}×</output> : <Icon name="next" size={18} />}</button></li>))}</ul>
        <p className="muted small ends-note">You have White. Black always defends perfectly.</p>
      </aside>
    </section>
  )
}

function Trainer({ kind, onBack, onWin }) {
  const [now, setNow] = useState(null)             // what the tables say: {fen, mate_in, best, step, text}
  const [legal, setLegal] = useState(NONE)
  const [fen, setFen] = useState(null)             // what the board shows
  const [last, setLast] = useState(null)
  const [moves, setMoves] = useState([])           // your turns so far: [{now, last}], for undo
  const [note, setNote] = useState(null)
  const [end, setEnd] = useState(null)             // mate | stalemate | lost | long
  const [help, setHelp] = useState(false)
  const [error, setError] = useState('')
  const first = useRef(null), turn = useRef(0), name = ALL.find(([k]) => k === kind)[1]

  const show = useCallback(async (s, l) => { setNow(s); setFen(s.fen); setLast(l); const p = await positionOf({ fen: s.fen }); setLegal(p.legal) }, [])
  const fresh = useCallback(async () => {
    const me = ++turn.current
    setEnd(null); setNote(null); setMoves([]); setHelp(false); setError(''); setLegal(NONE)
    try { const s = await endgame({ kind }); if (turn.current !== me) return; first.current = s.mate_in; await show(s, null) } catch (e) { setError(e.message) }
  }, [kind, show])
  useEffect(() => { fresh(); return () => { turn.current++ } }, [fresh])      // eslint-disable-line react-hooks/exhaustive-deps

  const play = async (uci) => {
    const me = ++turn.current, was = now, list = [...moves, { now, last }], mid = applyUci(now.fen, uci)
    setHelp(false); setLegal(NONE); setMoves(list); setFen(mid); setLast(uci); setNote(null)
    try {
      const began = Date.now(), r = await endgame({ fen: mid })
      if (turn.current !== me) return
      soundFor(r.over && !r.reply ? '#' : 'x', r.over === 'mate')
      if (r.over === 'mate') { setEnd('mate'); onWin(list.length - first.current); return }
      if (r.over === 'stalemate') { setEnd('stalemate'); return }
      await sleep(Math.max(0, 420 - (Date.now() - began)))
      if (turn.current !== me) return
      soundFor('e4', false)
      if (r.over === 'lost') { setFen(r.fen); setLast(r.reply); setEnd('lost'); return }
      await show(r, r.reply)
      if (kind === 'nn') { setEnd('missed'); return }
      if (r.mate_in === null) { setEnd('drawn'); return }
      if (list.length >= 50) { setEnd('long'); return }
      const cost = r.mate_in - (was.mate_in - 1)
      setNote(cost <= 0 ? null : `That was ${cost === 1 ? 'one move' : `${cost} moves`} slower than the best.`)
    } catch (e) { setError(e.message) }
  }
  const undo = () => { const m = moves.at(-1); if (!m) return; turn.current++; setMoves(moves.slice(0, -1)); setEnd(null); setNote(null); setHelp(false); show(m.now, m.last) }
  const over = Boolean(end), won = end === 'mate', extra = moves.length - first.current
  const title = won ? 'Checkmate' : end ? { stalemate: 'Stalemate', lost: 'He took a piece', drawn: 'The win is gone', long: 'Draw: 50 moves', missed: 'He got away' }[end] : kind === 'nn' ? 'Mate in one' : now ? `Mate in ${now.mate_in}` : name
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={fen || START_FEN.replace(/^\S+/, '8/8/8/8/8/8/8/8')} legal={over ? NONE : legal} lastMove={last} turn={fen?.split(' ')[1] === 'b' ? 'black' : 'white'} canMove={(c) => !over && c === 'w' && legal.length > 0} onMove={play}
        inCheck={false} arrows={help && now?.best?.[0] && !over ? [{ startSquare: now.best[0].slice(0, 2), endSquare: now.best[0].slice(2, 4), kind: 'best' }] : NONE} /></div>
      <aside className="side setup">
        <div className="panel-title"><button className="icon-btn" aria-label="Back to endgames" onClick={onBack}><Icon name="prev" /></button><h1>{name}</h1></div>
        <div className={`banner ${won ? 'solved' : end ? 'wrong' : ''}`}><span className="swatch white" /><h2>{title}</h2>{!over && kind !== 'nn' && <span className="turns">{moves.length ? `Move ${moves.length + 1}` : 'with best play'}</span>}</div>
        <div className="solve vision">
          {error && <p className="error">{error}</p>}
          {won && kind !== 'nn' && <p>{extra <= 0 ? <>In <b>{moves.length}</b> moves. Nobody could do it faster.</> : <>In <b>{moves.length}</b> moves. The fastest was {first.current}.</>}</p>}
          {end === 'stalemate' && <p>He is not in check and cannot move, so it is a draw. Always leave him one square until the mating move.</p>}
          {end === 'lost' && <p>A piece next to his king needs your king beside it.</p>}
          {end === 'drawn' && <p>From here it cannot be won any more.</p>}
          {end === 'long' && <p>Fifty moves without a capture is a draw. You were still {now.mate_in} moves from mate.</p>}
          {end === 'missed' && <p>And from here it can never be forced again.</p>}
          {!over && now && kind !== 'nn' && <ol className="method" aria-label="The method">{[1, 2, 3].map((i) => <li key={i} className={i === now.step ? 'on' : i < now.step ? 'past' : ''} />)}</ol>}
          {!over && now && <p>{now.text}</p>}
          {!over && note && <p className="muted">{note}</p>}
          {kind === 'nn' && <p className="muted">Two knights can give mate, but only if Black steps into it. With good play the king always slips out, because covering his last square would leave him stalemated a move too early. If you have only two knights left, offer the draw, unless he is short of time.</p>}
        </div>
        <div className="solve-foot">{over ? <div className="tools confirm">{!won && <button className="go" onClick={undo}>Take it back</button>}<button className={won ? 'go' : ''} onClick={fresh} autoFocus={won}>New position</button></div>
          : <div className="tools"><button onClick={undo} disabled={!moves.length}><Icon name="undo" size={20} /><span>Undo</span></button><button onClick={fresh}><Icon name="plus" size={20} /><span>New</span></button><button onClick={() => setHelp(true)} disabled={!now || help}><Icon name="hint" size={20} /><span>Hint</span></button></div>}</div>
      </aside>
    </section>
  )
}
