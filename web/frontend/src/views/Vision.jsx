import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Elo from '../components/Elo'
import Grid from '../components/Grid'
import Icon from '../components/Icon'
import { nextPuzzle, positionOf, talGames } from '../lib/api'
import { sideToMove, START_FEN } from '../lib/game'
import { glide } from '../lib/motion'
import { newGame } from '../lib/newgame'
import { MAX } from '../lib/opponents'
import { sound } from '../lib/sound'
import { useStored } from '../lib/store'
import { RATE, rate } from '../lib/tal'
import { FILES, hearing, hops, isLight, journey, mark, NAMES, nextSquare, pieces, question, route, weak, whyColour } from '../lib/vision'
import { hasVoice, hush, say, sayMove, setVoice, voiceOn } from '../lib/voice'
import { pieceSrc } from '../lib/theme'
import { Sides } from './Setup'

const FIRST = { seen: {}, best: {}, level: {} }
const SPRINT = 60
const DRILLS = [
  ['find', 'Find the square', 'It says e4, you tap e4.'],
  ['name', 'Name the square', 'One lights up. Which is it?'],
  ['colour', 'Light or dark?', 'No board to help you.'],
  ['path', 'Piece paths', 'Walk a knight across in your head.'],
  ['hear', 'Follow the game', 'Listen to the moves, then say what stands where.'],
  ['ahead', 'See ahead', 'The pieces stay put. Find the move at the end of the line.'],
  ['blind', 'Blindfold game', 'A whole game, with the pieces fading away.'],
]
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms) })

export default function Vision({ onStart }) {
  const [data, setData] = useStored('vision', FIRST)
  const [drill, setDrill] = useState(null)
  const open = (d) => glide(() => setDrill(d), d ? 1 : -1)
  useEffect(() => hush, [])
  const save = useCallback((f) => setData((d) => ({ ...FIRST, ...d, ...f({ ...FIRST, ...d }) })), [setData])
  const common = { data, save, onBack: () => open(null), title: DRILLS.find(([k]) => k === drill)?.[1] }
  if (drill === 'find' || drill === 'name' || drill === 'colour') return <Sprint key={drill} kind={drill} {...common} />
  if (drill === 'path') return <Path {...common} />
  if (drill === 'hear') return <Hear {...common} />
  if (drill === 'ahead') return <Ahead {...common} />
  if (drill === 'blind') return <Blind {...common} onStart={onStart} />
  return <Menu data={data} onOpen={open} />
}

function Menu({ data, onOpen }) {
  // the board is your map: squares turn green as you learn them, red where you slip
  const known = Object.fromEntries(Object.entries(data.seen).map(([s, [a, b]]) => [s, b >= 1 ? 0 : Math.min(1, a / 4)])), bad = weak(data.seen)
  const learned = Object.values(known).filter((v) => v === 1).length
  const score = (k) => (k === 'path' || k === 'hear' ? data.level[k] && `Level ${data.level[k] + 1}` : data.best[k])
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Grid coords tint={known} marks={Object.fromEntries(bad.map((s) => [s, 'weak']))} label="The squares you know" /><p className="map-key muted">{learned || bad.length ? <><b>{learned}</b> of 64 squares learned{bad.length > 0 && <>. Shaky: <b>{bad.slice(0, 6).join(', ')}</b></>}</> : 'Squares turn green here as you learn them.'}</p></div>
      <aside className="side setup">
        <div className="panel-title"><h1>Vision</h1></div>
        <ol className="drills">{DRILLS.map(([k, name, text], i) => (
          <li key={k}><button onClick={() => onOpen(k)}><span className="num">{i + 1}</span><b>{name}</b><span className="muted">{text}</span>{score(k) ? <output>{score(k)}</output> : <Icon name="next" size={18} />}</button></li>))}</ol>
      </aside>
    </section>
  )
}

