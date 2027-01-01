import { useCallback, useEffect, useRef, useState } from 'react'
import Board from '../components/Board'
import { Frame } from '../components/Drill'
import Grid from '../components/Grid'
import Icon from '../components/Icon'
import { ask, climb, named, nextDepth, numbered, SEE } from '../lib/ahead'
import { nextPuzzle, positionOf, talGames } from '../lib/api'
import { lineFrom, wake } from '../lib/coach'
import { sideToMove } from '../lib/game'
import { sound, soundFor } from '../lib/sound'
import { read, useStored } from '../lib/store'
import { RATE, rate } from '../lib/tal'
import { pieceSrc } from '../lib/theme'
import { pieces } from '../lib/vision'

const MODES = [['calc', 'Calculate'], ['works', 'Does it work?'], ['follow', 'Follow']]
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const Side = { white: 'White', black: 'Black' }, other = (s) => (s === 'white' ? 'black' : 'white')

/** Calculating without moving the pieces. Your depth is the number of moves you have shown you can see. */
export default function Ahead({ onBack, title }) {
  const [mode, setMode] = useStored('ahead.mode', 'calc'), [see, setSee] = useStored('ahead', SEE), [score, setScore] = useStored('rate.ahead', { ...RATE, r: 900 })
  useEffect(() => wake(), [])
  const head = { title, onBack }
  const tabs = <div className="tabs three" role="group" aria-label="What to train">{MODES.map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>
  const common = { head, tabs, see: { ...SEE, ...see }, setSee, score, setScore }
  return mode === 'follow' ? <Follow key="f" {...common} /> : <Position key={mode} works={mode === 'works'} {...common} />
}

const Depth = ({ see }) => <p className="depth"><b>{see.see}</b><span>{see.see === 1 ? 'move ahead, so far' : 'moves ahead'}<i aria-label={see.up ? 'One more clean line takes you up' : 'Two clean lines in a row take you up'}>{[0, 1].map((i) => <em key={i} className={i < see.up ? 'on' : ''} />)}</i></span></p>

// ------------------------------------------------------------------ find every move
/** Fetches positions and keeps the score. works: first decide whether a sacrifice is sound. */
function Position({ works, head, tabs, see, setSee, score, setScore }) {
  const [job, setJob] = useState(null), [error, setError] = useState('')
  const now = useRef({}), alive = useRef(0)
  now.current = { see, score }
  const load = useCallback(async () => {
    const me = ++alive.current
    setJob(null); setError('')
    try {
      const { score: s, see: d } = now.current, j = (!works && Math.random() < 0.3 && await own(nextDepth(d), d.seen)) || await fetched(works, s, nextDepth(d))
      const r = await positionOf({ fen: j.fen, moves: j.moves })
      if (alive.current === me) setJob({ ...j, key: me, fens: r.fens, sans: r.san, mate: r.result === 'checkmate' })
    } catch (e) { if (alive.current === me) setError(e.message) }
  }, [works])
  useEffect(() => { load(); return () => { alive.current++ } }, [load])
  const done = (ok, clean) => {
    if (job.rating) setScore(rate(now.current.score, job, ok))
    if (!works) setSee({ ...climb(now.current.see, job.deep, ok && clean), seen: [job.id, ...now.current.see.seen].slice(0, 200) })
  }
  if (!job) return <Frame {...head} board={<Grid coords />} foot={null}>{tabs}{error ? <p className="error">{error} <button className="text" onClick={load}>Try again</button></p> : <p className="muted">Setting up the board…</p>}</Frame>
  return <Line key={job.key} job={job} head={head} tabs={tabs} foot={works ? null : <Depth see={see} />} onDone={done} onNext={load} />
}
async function fetched(works, s, deep) {
  const trap = works && Math.random() < 0.5, z = await nextPuzzle(works ? 'tal' : Math.random() < 0.4 ? 'tal' : 'puzzles', s.r, s.seen, works ? { kind: trap ? 'trap' : 'line' } : { deep })
  // a trap is a sacrifice that loses: only the answer that refutes it has to be found
  return z.kind === 'trap' ? { id: z.id, rating: z.rating, fen: z.fen, moves: [z.trap, ...z.moves], base: 0, from: 1, to: 2, given: true, sound: false }
    : { id: z.id, rating: z.rating, fen: z.fen, moves: z.moves, base: 1, from: works ? 2 : 1, to: z.moves.length, given: works, sound: true, deep: z.moves.length / 2 }
}
/** One of your own mistakes, if there is a real line behind it. */
async function own(deep, seen) {
  const all = read('mistakes', []).filter((m) => !seen.includes(`m${m.id}`)), m = all[Math.floor(Math.random() * all.length)]
  const moves = m && await lineFrom(m.fen, deep).catch(() => null)
  return moves && { id: `m${m.id}`, fen: m.fen, moves, base: 0, from: 0, to: moves.length, mine: true, sound: true, deep: (moves.length + 1) / 2 }
}

function Line({ job, head, tabs, foot, onDone, onNext }) {
  const { fens, sans, moves, base, to } = job, side = sideToMove(fens[base])
  const [at, setAt] = useState(job.from)            // the half-move to find next
  const [from, setFrom] = useState(null)
  const [judged, setJudged] = useState(!job.given)  // does it work? must be answered first
  const [note, setNote] = useState('')
  const [end, setEnd] = useState(null)              // {ok, said, broke}
  const [view, setView] = useState(base)            // afterwards: what the real board shows
  const [peek, setPeek] = useState(false)
  const helped = useRef(false), alive = useRef(true), busy = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (!peek) return undefined; const off = () => setPeek(false); addEventListener('pointerup', off); addEventListener('blur', off); return () => { removeEventListener('pointerup', off); removeEventListener('blur', off) } }, [peek])
  const mine = sideToMove(fens[at] || fens[to]) === side, who = Side[mine ? side : other(side)]

  // the board comes alive from the last point you had right, and plays on to the end
  const finish = async (ok, said, broke = base) => {
    setFrom(null); setPeek(false); setEnd({ ok, said }); setView(broke); sound(ok ? 'end' : 'capture', 0.6); onDone(ok, !helped.current)
    for (let i = broke + 1; i < fens.length; i++) { await sleep(i === broke + 1 ? 700 : 850); if (!alive.current || stopped.current) return; setView(i); soundFor(sans[i - 1], false) }
  }
  const stopped = useRef(false)
  const look = (i) => { stopped.current = true; setView(Math.max(base, Math.min(fens.length - 1, i))) }
  const decide = (yes) => {
    if (yes !== job.sound) { finish(false, job.sound ? <>It works. Watch why.</> : <>It fails: after <b>{sans[base]}</b> comes <b>{sans[base + 1]}</b>.</>); return }
    sound('move'); setJudged(true); setNote(job.sound ? 'Yes, it works. Now prove it.' : 'Right, it fails. Show why.')
  }
  const go = (n, text) => { setNote(text); if (n >= to) finish(true, job.given && !job.sound ? <><b>{sans[to - 1]}</b> refutes it.</> : helped.current ? <>You got there, with some help.</> : <>You saw all of it{job.deep ? <>: <b>{job.deep} moves</b></> : ''}.</>); else setAt(n) }
  const settle = async (uci) => {
    if (busy.current) return
    busy.current = true
    try {
      if (uci === moves[at].slice(0, 4)) { sound('move'); go(at + 1, ''); return }
      const men = pieces(fens[at]), p = men[uci.slice(0, 2)]
      if (!p || (p === p.toUpperCase() ? 'white' : 'black') !== sideToMove(fens[at])) { helped.current = true; sound('capture', 0.4); setNote(`By now there is no ${who.toLowerCase()} piece on ${uci.slice(0, 2)}. Go through the moves again.`); return }
      const r = await positionOf({ fen: fens[at], moves: [uci] }).catch(() => positionOf({ fen: fens[at], moves: [`${uci}q`] })).catch(() => null)
      if (!alive.current) return
      if (!r) { helped.current = true; sound('capture', 0.4); setNote(`That ${named(p).split(' ')[1]} cannot go to ${uci.slice(2, 4)} there. Go through the moves again.`); return }
      if (mine && r.result === 'checkmate') { finish(true, <><b>{r.san[0]}</b> is mate too.</>); return }
      if (!mine && !(job.given && !job.sound)) { sound('move'); go(at + 1, `Not ${r.san[0]}: he plays ${sans[at]}.`); return }       // his answers are practice, they cost nothing
      finish(false, <><b>{r.san[0]}</b> was not it. The move was <b>{sans[at]}</b>.</>, at)
    } finally { busy.current = false; if (alive.current) setFrom(null) }
  }
  const pick = (s) => { if (!from) { setFrom(s); sound('move', 0.4) } else if (from === s) setFrom(null); else settle(from + s) }

  const line = numbered(fens[base], sans.slice(base, end ? fens.length - 1 : at)), marks = {}
  if (!end && base && !peek) { marks[moves[0].slice(0, 2)] = 'was'; marks[moves[0].slice(2, 4)] = 'was' }
  if (!end && job.given && !judged) { marks[moves[base].slice(0, 2)] = 'lit'; marks[moves[base].slice(2, 4)] = 'goal' }
  if (from) marks[from] = 'lit'
  const board = end ? <Board fen={fens[view]} orientation={side} lastMove={view > 0 ? moves[view - 1] : undefined} /> : <Grid coords orientation={side} pieces={pieces(fens[peek ? at : base])} marks={marks} onPick={judged && !peek ? pick : undefined} />
  return (
    <Frame {...head} board={board} foot={end ? <button className="go big" onClick={onNext} autoFocus>Next</button>
      : !judged ? <div className="two-big"><button onClick={() => decide(true)}>It works</button><button onClick={() => decide(false)}>It fails</button></div>
        : <div className="tools"><button onPointerDown={() => { helped.current = true; setPeek(true) }} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === ' ') { helped.current = true; setPeek(true) } }} onKeyUp={() => setPeek(false)}><Icon name="eye" size={20} /><span>Hold to peek</span></button>
          <button onClick={() => finish(false, <>The move was <b>{sans[at]}</b>.</>, at)}><Icon name="hint" size={20} /><span>Show me</span></button></div>}>
      {tabs}
      <div className="calc">
        {end ? <h2 className={end.ok ? 'yes' : 'no'}>{end.ok ? 'Right' : 'Missed'}</h2> : !judged ? <h2>Can {Side[side]} play <b>{sans[base]}</b>?</h2> : <h2>{mine ? <>Your move{at > base ? ` ${Math.floor((at - base) / 2) + 1}` : ''}</> : <>What does {who} answer?</>}</h2>}
        {end ? <p>{end.said}</p> : !judged ? <p className="muted">It gives something up. Look for the best answer before you decide.</p> : <p className={note ? '' : 'muted'} aria-live="polite">{note || (mine ? (at === base ? `${job.mine ? 'From one of your games. ' : ''}Find the win for ${Side[side]}. The pieces will not move.` : 'The board has not changed. Picture where everything is now.') : 'Find his best defence.')}</p>}
        {line.length > 0 && judged && <p className="calc-line">{line.map((t, i) => (end ? <button key={i} className={view === base + i + 1 ? 'cur' : ''} onClick={() => look(base + i + 1)}>{t}</button> : <span key={i} className={i === line.length - 1 ? 'new' : ''}>{t}</span>))}</p>}
        {end && !judged && <p className="calc-line">{line.map((t, i) => <button key={i} className={view === base + i + 1 ? 'cur' : ''} onClick={() => look(base + i + 1)}>{t}</button>)}</p>}
        {from && <p className="muted">From {from} to…</p>}
      </div>
      {foot}
    </Frame>
  )
}

