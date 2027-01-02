import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Board from '../components/Board'
import Icon from '../components/Icon'
import { nextPuzzle, positionOf } from '../lib/api'
import { judge, wake } from '../lib/coach'
import { applyUci, sideToMove } from '../lib/game'
import { soundFor } from '../lib/sound'
import { dueNow, markMissed, markSolved, useStored } from '../lib/store'
import { take } from '../lib/focus'
import { RATE, rate } from '../lib/tal'
import { where } from '../components/Weak'
import Endgames from './Endgames'

const NONE = []
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const FINE = ['best', 'excellent', 'good', 'brilliant']

export default function Puzzles() {
  const [mistakes] = useStored('mistakes', [])
  const [aimed] = useState(() => take('puzzles')), [mode, setMode] = useState(aimed?.mode || 'rated'), [phase, setPhase] = useState(aimed?.phase || null)
  const mine = useMemo(() => dueNow(mistakes).filter((m) => (!phase || where(m.fen) === phase)), [mode, phase]) // eslint-disable-line react-hooks/exhaustive-deps
  const tabs = <div className="tabs four" role="group" aria-label="Which puzzles"><button aria-pressed={mode === 'rated'} onClick={() => setMode('rated')}>Puzzles</button><button aria-pressed={mode === 'mine'} onClick={() => setMode('mine')}>Mistakes{mine.length ? ` (${mine.length})` : ''}</button><button aria-pressed={mode === 'end'} onClick={() => setMode('end')}>Endgames</button><button aria-pressed={mode === 'sacrifice'} onClick={() => setMode('sacrifice')}>Sacrifices</button></div>
  if (mode === 'end') return <Endgames tabs={tabs} />
  const top = <>{tabs}{phase && <p className="only">Only {phase} positions <button className="text" onClick={() => setPhase(null)}>Show all</button></p>}</>
  if (mode === 'sacrifice') return <Rated key="sac" set="tal" tabs={top} title="Give something up, and win." />
  return mode === 'rated' ? <Rated key={`r${phase}`} set="puzzles" phase={phase} tabs={top} /> : <Mine key={phase} tabs={top} list={mine} />
}

/** Endless puzzles near your rating. set: 'puzzles' or 'tal'. */
export function Rated({ set, tabs, title, phase }) {
  const [score, setScore] = useStored(`rate.${set}`, RATE)
  const [p, setP] = useState(null)
  const [gain, setGain] = useState(null)
  const [error, setError] = useState('')
  const now = useRef(score)
  now.current = score
  const next = useCallback(() => { setGain(null); setError(''); nextPuzzle(set, now.current.r, now.current.seen, phase ? { phase } : undefined).then(setP).catch((e) => setError(e.message)) }, [set, phase])
  useEffect(() => { wake(); next() }, [next])
  const done = (ok) => { const s = rate(now.current, p, ok); setGain(s.r - now.current.r); setScore(s) }
  const head = <div className="score"><div><b>{score.r}</b>{gain !== null && <em className={gain < 0 ? 'down' : ''}>{gain < 0 ? gain : `+${gain}`}</em>}<span>Rating</span></div><div><b>{score.streak}</b><span>Streak</span></div></div>
  if (!p) return <section className="page narrow">{error ? <p className="error">{error} <button className="text" onClick={next}>Try again</button></p> : <p className="muted">Setting up the board…</p>}</section>
  return <Solver key={p.id} p={p} tabs={tabs} title={title} head={head} tal={set === 'tal'} onResult={done} onNext={next} />
}

function Mine({ tabs, list }) {
  const [i, setI] = useState(0)
  const m = list[i]
  if (!m) return <section className="stage"><span className="evalbar-gap" /><div className="board-col"><Board fen={undefined} /></div><aside className="side setup">{tabs}<div className="blank"><h2>{list.length ? 'All done' : 'Nothing here yet'}</h2><p className="muted">{list.length ? 'The ones you solved come back in a day, then later and later, until they stay.' : 'Mistakes from your games land here. When you solve one, it comes back later to see if it stayed.'}</p></div></aside></section>
  return <Solver key={m.id} p={{ id: m.id, kind: 'mine', fen: m.fen, moves: [m.best], bad: m.bad }} tabs={tabs} onResult={(ok) => (ok ? markSolved(m.id) : markMissed(m.id))} onNext={() => setI(i + 1)} />
}

/**
 * One position. kind 'line': the opponent moves first, then you find every move of the line.
 * 'trap': the tempting sacrifice loses; any sound move wins. 'mine': find something better.
 */
