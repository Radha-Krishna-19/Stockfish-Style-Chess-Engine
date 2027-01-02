import { useEffect, useMemo, useRef, useState } from 'react'
import Board from '../components/Board'
import Icon from '../components/Icon'
import { maiaReplies, openingLesson, positionOf } from '../lib/api'
import { consult, wake } from '../lib/coach'
import { applyUci, formatScore, sideToMove, START_FEN } from '../lib/game'
import { ASK, clue, done, ends, learned, nextLine, pathTo, question, share, SHORT, standing, tree } from '../lib/learn'
import { sound, soundFor } from '../lib/sound'
import { useStored } from '../lib/store'

const NONE = []
const arrow = (u, kind = 'best') => ({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), kind })
/** A wrong try stays on the board for a moment and then goes back: [position to show instead, show(fen)]. */
function useTry() {
  const [fen, setFen] = useState(null), id = useRef(0)
  useEffect(() => () => clearTimeout(id.current), [])
  return [fen, (f) => { setFen(f); clearTimeout(id.current); id.current = setTimeout(() => setFen(null), 650) }]
}
const numbers = (sans, from = 0) => sans.map((s, i) => ((from + i) % 2 === 0 ? `${(from + i) / 2 + 1}.${s}` : i ? s : `${Math.floor((from + i) / 2) + 1}…${s}`))
const percent = (p) => (p === null ? '' : p < 0.01 ? 'rare' : `${Math.round(p * 100)}%`)
const clean = (name) => name.replace(/^Romantic: /, '')

/** A coach takes you through an opening: the idea, every move, every answer, and your turn at the moments that matter. */
export default function Learn({ opening, rating, onBack, onPractise }) {
  const [lesson, setLesson] = useState(null), [error, setError] = useState('')
  useEffect(() => { const ctl = new AbortController(); openingLesson(opening.name, opening.side, ctl.signal).then(setLesson).catch((e) => !ctl.signal.aborted && setError(e.message)); wake(); return () => ctl.abort() }, [opening])
  if (!lesson) return <section className="stage"><span className="evalbar-gap" /><div className="board-col"><Board orientation={opening.side} /></div><aside className="side setup"><Head title={clean(opening.name)} onBack={onBack} /><p className="solve-pad muted">{error || 'The coach is setting up…'}</p></aside></section>
  return <Coach key={lesson.name} lesson={lesson} rating={rating} onBack={onBack} onPractise={onPractise} />
}
const Head = ({ title, onBack, children }) => <div className="panel-title"><button className="icon-btn" aria-label="Back to openings" onClick={onBack}><Icon name="prev" /></button><h1>{title}</h1>{children}</div>

