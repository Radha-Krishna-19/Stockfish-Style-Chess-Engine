import { useCallback, useEffect, useRef, useState } from 'react'
import Board from '../components/Board'
import Icon from '../components/Icon'
import { positionOf, rookEndgame } from '../lib/api'
import { consult, wake } from '../lib/coach'
import { LAST, DRAWS, mirror, proved, slipped } from '../lib/endings'
import { applyUci, sideToMove } from '../lib/game'
import { soundFor } from '../lib/sound'

const NONE = []
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const arrow = (u, kind = 'best') => ({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), kind })

/** An ending, played out against the best defence or attack. Rook and pawn against rook is judged by exact tables,
 * everything else by Stockfish. item: {fen, goal: 'win' | 'draw', name, idea?, marks?, moves?, sans?, words?}.
 * onDone(clean): it is finished; clean means without a slip or a hint. */
export default function PlayOut({ item, title, onBack, onDone, onNext, nextLabel = 'Next' }) {
  const [phase, setPhase] = useState(item.moves ? 'idea' : 'play'), [round, setRound] = useState(0)
  useEffect(() => { wake() }, [])
  const head = <div className="panel-title"><button className="icon-btn" aria-label="Back to endgames" onClick={onBack}><Icon name="prev" /></button><h1>{title}</h1></div>
  if (phase === 'idea') return <Demo item={item} head={head} onPlay={() => setPhase('play')} />
  const flipped = round % 2 === 1
  return <Play key={round} item={item} fen={flipped ? mirror(item.fen) : item.fen} flipped={flipped} head={head} onDone={onDone} onIdea={item.moves ? () => setPhase('idea') : null}
    next={item.moves ? { label: 'Again, other wing', go: () => setRound(round + 1) } : { label: nextLabel, go: onNext }} onBack={onBack} />
}

/** The idea, and then the key moves one at a time. */
function Demo({ item, head, onPlay }) {
  const [at, setAt] = useState(0), [fens, setFens] = useState(null), side = sideToMove(item.fen)
  useEffect(() => { let on = true; positionOf({ fen: item.fen, moves: item.moves }).then((p) => on && setFens(p.fens)).catch(() => {}); return () => { on = false } }, [item])
  const go = (n) => { const to = Math.max(0, Math.min(item.moves.length, n)); if (to !== at) soundFor(item.sans[to - 1] || 'e4', false); setAt(to) }
  useEffect(() => { const k = (e) => { if (e.key === 'ArrowRight') go(at + 1); else if (e.key === 'ArrowLeft') go(at - 1); else return; e.preventDefault() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) })
  const mine = sideToMove(fens?.[at] || item.fen) === side, last = at === item.moves.length
  const words = at ? item.words[at - 1] || (at > 1 && item.words[at - 2]) : item.idea        // his moves carry no words, so yours stay up
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={fens?.[at] || item.fen} orientation={side} lastMove={item.moves[at - 1]} marks={at ? undefined : Object.fromEntries((item.marks || []).map((s) => [s, true]))} arrows={at && !last && mine ? [arrow(item.moves[at])] : NONE} /></div>
      <aside className="side setup">{head}
        <div className={`banner ${item.goal}`}><span className={`swatch ${side}`} /><h2>{item.goal === 'win' ? 'Win this' : 'Hold the draw'}</h2><span className="turns">{at ? `${at} of ${item.moves.length}` : 'The idea'}</span></div>
        <div className="solve vision"><p className="lesson-words" key={words}>{words}</p>{at > 0 && <p className="calc-line"><span className="new">{item.sans[at - 1]}</span></p>}</div>
        <div className="solve-foot stack"><div className="two-big"><button onClick={() => go(at - 1)} disabled={!at} aria-label="Back one move"><Icon name="prev" /></button><button onClick={() => (last ? onPlay() : go(at + 1))} autoFocus>{last ? 'Your turn' : at ? 'Next' : 'Show me'}</button></div>
          {!last && <button className="text" onClick={onPlay}>Skip, let me play</button>}</div>
      </aside>
    </section>
  )
}