export function Solver({ p, tabs, title, head, tal, onResult, onNext }) {
  const lead = p.kind === 'line' ? 1 : 0
  const [moves, setMoves] = useState([])
  const [pos, setPos] = useState(null)
  const [state, setState] = useState('wait')       // wait | you | wrong | solved | shown
  const [note, setNote] = useState('')
  const [mark, setMark] = useState(null)           // {square, label}
  const [help, setHelp] = useState(0)
  const told = useRef(false), alive = useRef(true)
  const side = lead ? (sideToMove(p.fen) === 'white' ? 'black' : 'white') : sideToMove(p.fen)
  const answer = p.kind === 'trap' ? p.best : p.moves[moves.length]

  const show = useCallback(async (list) => {
    setMoves(list)
    const r = await positionOf({ fen: p.fen, moves: list })
    if (!alive.current) return null
    setPos(r)
    if (list.length) soundFor(r.san.at(-1), r.result === 'checkmate')
    return r
  }, [p])
  const result = (ok) => { if (!told.current) { told.current = true; onResult(ok) } }
  useEffect(() => {
    alive.current = true
    const run = async () => {
      await show([])
      if (lead) { await sleep(650); if (!alive.current) return; await show([p.moves[0]]) }
      if (alive.current) setState('you')
    }
    run().catch((e) => setNote(e.message))
    return () => { alive.current = false }
  }, [p, lead, show])

  const solved = (text) => { setState('solved'); setNote(text); result(help === 0) }
  const wrong = (uci, text) => { setMark({ square: uci.slice(2, 4), label: 'blunder' }); setState('wrong'); setNote(text); result(false) }
  const play = async (uci) => {
    const was = moves, list = [...was, uci]
    setState('wait'); setHelp((h) => h)
    try {
      const r = await show(list)
      if (!r) return
      if (p.kind === 'line') {
        const last = list.length === p.moves.length
        if (uci !== p.moves[was.length] && !(last && r.result === 'checkmate')) { wrong(uci, tal ? 'There was something stronger.' : 'Not quite.'); return }
        setMark({ square: uci.slice(2, 4), label: tal && was.length === lead ? 'brilliant' : 'best' })
        if (last) { solved(tal ? 'It works.' : 'Solved.'); return }
        await sleep(450)
        if (!alive.current) return
        setMark(null)
        await show([...list, p.moves[list.length]])
        if (alive.current) setState('you')
        return
      }
      if (p.kind === 'trap' && uci === p.trap) {
        wrong(uci, 'It looks great, and it fails.')
        let line = list                                   // show how
        for (const m of p.moves) { await sleep(800); if (!alive.current) return; setMark(null); line = [...line, m]; await show(line) }
        return
      }
      const row = uci === p.best || uci === p.moves[0] ? null : await judge({ fen: p.fen, moves: list })
      if (!alive.current) return
      if (row && !FINE.includes(row.label)) { wrong(uci, p.kind === 'trap' ? 'That loses ground.' : 'Not quite.'); return }
      setMark({ square: uci.slice(2, 4), label: 'best' })
      solved(p.kind === 'trap' ? 'Right. The sacrifice does not work here.' : 'Solved.')
    } catch (e) { setNote(e.message); setState('wrong') }
  }
  const retry = async () => { setMark(null); setNote(''); setHelp(0); setState('wait'); const keep = p.kind === 'line' ? moves.slice(0, -1) : []; await show(keep); setState('you') }
  const reveal = async () => {
    result(false); setMark(null); setNote(''); setState('shown')
    const base = state === 'wrong' ? (p.kind === 'line' ? moves.slice(0, -1) : []) : moves
    if (state === 'wrong') await show(base)
    let line = base
    for (const m of p.kind === 'trap' ? [p.best] : p.moves.slice(base.length)) { await sleep(650); if (!alive.current) return; line = [...line, m]; await show(line) }
  }
  const you = state === 'you'
  const shown = pos && pos.san.length === moves.length ? pos.fen : moves.slice(pos?.san.length ?? 0).reduce(applyUci, pos?.fen || p.fen)
  const over = state === 'solved' || state === 'shown'
  const banner = state === 'solved' ? 'Correct' : state === 'wrong' ? 'Incorrect' : state === 'shown' ? 'Solution' : `${side === 'white' ? 'White' : 'Black'} to move`
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col">
        <Board fen={shown} orientation={side} legal={you && pos ? pos.legal : NONE} turn={shown.split(' ')[1] === 'b' ? 'black' : 'white'} lastMove={moves.at(-1)} inCheck={Boolean(pos?.in_check)}
          canMove={(c) => you && c === side[0]} onMove={play} marks={help && you ? { [answer.slice(0, 2)]: true } : undefined} arrows={help > 1 && you ? [{ startSquare: answer.slice(0, 2), endSquare: answer.slice(2, 4) }] : NONE}
          badges={mark ? [{ key: moves.length, ...mark }] : NONE} />
      </div>
      <aside className="side setup">
        {tabs}
        <div className={`banner ${state}`}><span className={`swatch ${side}`} /><h2>{banner}</h2></div>
        <div className="solve">
          {title && !note && !over && <p className="muted">{title}</p>}
          {p.bad && you && <p>You played <b>{p.bad}</b>. Find something better.</p>}
          {note && <p>{note}</p>}
          {head}
        </div>
        <div className="solve-foot">
          {over ? <button className="go big" onClick={onNext} autoFocus>Next</button>
            : state === 'wrong' ? <div className="tools confirm"><button className="go" onClick={retry}>Retry</button><button onClick={reveal}>Solution</button><button onClick={onNext}>Next</button></div>
              : <div className="tools"><button onClick={() => setHelp(Math.min(2, help + 1))} disabled={!you || help > 1}><Icon name="hint" size={20} /><span>Hint</span></button><button onClick={reveal} disabled={!you}><Icon name="eye" size={20} /><span>Solution</span></button></div>}
        </div>
      </aside>
    </section>
  )
}