function Coach({ lesson, rating, onBack, onPractise }) {
  const { side } = lesson, t = useMemo(() => tree(lesson.nodes, side), [lesson, side]), total = useMemo(() => ends(t).length, [t])
  const [stored, setStored] = useStored(`learn.${lesson.name}`, NONE)           // finished lines, by their last move
  const lineKey = (i) => pathTo(t, i).map((x) => t.all[x].san).join(' ')
  const seen = useMemo(() => { const s = new Set(stored); return new Set(ends(t).filter((i) => s.has(lineKey(i)))) }, [stored, t])      // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(-1), [tab, setTab] = useState('coach')
  const [hints, setHints] = useState(0), [miss, setMiss] = useState(null), [legal, setLegal] = useState(NONE)
  const [tried, tryOut] = useTry()
  const [free, setFree] = useState(null)            // {from, moves}: he left the lesson
  const node = t.at(at), fen = node.fen || START_FEN, kids = node.kids.map((i) => t.all[i]), yourMove = kids.length > 0 && kids[0].mine, next = kids.length === 1 ? kids[0] : null
  const asking = yourMove && next?.ask, over = at >= 0 && !kids.length

  useEffect(() => { setHints(0); setMiss(null); setLegal(NONE); const ctl = new AbortController(); positionOf({ fen }, ctl.signal).then((p) => setLegal(p.legal)).catch(() => {}); return () => ctl.abort() }, [fen])
  useEffect(() => { if (over && !seen.has(at)) setStored((x) => [...new Set([...x, lineKey(at)])]) }, [over, at])      // eslint-disable-line react-hooks/exhaustive-deps
  const go = (i) => { const n = t.at(i); if (i >= 0) soundFor(n.san, n.san.includes('#')); setAt(i); setTab('coach') }
  const back = () => go(node.up === null || at < 0 ? -1 : node.up)
  const onward = () => { const n = nextLine(t, seen.has(at) || !over ? seen : new Set([...seen, at]), at, rating); if (n) go(n.start); else go(-1) }
  const play = (uci) => {
    const k = kids.find((x) => x.uci.slice(0, 4) === uci.slice(0, 4))
    if (k) { go(k.i); return }
    if (yourMove) { sound('capture', 0.4); tryOut(applyUci(fen, uci)); setMiss(uci); setHints((h) => Math.max(h, 1)); positionOf({ fen, moves: [uci] }).then((p) => setMiss((m) => (m === uci ? { uci, san: p.san[0] } : m))).catch(() => {}) } else setFree({ root: fen, moves: [uci], from: at })
  }
  useEffect(() => {
    if (free) return undefined
    const k = (e) => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === 'ArrowLeft') back(); else if (e.key === 'ArrowRight' && next && !asking) go(next.i); else return; e.preventDefault() }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })
  if (free) return <Free {...free} side={side} rating={rating} title={clean(lesson.name)} onBack={() => setFree(null)} />

  const arrows = asking ? (hints > 2 ? [arrow(next.uci)] : NONE) : node.mine ? (node.arrows || []).map((u) => arrow(u, 'next')) : NONE
  const path = pathTo(t, at), sans = numbers(path.map((i) => t.all[i].san)), stands = standing(node.score, side)
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={tried || fen} orientation={side} lastMove={tried ? undefined : node.uci} legal={tried ? NONE : legal} turn={sideToMove(fen)} canMove={(c) => !tried && c === sideToMove(fen)[0]} onMove={play} arrows={arrows} /></div>
      <aside className="side setup">
        <Head title={clean(lesson.name)} onBack={onBack}><span className="learned" title={`${seen.size} of ${total} lines. Common lines count more.`}>{Math.floor(learned(t, seen, rating) * 100 + 1e-6)}% learned</span></Head>
        <div className="tabs two" role="group" aria-label="View"><button aria-pressed={tab === 'coach'} onClick={() => setTab('coach')}>Coach</button><button aria-pressed={tab === 'lines'} onClick={() => setTab('lines')}>All lines</button></div>
        {tab === 'lines' ? <Lines t={t} seen={seen} at={at} rating={rating} side={side} onPick={go} /> : (
          <div className="solve vision coach-view">
            {at >= 0 && <p className="calc-line small-line">{path.map((i, k) => <button key={i} className={i === at ? 'cur' : ''} onClick={() => go(i)}>{sans[k]}</button>)}</p>}
            <div className="coach-words" key={at} aria-live="polite">
              {at < 0 ? <Intro lesson={lesson} /> : <>{node.name && <h2>{node.name}</h2>}<p>{node.words || (node.mine ? '' : 'He plays this.')}</p>
                {node.mine && lesson.words && <Steps on={question(node)} />}{stands && node.mine && <p className={`stands ${/worse|Worse/.test(stands) ? 'low' : ''}`}><b>{stands}</b>{!node.san.includes('#') && ` ${formatScore(node.score)} if he plays perfectly`}</p>}</>}
            </div>
            {asking && <div className="your-turn"><h3>Your turn. Find the move.</h3>{hints === 0 ? <ol className="asks">{ASK.map((q) => <li key={q}>{q}</li>)}</ol> : <p>{miss?.san && <><b>{miss.san}</b> is not it. </>}{clue(next).slice(0, Math.min(hints, 2)).join(' ')}</p>}</div>}
            {!yourMove && kids.length > 1 && <Fork kids={kids} t={t} seen={seen} rating={rating} side={side} onPick={go} />}
            {node.same !== null && node.same !== undefined && <button className="go" onClick={() => go(node.same)}>Go on from there</button>}
            {over && (node.same === null || node.same === undefined) && <p className="muted">That is the end of this line.{seen.size < total ? ' Next comes the most common one you have not seen.' : ' You have seen all of them.'}</p>}
          </div>)}
        {tab === 'coach' && <div className="solve-foot"><div className="tools">
          <button onClick={back} disabled={at < 0}><Icon name="prev" size={20} /><span>Back</span></button>
          {asking ? <button onClick={() => (hints > 2 ? go(next.i) : setHints(hints + 1))}><Icon name="hint" size={20} /><span>{hints > 2 ? 'Play it' : hints > 1 ? 'Show me' : 'Clue'}</span></button>
            : over ? <button className="strong" onClick={onward}><Icon name="next" size={20} /><span>{seen.size < total ? 'Next line' : 'Start again'}</span></button>
              : next ? <button className="strong" onClick={() => go(next.i)}><Icon name="next" size={20} /><span>{at < 0 ? 'Start' : 'Next'}</span></button>
                : <button className="strong" onClick={() => { const usual = [...kids].sort((a, b) => (share(b, rating) ?? 0) - (share(a, rating) ?? 0)), todo = usual.find((k) => !done(t, seen, k.i)) || usual[0]; go(todo.i) }}><Icon name="next" size={20} /><span>{kids.some((k) => !done(t, seen, k.i)) ? 'Next answer' : 'Main line'}</span></button>}
          <button onClick={onPractise}><Icon name="board" size={20} /><span>Practise</span></button></div></div>}
      </aside>
    </section>
  )
}