const Head = ({ title, onBack, voice = false }) => {
  const [on, setOn] = useState(voiceOn())
  return <div className="panel-title"><button className="icon-btn" aria-label="Back to Vision" onClick={onBack}><Icon name="prev" /></button><h1>{title}</h1>{voice && hasVoice && <button className="icon-btn voice" aria-label={on ? 'Voice on' : 'Voice off'} aria-pressed={on} onClick={() => { setVoice(!on); setOn(!on) }}><Icon name={on ? 'sound' : 'mute'} size={20} /></button>}</div>
}
const Frame = ({ board, children, foot, ...head }) => (
  <section className="stage"><span className="evalbar-gap" /><div className="board-col">{board}</div>
    <aside className="side setup"><Head {...head} /><div className="solve vision">{children}</div><div className="solve-foot">{foot}</div></aside></section>
)

// ------------------------------------------------------------------ a minute of squares
function Sprint({ kind, data, save, onBack, title }) {
  const [side, setSide] = useState('white')
  const [run, setRun] = useState(null)                 // {ask, n, bad, ends}
  const [left, setLeft] = useState(SPRINT)
  const [flash, setFlash] = useState(null)             // {right, wrong}
  const [half, setHalf] = useState('')                 // the letter typed so far
  const [end, setEnd] = useState(null)
  const seen = useRef(data.seen), lock = useRef(false)
  const speak = (s) => kind !== 'name' && say(`${s[0].toUpperCase()} ${s[1]}`)
  const start = () => { const ask = nextSquare(seen.current); lock.current = false; setEnd(null); setFlash(null); setHalf(''); setLeft(SPRINT); setRun({ ask, n: 0, bad: [], ends: Date.now() + SPRINT * 1000 }); speak(ask) }
  const facing = side === 'random' ? 'white' : side
  useEffect(() => {
    if (!run) return undefined
    const id = setInterval(() => {
      const t = Math.max(0, (run.ends - Date.now()) / 1000)
      setLeft(t)
      if (t > 0) return
      clearInterval(id); sound('end'); hush()
      const best = data.best[kind] || 0
      setEnd({ n: run.n, bad: run.bad, record: run.n > best })
      save((d) => ({ best: { ...d.best, [kind]: Math.max(run.n, best) }, seen: seen.current }))
      setRun(null)
    }, 100)
    return () => clearInterval(id)
  }, [run, data.best, kind, save])
  const answer = async (ok, given) => {
    if (!run || lock.current) return
    lock.current = true
    if (kind !== 'colour') seen.current = mark(seen.current, run.ask, ok)
    sound(ok ? 'move' : 'capture')
    setFlash({ right: run.ask, wrong: ok ? null : given, ok })
    await sleep(ok ? 130 : kind === 'colour' ? 1900 : 900)
    const ask = nextSquare(seen.current, run.ask)
    setFlash(null); setHalf(''); lock.current = false
    setRun((r) => r && { ...r, ask, n: r.n + (ok ? 1 : 0), bad: ok ? r.bad : [...r.bad, r.ask] })
    speak(ask)
  }
  const press = (c) => {
    if (!run || lock.current) return
    if (FILES.includes(c)) setHalf(c)
    else if (half) { setHalf(half + c); answer(half + c === run.ask, half + c) }
  }
  useEffect(() => {
    const k = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const c = e.key.toLowerCase()
      if (!run) return
      if (kind === 'name' && /^[a-h1-8]$/.test(c)) { press(c); e.preventDefault() }
      if (kind === 'colour' && (c === 'arrowleft' || c === 'arrowright' || c === 'l' || c === 'd')) { const light = c === 'arrowleft' || c === 'l'; answer(light === isLight(run.ask)); e.preventDefault() }
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })
  const marks = {}
  if (run && kind === 'name') marks[run.ask] = 'lit'
  if (flash && kind !== 'colour') { marks[flash.right] = 'right'; if (flash.wrong && kind === 'find') marks[flash.wrong] = 'wrong' }
  const board = kind === 'colour'
    ? <div className="board-wrap"><div className={`colour-card ${flash ? (isLight(run?.ask || 'a1') ? 'is-light' : 'is-dark') : ''}`}><b key={run?.ask}>{run ? run.ask : '?'}</b>{flash && !flash.ok && <p>{whyColour(flash.right)}</p>}</div></div>
    : <Grid orientation={facing} marks={marks} onPick={run && kind === 'find' ? (s) => answer(s === run.ask, s) : undefined} />
  return (
    <Frame title={title} onBack={onBack} voice={kind !== 'name'} board={board} foot={run ? <div className="time-bar" role="timer" aria-label={`${Math.ceil(left)} seconds left`}><i style={{ transform: `scaleX(${left / SPRINT})` }} /></div> : <button className="go big" onClick={start} autoFocus>{end ? 'Again' : 'Start'}</button>}>
      {run ? (
        <>
          <div className="score"><div><b>{run.n}</b><span>Right</span></div><div><b>{Math.ceil(left)}</b><span>Seconds</span></div></div>
          {kind === 'find' && <p className={`ask ${flash && !flash.ok ? 'no' : ''}`} key={run.ask}>{run.ask}</p>}
          {kind === 'name' && <><p className={`ask ${flash ? (flash.ok ? 'yes' : 'no') : ''}`}>{flash && !flash.ok ? flash.right : half || '?'}</p><div className="keys">{[...FILES, ...'12345678'].map((c) => <button key={c} className={half[0] === c ? 'cur' : ''} onClick={() => press(c)}>{c}</button>)}</div></>}
          {kind === 'colour' && <div className="two"><button className="light" onClick={() => answer(isLight(run.ask))}>Light</button><button className="dark" onClick={() => answer(!isLight(run.ask))}>Dark</button></div>}
        </>
      ) : end ? (
        <><div className="score"><div><b>{end.n}</b>{end.record && end.n > 0 && <em>New best</em>}<span>Right in a minute</span></div></div>
          {end.bad.length > 0 ? <p>Look again at <b>{[...new Set(end.bad)].slice(0, 6).join(', ')}</b>.{kind !== 'colour' && ' They will come up more often.'}</p> : end.n > 0 && <p>Not one mistake.</p>}</>
      ) : (
        <><p>{kind === 'colour' ? <>One trick covers them all: count the letter as a number (a is 1, h is 8) and add the rank. <b>Even is dark, odd is light.</b> So f6 is 6 + 6 = 12: dark.</> : kind === 'find' ? 'One minute. Tap as many as you can. Start as White, then try it from Black’s side.' : 'One minute. Press a letter and a number, on the keys here or on your keyboard.'}</p>
          {kind !== 'colour' && <Sides value={side} onPick={(v) => setSide(v === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : v)} />}
          {data.best[kind] > 0 && <p className="muted">Your best is {data.best[kind]}.</p>}</>
      )}
    </Frame>
  )
}