// ------------------------------------------------------------------ one move deeper each time
const LONG = 12, START = 2         // half-moves
const target = (uci) => uci.slice(2, 4)
function Follow({ head, tabs }) {
  const [best, setBest] = useStored('ahead.follow', 0)
  const [job, setJob] = useState(null)              // {fens, sans, foe, q}: q is the question now
  const [deep, setDeep] = useState(START)
  const [end, setEnd] = useState(null)              // {ok, given}
  const [view, setView] = useState(0)
  const [right, setRight] = useState(false)
  const [error, setError] = useState('')
  const me = useRef(0), busy = useRef(false)
  const load = useCallback(async () => {
    const id = ++me.current
    setJob(null); setEnd(null); setDeep(START); setView(0); setError(''); busy.current = false
    try {
      const all = (await talGames()).filter((g) => g.moves.length > 40), g = all[Math.floor(Math.random() * all.length)], s = 14 + Math.floor(Math.random() * (g.moves.length - 14 - LONG))
      const p = await positionOf({ moves: g.moves.slice(0, s + LONG) })
      if (me.current === id) setJob({ fens: p.fens.slice(s), sans: p.san.slice(s), moves: g.moves.slice(s, s + LONG), foe: `Tal against ${g.foe}, ${g.year}`, side: g.side || 'white', q: ask(p.fens[s], p.fens[s + START], target(g.moves[s + START - 1])) })
    } catch (e) { if (me.current === id) setError(e.message) }
  }, [])
  useEffect(() => { load(); return () => { me.current++ } }, [load])
  const answer = async (ok, given) => {
    if (busy.current) return
    busy.current = true
    const id = me.current; sound(ok ? 'move' : 'capture')
    if (ok && deep < LONG) {
      if (deep > best) setBest(deep)
      setRight(true); await sleep(520)
      if (me.current !== id) return
      setRight(false); setJob({ ...job, q: ask(job.fens[0], job.fens[deep + 1], target(job.moves[deep])) }); setDeep(deep + 1); busy.current = false; return
    }
    if (ok) setBest(LONG)
    const back = ok || deep === START ? 0 : deep - 1                  // the real board, from the last position you had right
    setEnd({ ok, given }); setView(back)
    for (let i = back + 1; i <= deep; i++) { await sleep(800); if (me.current !== id) return; setView(i); soundFor(job.sans[i - 1], false) }
  }
  const q = job?.q, line = job ? numbered(job.fens[0], job.sans.slice(0, deep)) : []
  const marks = q && !end && !right && q.kind === 'what' ? { [q.square]: 'lit' } : right ? { [q.square]: 'right' } : {}
  return (
    <Frame {...head} board={end ? <Board fen={job.fens[view]} orientation={job.side} /> : <Grid coords orientation={job?.side || 'white'} pieces={job ? pieces(job.fens[0]) : {}} marks={marks} onPick={q?.kind === 'where' && !right ? (s) => answer(s === q.square, s) : undefined} />}
      foot={end ? <button className="go big" onClick={load} autoFocus>Next</button> : null}>
      {tabs}
      {error ? <p className="error">{error} <button className="text" onClick={load}>Try again</button></p> : !job ? <p className="muted">Setting up the board…</p> : (
        <div className="calc">
          <h2 className={end ? (end.ok ? 'yes' : 'no') : ''}>{end ? (end.ok ? `All ${LONG} half-moves` : 'Here it slipped') : q.ask}</h2>
          <p className="calc-line">{line.map((t, i) => <span key={i} className={i === line.length - 1 ? 'new' : ''}>{t}</span>)}</p>
          {!end && q.kind === 'what' && <div className="choices">{[...'KQRBNPkqrbnp'].map((p) => <button key={p} disabled={right} aria-label={named(p)} onClick={() => answer(p === q.piece, p)}><img src={pieceSrc((p === p.toUpperCase() ? 'w' : 'b') + p.toUpperCase())} alt="" /></button>)}<button className="none" disabled={right} onClick={() => answer(!q.piece, null)}>Nothing</button></div>}
          {!end && <p className="muted">{deep === START ? 'The pieces stay where they are. Play the moves in your head, then answer.' : q.kind === 'where' ? 'Tap the square.' : 'The board still shows the start.'}</p>}
          {end && !end.ok && <p>{q.kind === 'where' ? <>{q.loose ? <>The {named(q.piece).split(' ')[1]} on <b>{q.square}</b> has no protection.</> : <>{named(q.piece)} is on <b>{q.square}</b>.</>}</> : <>On {q.square}: <b>{named(q.piece).toLowerCase()}</b>.</>}{deep > START && ` You had it right for ${deep - 1} half-moves.`}</p>}
          {end && <p className="muted">{job.foe}</p>}
        </div>)}
      <p className="depth"><b>{best}</b><span>half-moves followed, your best</span></p>
    </Frame>
  )
}