function Play({ item, fen: root, flipped, head, onDone, next, onIdea, onBack }) {
  const side = sideToMove(root), { goal } = item
  const [moves, setMoves] = useState([])            // from the root, both sides
  const [pos, setPos] = useState(null)              // {fen, legal, sans} when it is your turn
  const [fen, setFen] = useState(root)
  const [slip, setSlip] = useState(null)            // {text, best}
  const [end, setEnd] = useState(null)              // {ok, text}
  const [hint, setHint] = useState(null)
  const [last, setLast] = useState(true)            // show the last move on the board
  const [error, setError] = useState('')
  const clean = useRef(true), turn = useRef(0), known = useRef(null), ctl = useRef(null)
  const held = Math.floor(moves.length / 2)

  // what is true here: the exact answer if there is one, otherwise Stockfish. Worked out while you think
  const study = (list, at, signal) => {
    const exact = rookEndgame(at, signal)
    return { exact, score: exact.then((x) => (x.known ? null : consult({ fen: root, moves: list, ms: 700 }, signal).then((t) => t.lines[0]))) }
  }
  const yours = useCallback(async (list, me) => {
    const p = await positionOf({ fen: root, moves: list })
    if (turn.current !== me) return null
    setFen(p.fen); setMoves(list)
    if (p.result) return p
    ctl.current?.abort(); ctl.current = new AbortController()
    known.current = study(list, p.fen, ctl.current.signal); known.current.score.catch(() => {}); known.current.exact.catch(() => {})
    setPos({ fen: p.fen, legal: p.legal, sans: p.san })
    return p
  }, [root])      // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const me = ++turn.current; yours([], me).catch((e) => setError(e.message)); return () => { turn.current++; ctl.current?.abort() } }, [yours])

  const finish = (ok, text) => { setEnd({ ok, text }); setPos(null); soundFor(ok ? '#' : 'x', true); if (ok) onDone(clean.current) }
  const ruled = (p, mineMoved) => {                 // the rules ended it
    if (p.result === 'checkmate') finish(mineMoved, mineMoved ? 'Checkmate.' : 'He mated you.')
    else finish(goal === 'draw', `${DRAWS[p.result] || 'A draw'}. ${goal === 'draw' ? 'Saved.' : 'The win is gone.'}`)
  }
  // your move stays on the board for a moment, then the position comes back with what was right
  const wrong = async (me, was, san, keep, engine = false) => {
    clean.current = false
    const best = keep.slice(0, 3), sans = await Promise.all(best.map((u) => positionOf({ fen: was.fen, moves: [u] }).then((r) => r.san[0])))
    if (turn.current !== me) return
    setSlip({ list: moves, head: goal === 'win' ? 'The win slips' : 'That loses', san, best, text: !engine && keep.length === 1 ? `Only ${sans[0]} ${goal === 'win' ? 'wins' : 'holds'}.` : `${sans.join(', ')} ${goal === 'win' ? 'wins' : 'holds'}${keep.length > 3 ? ', among others' : ''}.` })
    await sleep(900)
    if (turn.current === me) { setFen(was.fen); setLast(false) }
  }
  const play = async (uci) => {
    const me = ++turn.current, list = [...moves, uci], was = pos, here = known.current, signal = ctl.current.signal
    setHint(null); setPos(null); setFen(applyUci(fen, uci)); setMoves(list); setError('')
    try {
      const p = await positionOf({ fen: root, moves: list })
      if (turn.current !== me) return
      soundFor(p.san.at(-1), p.result === 'checkmate'); setFen(p.fen)
      if (p.result) { if (p.result !== 'checkmate' && goal === 'win') clean.current = false; ruled(p, true); return }
      const good = await here.exact
      let after = null
      if (good.known) {
        if (!good.keep.includes(uci)) { await wrong(me, was, p.san.at(-1), good.keep); return }
        const now = await rookEndgame(p.fen, signal)
        if (turn.current !== me) return
        if (!now.known) { finish(true, goal === 'win' ? 'The pawn is through. This one wins itself.' : 'Nothing is left to win with. A draw.'); return }
      } else {
        const before = (await here.score)?.score ?? 0
        after = -(await consult({ fen: root, moves: list, ms: 600 }, signal)).lines[0].score
        if (turn.current !== me) return
        if (slipped(goal, before, after)) { await wrong(me, was, p.san.at(-1), [(await here.score).uci], true); return }
        if (proved(goal, after, 0)) { finish(true, 'That is enough. From here it wins itself.'); return }
      }
      // his move: with the tables, the one that is hardest to answer when he attacks, the most stubborn when he defends
      const began = Date.now(), his = await rookEndgame(p.fen, signal, goal === 'draw')
      const reply = his.known && goal === 'draw' ? his.test : (await consult({ fen: root, moves: list, only: his.known ? his.keep : undefined, ms: 500 }, signal)).lines[0].uci
      await sleep(Math.max(0, 450 - (Date.now() - began)))
      if (turn.current !== me) return
      const q = await yours([...list, reply], me)
      if (!q) return
      soundFor(q.san.at(-1), q.result === 'checkmate')
      if (q.result) { ruled(q, false); return }
      const left = his.known && !(await rookEndgame(q.fen, signal)).known
      if (left && goal === 'draw') { finish(true, 'The pawn is gone. A draw.'); return }
      if (goal === 'draw' && proved(goal, 0, Math.floor((list.length + 1) / 2))) finish(true, `You held for ${LAST} moves and he got nowhere. A draw.`)
    } catch (e) { if (turn.current === me && e.name !== 'AbortError') setError(e.message) }
  }
  const back = async () => { const me = ++turn.current, { list } = slip; setSlip(null); setLast(true); await yours(list, me) }
  const help = async () => { clean.current = false; const x = await known.current.exact, t = x.known ? (await consult({ fen: root, moves, only: x.keep, ms: 400 })).lines[0] : await known.current.score; if (t && pos) setHint(t.uci) }
  const over = Boolean(end)
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={fen} orientation={side} legal={pos ? pos.legal : NONE} turn={sideToMove(fen)} lastMove={last ? moves.at(-1) : undefined} canMove={(c) => Boolean(pos) && !over && !slip && c === side[0]} onMove={play} inCheck={false}
        arrows={slip && !last ? slip.best.map((u) => arrow(u)) : hint ? [arrow(hint)] : NONE} /></div>
      <aside className="side setup">{head}
        <div className={`banner ${end ? (end.ok ? 'solved' : 'wrong') : slip ? 'wrong' : ''}`}><span className={`swatch ${side}`} /><h2>{end ? (end.ok ? (goal === 'win' ? 'Won' : 'Held') : 'Gone') : slip ? slip.head : goal === 'win' ? 'Win this' : 'Hold the draw'}</h2>{!end && !slip && <span className="turns">{goal === 'draw' ? `${held} of ${LAST}` : held ? `Move ${held + 1}` : ''}</span>}</div>
        <div className="solve vision">
          {error && <p className="error">{error}</p>}
          {end ? <><p>{end.text}</p>{end.ok && !clean.current && <p className="muted">Try it once more without help.</p>}</> : slip ? <p><b>{slip.san}</b> {goal === 'win' ? 'lets the win go' : 'loses'}. {slip.text}</p>
            : <><p>{flipped ? 'The same idea, on the other wing.' : item.idea || (goal === 'win' ? 'You are winning. He will defend as well as he can.' : item.save ? 'You are lost, unless you find the trick.' : 'You are worse, but it can be held.')}</p>{item.from && <p className="muted">{item.from}</p>}</>}
        </div>
        <div className="solve-foot">{over ? <div className="tools confirm">{end.ok ? <><button className="go" onClick={next.go} autoFocus>{next.label}</button><button onClick={onBack}>Done</button></> : <><button className="go" onClick={() => { setEnd(null); const me = ++turn.current; yours([], me) }} autoFocus>Try again</button>{!item.moves && <button onClick={next.go}>{next.label}</button>}</>}</div>
          : slip ? <button className="go big" onClick={back} autoFocus>Go on from here</button>
            : <div className="tools">{onIdea && <button onClick={onIdea}><Icon name="book" size={20} /><span>Idea</span></button>}<button onClick={() => { clean.current = true; const me = ++turn.current; yours([], me) }} disabled={!moves.length}><Icon name="undo" size={20} /><span>Restart</span></button><button onClick={help} disabled={!pos || Boolean(hint)}><Icon name="hint" size={20} /><span>Hint</span></button>{!item.moves && <button onClick={next.go}><Icon name="next" size={20} /><span>Skip</span></button>}</div>}</div>
      </aside>
    </section>
  )
}