const Intro = ({ lesson }) => (
  <><h2>The idea</h2><p>{lesson.idea || 'Go through the lines of this opening one by one.'}</p>
    {lesson.plan && <><h2>Your plan</h2><p>{lesson.plan}</p></>}{lesson.rule && <><h2>The rule</h2><p>{lesson.rule}</p></>}{lesson.risk && <><h2>The risk</h2><p>{lesson.risk}</p></>}{lesson.words && <><h2>Before every move, ask</h2><ol className="asks">{ASK.map((q) => <li key={q}>{q}</li>)}</ol></>}
    {!lesson.words && <p className="muted">These are its lines. The coach has not written about this opening yet.</p>}</>
)
/** The three questions, with the one this move answers lit up. */
const Steps = ({ on }) => <ul className="steps" aria-label={`This move answers: ${ASK[on]}`}>{SHORT.map((s, i) => <li key={s} className={i === on ? 'on' : ''}><b>{i + 1}</b>{s}</li>)}</ul>

/** Everything he can answer, the usual ones first. */
function Fork({ kids, t, seen, rating, side, onPick }) {
  const list = [...kids].sort((a, b) => (share(b, rating) ?? 0) - (share(a, rating) ?? 0)), rest = 1 - list.reduce((s, k) => s + (share(k, rating) ?? 0), 0)
  return (
    <div className="fork"><h3>What can he do?</h3>
      <ul>{list.map((k) => { const p = share(k, rating), s = standing(k.score, side); return (
        <li key={k.i}><button onClick={() => onPick(k.i)}><b>{k.san}</b><span>{k.name || 'Another line'}{p !== null && <i className="how"><u style={{ width: `${Math.max(2, p * 100)}%` }} /></i>}</span><em>{percent(p)}</em>{done(t, seen, k.i) ? <Icon name="check" size={17} /> : <small className={/orse/.test(s || '') ? 'low' : ''}>{s}</small>}</button></li>) })}</ul>
      <p className="muted small">{list[0].share && `How often ${Object.keys(list[0].share).map(Number).reduce((a, b) => (Math.abs(b - rating) < Math.abs(a - rating) ? b : a))}s play it. `}{rest > 0.04 && list[0].share ? 'Something else? Play it on the board.' : 'You can also play any other move for him on the board.'}</p></div>
  )
}