// ------------------------------------------------------------------ piece paths
function Path({ data, save, onBack, title }) {
  const level = data.level.path || 0
  const [j, setJ] = useState(() => journey(level))
  const [way, setWay] = useState([])
  const [slip, setSlip] = useState(null)
  const [state, setState] = useState('you')         // you | done | shown
  const at = way.at(-1) || j.from, name = NAMES[j.kind]
  const next = () => { setJ(journey(data.level.path || 0)); setWay([]); setSlip(null); setState('you') }
  const move = (d) => save((x) => ({ level: { ...x.level, path: Math.max(0, (x.level.path || 0) + d) } }))
  const pick = (s) => {
    if (state !== 'you' || s === at) return
    if (!hops(j.kind, at).includes(s)) { sound('capture'); setSlip({ s, text: `A ${name} on ${at} cannot reach ${s}.` }); return }
    const w = [...way, s]
    sound('move'); setSlip(null); setWay(w)
    if (s === j.to) { setState('done'); if (w.length === j.moves) move(1) }
  }
  const best = route(j.kind, j.from, j.to).slice(1)
  const shown = state === 'shown' ? best : way, marks = { [j.to]: 'goal' }, notes = {}
  shown.forEach((s, i) => { marks[s] = s === j.to ? 'right' : 'step'; notes[s] = i + 1 })
  if (slip) marks[slip.s] = 'wrong'
  return (
    <Frame title={title} onBack={onBack} board={<Grid coords={level < 3} pieces={{ [j.from]: j.kind.toUpperCase() }} marks={marks} notes={notes} onPick={state === 'you' ? pick : undefined} />}
      foot={state === 'you' ? <div className="tools"><button onClick={() => setWay(way.slice(0, -1))} disabled={!way.length}><Icon name="undo" size={20} /><span>Undo</span></button><button onClick={() => { setState('shown'); setSlip(null); move(-1) }}><Icon name="eye" size={20} /><span>Solution</span></button></div> : <button className="go big" onClick={next} autoFocus>Next</button>}>
      <p className="task">Take the {name} from <b>{j.from}</b> to <b>{j.to}</b> in <b>{j.moves}</b> moves.</p>
      <p>{slip ? slip.text : state === 'shown' ? <>One way: <b>{best.join(', ')}</b>.</> : state === 'done' ? (way.length === j.moves ? 'The shortest way. Well seen.' : <>You arrived in {way.length}. In {j.moves}: <b>{best.join(', ')}</b>.</>) : way.length ? `Now on ${at}, though the board will not show it.` : 'See the whole route first, then tap each square it lands on. The piece does not move.'}</p>
      {state === 'you' && !way.length && j.kind === 'n' && <p className="muted">A knight always lands on the other colour.</p>}
      <p className="muted">Level {level + 1}</p>
    </Frame>
  )
}