/** Every line, as a list that follows the tree. Lines share their beginning; only what is new is written out. */
function Lines({ t, seen, at, rating, side, onPick }) {
  const here = new Set(pathTo(t, at)), [open, setOpen] = useState(NONE), big = ends(t).length > 60
  const rows = []
  const walk = (i, depth) => {
    const run = []; let n = t.at(i)
    for (;;) { if (n.i >= 0) run.push(n); if (n.kids.length !== 1) break; n = t.all[n.kids[0]] }
    const more = ends(t, n.i).length, fold = big && depth > 1 && n.kids.length > 0 && !open.includes(n.i) && !here.has(n.i)
    if (run.length) rows.push({ run, depth, end: n, fold: fold ? more : 0 })
    if (fold) return
    const ks = n.kids.map((k) => t.all[k]).sort((a, b) => (share(b, rating) ?? 0) - (share(a, rating) ?? 0))
    for (const k of ks) walk(k.i, depth + 1)
  }
  walk(-1, 0)
  return (
    <ul className="all-lines">{rows.map(({ run, depth, end, fold }) => { const first = run[0], s = numbers(run.map((n) => n.san), first.ply - 1), p = depth ? share(first, rating) : null; return (
      <li key={first.i} style={{ '--d': depth }} className={here.has(first.i) ? 'here' : ''}>{first.name && depth > 0 && <span className="title">{first.name}{p !== null && <em>{percent(p)}</em>}{!end.kids.length && seen.has(end.i) && <Icon name="check" size={15} />}</span>}
        <span className="run">{run.map((n, k) => <button key={n.i} className={`${n.i === at ? 'cur' : ''} ${n.mine ? 'mine' : ''}`} onClick={() => onPick(n.i)}>{s[k]}</button>)}{!end.kids.length && end.score !== null && end.score !== undefined && <small className={/orse/.test(standing(end.score, side)) ? 'low' : ''}>{standing(end.score, side)}</small>}{fold > 0 && <button className="unfold" onClick={() => setOpen([...open, end.i])}>{fold} {fold === 1 ? 'line' : 'lines'}<Icon name="next" size={13} /></button>}</span></li>) })}</ul>
  )
}

/** He left the lesson. First question: was it a mistake? Stockfish knows; you look first. Then he answers like a person. */
function Free({ root, moves: first, side, rating, title, onBack }) {
  const [moves, setMoves] = useState(first), [pos, setPos] = useState(null), [look, setLook] = useState(null), [stage, setStage] = useState(0), [note, setNote] = useState(null), [error, setError] = useState('')
  const [tried, tryOut] = useTry()
  const me = useRef(0), r = Math.max(1100, Math.min(1900, Math.round(rating / 100) * 100)), before = useRef(null)
  const mine = pos && !pos.result && pos.turn === side
  useEffect(() => {
    const id = ++me.current, ctl = new AbortController(), { signal } = ctl
    setLook(null); setStage(0); setPos(null)
    const run = async () => {
      const p = await positionOf({ fen: root, moves }, signal)
      if (me.current !== id) return
      setPos(p); soundFor(p.san.at(-1), p.result === 'checkmate')
      if (p.result) return
      if (p.turn === side) {
        // how you stood before his move, to know whether it was a mistake
        const [was, now] = [before.current ?? -(await consult({ fen: root, moves: moves.slice(0, -1), ms: 500 }, signal)).lines[0].score, await consult({ fen: root, moves, ms: 900, lines: 3 }, signal)]
        if (me.current === id) setLook({ was, gain: now.lines[0].score - was, lines: now.lines, score: now.lines[0].score, san: (await positionOf({ fen: p.fen, moves: [now.lines[0].uci] }, signal)).san[0] })
      } else {
        const [[...options]] = (await maiaReplies({ fen: root, moves, rating: r, tries: [[]] }, signal)).replies, sum = options.reduce((s, x) => s + x[2], 0)
        let roll = Math.random() * sum; const pick = options.find((x) => (roll -= x[2]) <= 0) || options[0]
        await new Promise((ok) => { setTimeout(ok, 700) })
        if (me.current === id) setMoves((m) => [...m, pick[0]])
      }
    }
    run().catch((e) => { if (me.current === id && e.name !== 'AbortError') setError(e.message) })
    return () => { ctl.abort(); me.current++ }
  }, [moves, root, side, r])
  const mistake = look && look.gain > Math.max(80, 0.4 * Math.abs(look.was)), best = look?.lines[0], good = (u) => look.lines.some((l) => l.uci === u && best.score - l.score <= 35)
  const play = async (uci) => {
    if (!look) return
    if (good(uci) || stage > 2) { before.current = best.score; setNote({ ok: good(uci), score: best.score }); setMoves([...moves, uci]); return }
    sound('capture', 0.4); tryOut(applyUci(pos.fen, uci)); setStage(Math.max(1, stage)); const s = (await positionOf({ fen: pos.fen, moves: [uci] })).san[0]; setNote({ bad: s })
  }
  const his = pos?.san.filter((_, i) => i % 2 === 0).at(-1), sgn = (s) => formatScore(side === 'white' ? s : -s)
  const node = look && { san: look.san, ask: true }
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={tried || pos?.fen || root} orientation={side} lastMove={tried ? undefined : moves.at(-1)} legal={mine && look && !tried ? pos.legal : NONE} turn={pos?.turn} canMove={(c) => Boolean(mine && look) && c === side[0]} onMove={play} arrows={stage > 2 && best ? [arrow(best.uci)] : NONE} /></div>
      <aside className="side setup">
        <Head title={title} onBack={onBack} />
        <div className="solve vision coach-view">
          <p className="calc-line small-line">{pos && numbers(pos.san, pos && sideToMove(root) === 'white' ? 0 : 1).map((s, i) => <span key={i} className={i === pos.san.length - 1 ? 'new' : ''}>{s.replace(/^\d+[.…]+/, '')}</span>)}</p>
          {error ? <p className="error">{error}</p> : pos?.result ? <div className="coach-words"><h2>{pos.result === 'checkmate' ? 'Checkmate' : 'A draw'}</h2></div> : !look ? <p className="muted">{mine ? 'Looking at his move…' : 'He is thinking…'}</p> : (
            <><div className="coach-words" key={moves.length}><h2>{mistake ? `${his} is a mistake` : moves.length > 1 ? `He plays ${his}` : `${his} is not in the lesson`}</h2>
              <p>{mistake ? (moves.length > 1 ? 'It gives you something. Find it.' : 'Strange moves are often mistakes, and this one is. Do not play quietly now: find what it allows.') : moves.length > 1 ? 'Go through the three questions again.' : 'It is playable. No need to panic: go through the three questions.'}</p><Steps on={mistake ? 0 : question({ san: look.san })} /><p className={`stands ${look.score < -90 ? 'low' : ''}`}><b>{standing(look.score, 'white')}</b> {sgn(look.score)}</p></div>
              <div className="your-turn"><h3>Your turn. Find a good move.</h3>{note?.bad && <p><b>{note.bad}</b> is not the best here.</p>}{stage === 0 ? <ol className="asks">{ASK.map((q) => <li key={q}>{q}</li>)}</ol> : <p>{stage > 2 ? <>Play <b>{look.san}</b>.</> : (mistake ? clue(node) : [`It is a ${clue(node)[1].split(' ')[3]} move.`]).slice(0, stage).join(' ')}</p>}</div></>)}
        </div>
        <div className="solve-foot"><div className="tools"><button onClick={onBack}><Icon name="undo" size={20} /><span>To the lesson</span></button><button disabled={!look || !mine} onClick={() => (stage > 2 ? play(best.uci) : setStage(stage + 1))}><Icon name="hint" size={20} /><span>{stage > 2 ? 'Play it' : stage > 1 ? 'Show me' : 'Clue'}</span></button></div></div>
      </aside>
    </section>
  )
}