// ------------------------------------------------------------------ follow the game
function Hear({ data, save, onBack, title }) {
  const level = data.level.hear || 0
  const [job, setJob] = useState(null)               // {sans, fens, q, plies}
  const [at, setAt] = useState(0)
  const [state, setState] = useState('ready')        // ready | listen | ask | right | wrong
  const [given, setGiven] = useState(null)
  const [error, setError] = useState('')
  const alive = useRef(true), turn = useRef(0)
  useEffect(() => { alive.current = true; return () => { alive.current = false; hush() } }, [])
  const listen = async (again) => {
    const me = ++turn.current, on = () => alive.current && turn.current === me
    setError(''); setGiven(null)
    try {
      let j = again ? job : null
      if (!j) {
        const { plies, empty } = hearing(level), all = (await talGames()).filter((g) => g.moves.length > plies + 2), g = all[Math.floor(Math.random() * all.length)]
        const p = await positionOf({ moves: g.moves.slice(0, plies) })
        j = { sans: p.san, fens: p.fens, empty, q: question(p.fens[Math.max(0, plies - 6)], p.fens[plies]), foe: `Tal against ${g.foe}, ${g.year}` }
      }
      if (!on()) return
      setJob(j); setState('listen'); setAt(0)
      await sleep(500)
      for (let i = 0; i < j.sans.length; i++) { if (!on()) return; setAt(i + 1); sayMove(j.sans[i]); await sleep(voiceOn() ? 1900 : 1500) }
      if (!on()) return
      setState('ask'); say(j.q.ask)
    } catch (e) { if (on()) setError(e.message) }
  }
  const answer = (ok, g) => { if (state !== 'ask') return; hush(); sound(ok ? 'move' : 'capture'); setGiven(g); setState(ok ? 'right' : 'wrong'); save((d) => ({ level: { ...d.level, hear: Math.max(0, (d.level.hear || 0) + (ok ? 1 : -1)) } })) }
  const over = state === 'right' || state === 'wrong', q = job?.q
  const show = over ? pieces(job.fens.at(-1)) : job?.empty ? {} : pieces(START_FEN)
  const marks = over ? { [q.square]: 'right', ...(state === 'wrong' && q.kind === 'where' ? { [given]: 'wrong' } : {}) } : state === 'ask' && q.kind === 'what' ? { [q.square]: 'lit' } : {}
  const label = (p) => (p ? `${p === p.toUpperCase() ? 'White' : 'Black'} ${NAMES[p.toLowerCase()]}` : 'Nothing')
  return (
    <Frame title={title} onBack={onBack} voice board={<Grid coords pieces={show} marks={marks} onPick={state === 'ask' && q.kind === 'where' ? (s) => answer(s === q.square, s) : undefined} />}
      foot={state === 'ready' || over ? <button className="go big" onClick={() => listen(false)} autoFocus>{over ? 'Next' : 'Start'}</button> : <div className="tools"><button onClick={() => listen(true)}><Icon name="undo" size={20} /><span>Hear it again</span></button></div>}>
      {error && <p className="error">{error}</p>}
      {state === 'ready' && <><p>You hear the first moves of one of Tal’s games. The board stays as it is, so move the pieces in your head.</p><p>Say each move quietly to yourself and picture the piece landing. Then comes one question.</p></>}
      {state === 'listen' && <><p className="ask small" key={at}>{at ? `${Math.ceil(at / 2)}${at % 2 ? '.' : '…'} ${job.sans[at - 1]}` : '…'}</p><div className="dots-row" aria-hidden="true">{job.sans.map((_, i) => <i key={i} className={i < at ? 'on' : ''} />)}</div></>}
      {(state === 'ask' || over) && <p className="task">{q.ask}</p>}
      {state === 'ask' && q.kind === 'what' && <div className="choices">{[...'KQRBNPkqrbnp'].map((p) => <button key={p} aria-label={label(p)} onClick={() => answer(p === q.piece, p)}><img src={pieceSrc((p === p.toUpperCase() ? 'w' : 'b') + p.toUpperCase())} alt="" /></button>)}<button className="none" onClick={() => answer(!q.piece, null)}>Nothing</button></div>}
      {state === 'ask' && q.kind === 'where' && <p className="muted">Tap the square.</p>}
      {over && <><p>{state === 'right' ? 'Right.' : q.kind === 'where' ? <>It is on <b>{q.square}</b>.</> : <><b>{label(q.piece)}</b>.</>} This is the real position after {job.sans.length} half-moves.</p><p className="muted">{job.foe}: {job.sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}.${s}`)).join(' ')}</p></>}
      <p className="muted">Level {level + 1}{hearing(level).empty ? ', on an empty board' : ''}</p>
    </Frame>
  )
}

// ------------------------------------------------------------------ see ahead
function Ahead({ save, onBack, title }) {
  const [score, setScore] = useStored('rate.ahead', { ...RATE, r: 900 })
  const [p, setP] = useState(null)               // {fen, side, sans, last, from, end}
  const [from, setFrom] = useState(null)
  const [state, setState] = useState('you')      // you | right | wrong
  const [error, setError] = useState('')
  const now = useRef(score), alive = useRef(true)
  now.current = score
  const load = useCallback(async () => {
    setP(null); setFrom(null); setState('you'); setError('')
    try {
      let z = null
      for (let i = 0; i < 12 && !z; i++) { const c = await nextPuzzle(Math.random() < 0.4 ? 'tal' : 'puzzles', now.current.r, now.current.seen); if (c.kind === 'line' && c.moves.length >= 4) z = c }
      if (!z) throw new Error('No position fits right now.')
      const line = z.moves.slice(0, now.current.r < 1200 ? 4 : Math.min(6, z.moves.length))        // what you must imagine: 2 moves, later 4
      const r = await positionOf({ fen: z.fen, moves: line })
      if (!alive.current) return
      setP({ z, fen: r.fens[1], side: sideToMove(r.fens[1]), sans: r.san.slice(1, -1), lastSan: r.san.at(-1), last: line.at(-1), end: r.fens.at(-1), mid: r.fens.at(-2), lead: z.moves[0], no: Number(r.fens[1].split(' ')[5]) })
    } catch (e) { if (alive.current) setError(e.message) }
  }, [])
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false } }, [load])
  const done = (ok) => { sound(ok ? 'capture' : 'move'); setState(ok ? 'right' : 'wrong'); const s = rate(now.current, p.z, ok); setScore(s); save((d) => ({ best: { ...d.best, ahead: Math.max(d.best.ahead || 0, s.r) } })) }
  // any mate will do at the end, not only the one in the book
  const settle = async (uci) => {
    if (uci === p.last.slice(0, 4)) { done(true); return }
    let ok = false
    if (p.lastSan.endsWith('#')) { try { ok = (await positionOf({ fen: p.mid, moves: [uci] })).result === 'checkmate' } catch { /* not a legal move */ } }
    if (alive.current) done(ok)
  }
  const pick = (s) => { if (state !== 'you') return; if (!from) { setFrom(s); sound('move', 0.4) } else if (from === s) setFrom(null); else settle(from + s) }
  const over = state !== 'you'
  const text = useMemo(() => { if (!p) return ''; let n = p.no, white = p.side === 'white'; return p.sans.map((s, i) => { const t = white ? `${n}.${s}` : i ? s : `${n}…${s}`; if (!white) n++; white = !white; return t }).join(' ') }, [p])
  const marks = {}
  if (p && !over) { marks[p.lead.slice(0, 2)] = 'was'; marks[p.lead.slice(2, 4)] = 'was' }
  if (from) marks[from] = 'lit'
  if (over) { marks[p.last.slice(0, 2)] = 'right'; marks[p.last.slice(2, 4)] = 'right' }
  return (
    <Frame title={title} onBack={onBack} board={<Grid coords orientation={p?.side || 'white'} pieces={p ? pieces(over ? p.end : p.fen) : {}} marks={marks} onPick={p && !over ? pick : undefined} />}
      foot={over ? <button className="go big" onClick={load} autoFocus>Next</button> : <div className="tools"><button onClick={() => done(false)} disabled={!p}><Icon name="eye" size={20} /><span>Show me</span></button></div>}>
      {error ? <p className="error">{error} <button className="text" onClick={load}>Try again</button></p> : !p ? <p className="muted">Setting up the board…</p> : (
        <>
          <p>Imagine these moves. The pieces stay where they are.</p>
          <p className="line-ahead">{text}</p>
          {!over ? <p><b>What does {p.side === 'white' ? 'White' : 'Black'} play now?</b> {from ? `From ${from} to…` : 'Tap the square the piece will be on by then, then where it goes.'}</p>
            : <p><b>{state === 'right' ? 'Right: ' : 'It was '}{p.lastSan}{p.lastSan.endsWith('#') ? '' : '.'}</b>{p.lastSan.endsWith('#') ? ', checkmate.' : ''} The board now shows the end of the line.</p>}
        </>)}
      <div className="score"><div><b>{score.r}</b><span>Rating</span></div><div><b>{score.streak}</b><span>Streak</span></div></div>
    </Frame>
  )
}

// ------------------------------------------------------------------ blindfold game
const STAGES = [['discs', 'Discs', 'Every piece is the same plain disc. You see where they stand, and remember which is which.'], ['fade', 'Fading', 'You start with a normal board. The pieces fade, and are gone by move 10.'], ['empty', 'Empty', 'Nothing but squares, from the first move. Real blindfold chess.']]
const LOOKS = { discs: 1, fade: 0.35, empty: 0 }
function Blind({ onBack, title, onStart }) {
  const [s, setS] = useStored('blind', { stage: 'discs', elo: 600, human: 'white' })
  const set = (x) => setS({ ...s, ...x }), stage = STAGES.find(([k]) => k === s.stage)
  return (
    <Frame title={title} onBack={onBack} voice board={<div className={`blind-show ${s.stage}`} style={{ '--seen': LOOKS[s.stage] }}><Grid coords orientation={s.human === 'black' ? 'black' : 'white'} pieces={pieces(START_FEN)} /></div>}
      foot={<button className="go big" onClick={() => { newGame({ bot: `elo-${s.elo}`, human: s.human, mode: 'play', talk: false, blind: s.stage }); onStart() }}>Play</button>}>
      <div className="tabs three" role="group" aria-label="What you see">{STAGES.map(([k, l]) => <button key={k} aria-pressed={s.stage === k} onClick={() => set({ stage: k })}>{l}</button>)}</div>
      <p>{stage[2]}</p>
      <p>Type your moves, like <b>Nf3</b> or <b>exd5</b>, or move on the board. The opponent’s moves are read aloud. Hold <b>Peek</b> when you are lost.</p>
      <Sides value={s.human} onPick={(v) => set({ human: v })} />
      <div className="elo-line"><Elo value={s.elo} onChange={(elo) => set({ elo })} /><output>{s.elo >= MAX ? 'Max' : s.elo}</output></div>
      <p className="muted">Pick an opponent you usually beat easily. Remembering is the hard part here.</p>
    </Frame>
  )
}
