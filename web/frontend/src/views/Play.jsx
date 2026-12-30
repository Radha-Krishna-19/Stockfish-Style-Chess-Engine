import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import { AttackMeter, guide, Keys, Others, Warning } from '../components/Coach'
import Icon from '../components/Icon'
import Moves, { Verdict } from '../components/Moves'
import Player from '../components/Player'
import { listBots, positionOf } from '../lib/api'
import { judge, peopleSay, study, wake } from '../lib/coach'
import { applyUci, captured, formatScore, moveFor, resultText, START_FEN } from '../lib/game'
import { find, pause, peerRating, reply } from '../lib/opponents'
import { accuracyOf, isBad, isNotable, toPgn } from '../lib/review'
import { sound } from '../lib/sound'
import { coverage, metAt, read, recentOpenings, saveGame, saveMet, saveMistake, useStored, write } from '../lib/store'
import Setup, { CLOCKS } from './Setup'

const cap = (s) => s[0].toUpperCase() + s.slice(1)
const other = (side) => (side === 'white' ? 'black' : 'white')
const NONE = []
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms) })

export default function Play({ onReview }) {
  const [game, setGame] = useStored('game', null)
  const [ours, setOurs] = useState([])
  useEffect(() => { listBots().then(setOurs).catch(() => {}); wake() }, [])
  const start = (setup) => {
    const human = setup.human === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : setup.human
    const clock = CLOCKS.find((c) => c[0] === setup.clockId)
    write('clock', { white: clock[2], black: clock[2] })
    setGame({ id: Date.now(), bot: setup.bot, human, clockId: setup.clockId, coach: setup.coach, pace: setup.pace, opening: setup.opening?.name || null, variations: setup.variations !== false, recent: recentOpenings(), moves: [], reviews: {}, options: {}, ended: null, saved: false })
  }
  const again = () => { const c = CLOCKS.find((x) => x[0] === game.clockId); write('clock', { white: c[2], black: c[2] }); setGame((x) => ({ ...x, id: Date.now(), recent: recentOpenings(), moves: [], reviews: {}, options: {}, ended: null, saved: false })) }
  if (!game) return <Setup ours={ours} onStart={start} />
  return <Game key={game.id} g={game} setGame={setGame} bot={find(game.bot, ours)} onReview={onReview} onNew={() => setGame(null)} onAgain={again} />
}

function Game({ g, setGame, bot, onReview, onNew, onAgain }) {
  const [pos, setPos] = useState(null)
  const [thinking, setThinking] = useState(false)
  const [look, setLook] = useState(null)
  const [step, setStep] = useState(0)             // hints shown so far
  const [threatOpen, setThreatOpen] = useState(false)
  const [changed, setChanged] = useState(false)
  const [warn, setWarn] = useState(null)
  const [error, setError] = useState('')
  const [view, setView] = useState(null)          // null = live, else a ply to look back at
  const [draw, setDraw] = useState(null)          // what the coach is pointing at
  const [bar, setBar] = useState(null)            // live evaluation, White's point of view
  const [flip, setFlip] = useState(false)
  const [premove, setPremove] = useState(null)
  const [resume, setResume] = useState(0)
  const [asking, setAsking] = useState(null)      // 'resign' | 'new'
  const [time, setTime] = useState(() => read('clock', { white: 0, black: 0 }))
  const gRef = useRef(g), premoveRef = useRef(null), heard = useRef(g.moves.length), timeRef = useRef(time)
  const chance = useRef(null), asked = useRef({}), stepRef = useRef(0), bestRef = useRef(null)
  gRef.current = g; premoveRef.current = premove; timeRef.current = time; stepRef.current = step

  const clock = CLOCKS.find((c) => c[0] === g.clockId)
  const n = g.moves.length
  const { human } = g
  const foe = cap(other(human))
  const coached = g.coach !== 'off'
  const fresh = Boolean(pos && pos.san.length === n)       // the server's answer is about the current moves
  const over = Boolean(g.ended || (fresh && pos.result))
  const patch = useCallback((f) => setGame((x) => (x && x.id === g.id ? { ...x, ...f(x) } : x)), [g.id, setGame])
  const push = useCallback((uci, options) => patch((x) => ({ moves: [...x.moves, uci], options: options?.length ? { ...x.options, [x.moves.length]: options } : x.options })), [patch])

  // One step of the game. After your move the opponent starts thinking at once, while the
  // coach checks what you played; its answer only counts if the coach has no objection.
  useEffect(() => {
    const ctl = new AbortController(), { signal } = ctl
    const run = async () => {
      const cur = gRef.current, count = cur.moves.length, coach = cur.coach !== 'off'
      setError(''); setLook(null); setDraw(null); setView(null); setStep(0); setThreatOpen(false); setChanged(false); setWarn(null); bestRef.current = null
      const p = await positionOf({ moves: cur.moves }, signal)
      setPos(p)
      if (heard.current < count) { const san = p.san[count - 1]; sound(p.result ? (!p.winner ? 'draw' : p.winner === human ? 'victory' : 'defeat') : san.includes('+') ? 'check' : san.includes('x') ? 'capture' : 'move') }
      heard.current = count
      const here = p.fens[count], byYou = count > 0 && (count % 2 === 1) === (human === 'white'), done = Boolean(p.result || cur.ended)
      const sign = p.turn === 'white' ? 1 : -1
      const ask = { moves: cur.moves, opening: cur.opening || undefined, rating: peerRating(bot) }
      const onInfo = (t) => { if (!signal.aborted && t.lines[0] && t.depth >= 6) setBar({ count, cp: sign * t.lines[0].score }) }
      const file = (row) => patch((x) => ({ reviews: { ...x.reviews, [count - 1]: row } }))
      const unread = count > 0 && coach && !cur.reviews[count - 1] && !cur.ended
      const began = Date.now(), left = clock[2] ? timeRef.current[p.turn] : null
      const lesson = cur.opening ? { opening: cur.opening, variations: cur.variations !== false, met: metAt(cur.opening, here) } : {}
      const answer = !done && p.turn !== human ? reply(bot, { moves: cur.moves, recent: cur.recent, lesson, left }, signal) : null
      answer?.catch(() => {})
      setThinking(Boolean(answer))

      let judged = null
      if (unread && (byYou || done)) {
        judged = await judge({ ...ask, mine: byYou, onInfo }, signal)
        file(judged)
        if (byYou) {
          const sac = chance.current?.count === count - 1 ? chance.current : null
          if (isBad(judged.label)) saveMistake({ fen: p.fens[count - 1], bad: judged.san, best: judged.best, bestSan: judged.best_san, why: judged.best_text, label: judged.label, date: Date.now() })
          else if (sac && sac.uci !== judged.uci && judged.loss > 2) saveMistake({ fen: p.fens[count - 1], bad: judged.san, best: sac.uci, bestSan: sac.san, why: `${sac.san} was a sacrifice that works.`, label: 'sacrifice', date: Date.now() })
          if (!done && cur.coach === 'full' && (judged.off_line || isBad(judged.label))) { setThinking(false); setWarn(judged); ctl.abort(); return }
        }
      }
      if (done) return
      if (answer) {
        const r = await answer
        // a sacrifice that works gets a moment on the board before the answer comes
        const rest = Math.max(judged?.label === 'brilliant' ? 1500 : 0, pause({ pace: cur.pace, doubt: r.doubt, ply: count, left }))
        await sleep(Math.max(0, rest - (Date.now() - began)))
        if (signal.aborted) return
        setThinking(false)
        if (cur.opening) saveMet(cur.opening, here, r.options, r.move)
        push(r.move, r.options)
        return
      }
      const pre = premoveRef.current
      if (pre) { setPremove(null); const uci = moveFor(p.legal, pre.from, pre.to); if (uci) { push(uci); return } }
      if (!coach) return
      const onLook = (l) => {
        if (signal.aborted) return
        const best = l.lesson?.next?.[0]?.uci || l.best
        if (bestRef.current && bestRef.current !== best) { setChanged(stepRef.current > 0); setStep(0); setThreatOpen(false); setDraw(null) }
        bestRef.current = best
        if (asked.current.count !== count) asked.current = { count, q: l.question, stale: asked.current.q === l.question }      // never the same question twice running
        chance.current = l.sacrifice?.verdict === 'sound' ? { count, ...l.sacrifice } : null
        setLook(l)
      }
      await study({ ...ask, here, inCheck: p.in_check, reviewLast: unread, onInfo, onLook, onReview: file }, signal)
    }
    run().catch((e) => { if (e.name !== 'AbortError' && !signal.aborted) { setThinking(false); setError(e.message) } })
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.moves, resume])

  // Clocks. They start once both sides have moved, and stop while the coach is talking.
  const ticking = Boolean(clock[2] && fresh && !over && n >= 2 && !warn)
  useEffect(() => {
    if (!ticking) return undefined
    const side = pos.turn
    let last = performance.now()
    const id = setInterval(() => {
      const now = performance.now(), gone = (now - last) / 1000
      last = now
      const left = Math.max(0, timeRef.current[side] - gone)
      setTime((t) => ({ ...t, [side]: left }))
      if (left === 0) patch(() => ({ ended: { text: `${cap(side)} ran out of time. ${cap(other(side))} wins.`, winner: other(side) } }))
    }, 100)
    return () => { clearInterval(id); write('clock', timeRef.current) }
  }, [ticking, pos?.turn, patch])
  const counted = useRef(n)
  useEffect(() => {
    if (clock[3] && n > counted.current && n > 2) { const mover = n % 2 ? 'white' : 'black'; setTime((t) => ({ ...t, [mover]: t[mover] + clock[3] })) }
    counted.current = n
  }, [n, clock])

  // Finished: file it under Games, once.
  const winner = g.ended ? g.ended.winner : pos?.winner
  const outcome = !over ? null : !winner ? 'draw' : winner === human ? 'win' : 'loss'
  const rows = useMemo(() => Array.from({ length: n }, (_, i) => g.reviews[i]), [g.reviews, n])
  const accuracy = accuracyOf(rows, human === 'white')
  const tag = !over ? '*' : !winner ? '1/2-1/2' : winner === 'white' ? '1-0' : '0-1'
  const title = bot.rating ? `${bot.name} ${bot.rating}` : bot.name
  const settled = !coached || Boolean(g.reviews[n - 1]) || Boolean(g.ended) || Boolean(error)
  useEffect(() => {
    if (!over || !fresh || g.saved || n < 2 || !settled) return
    saveGame({ id: g.id, date: Date.now(), bot: title, human, moves: g.moves, sans: pos.san, reviews: g.reviews, outcome, how: g.ended ? g.ended.text : resultText(pos.result, pos.winner), accuracy, opening: pos.opening, tag })
    patch(() => ({ saved: true }))
  }, [over, fresh, g, n, settled, title, human, pos, outcome, accuracy, tag, patch])

  // --------------------------------------------------------------- your actions
  const back = () => {
    const keep = Math.max(0, n - (warn || pos?.turn !== human ? 1 : 2))
    setWarn(null); setThinking(false); setPremove(null); heard.current = keep
    patch((x) => ({ moves: x.moves.slice(0, keep), reviews: Object.fromEntries(Object.entries(x.reviews).filter(([k]) => Number(k) < keep)) }))
  }
  const playOn = () => { setWarn(null); setResume((r) => r + 1) }
  const resign = () => { setAsking(null); setWarn(null); setThinking(false); patch(() => ({ ended: { text: `You resigned. ${foe} wins.`, winner: other(human) } })); setResume((r) => r + 1) }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toPgn(pos.san, { white: human === 'white' ? 'You' : title, black: human === 'black' ? 'You' : title, result: tag, opening: pos.opening })], { type: 'application/x-chess-pgn' }))
    a.download = 'game.pgn'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const go = (ply) => { setDraw(null); setView(ply >= n ? null : Math.max(0, ply)) }
  useEffect(() => {
    const k = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
      const at = view ?? n, to = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: 0, ArrowDown: n }[e.key]
      if (to === undefined) return
      go(to); e.preventDefault()
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })

  // ------------------------------------------------------------------- drawing
  const live = view === null
  const known = Math.min(n, pos?.san.length ?? 0)
  const ply = live ? n : view
  // your move is drawn at once; the server confirms it a few milliseconds later
  const fen = !pos ? START_FEN : ply <= known ? pos.fens[ply] : g.moves.slice(known, ply).reduce(applyUci, pos.fens[known])
  const orientation = flip ? other(human) : human
  const row = rows[ply - 1]
  const yours = (i) => (i % 2 === 0) === (human === 'white')
  const lastYours = live && n && !yours(n - 1) ? n - 2 : ply - 1      // the review worth reading: your latest move
  const readRow = rows[lastYours]
  const badges = []
  if (coached) {
    for (const i of [ply - 1, live ? ply - 2 : -1]) {
      const r = rows[i]
      if (!r || !isNotable(r.label) || badges.some((b) => b.square === r.uci.slice(2, 4)) || (i === ply - 2 && g.moves[ply - 1]?.slice(2, 4) === r.uci.slice(2, 4))) continue
      badges.push({ key: `${i}${r.uci}`, square: r.uci.slice(2, 4), label: r.label })
    }
  }
  const arrow = (uci, kind) => ({ startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), kind })
  const arrows = []
  if (draw?.move) arrows.push(arrow(draw.move, 'green'))
  if (draw?.threat) arrows.push(arrow(draw.threat, 'red'))
  const marks = useMemo(() => (draw?.square ? { [draw.square]: true } : undefined), [draw?.square])
  const score = !coached ? null : live && bar && !over ? bar.cp : row ? row.score_after : (rows.slice(0, ply).filter(Boolean).pop()?.score_after ?? 20)
  const faced = g.opening && n ? metAt(g.opening, pos?.fens[n - 1] || START_FEN) : {}
  const others = (g.options?.[n - 1] || []).filter((o) => o.uci !== g.moves[n - 1]).slice(0, 5).map((o) => ({ ...o, met: Boolean(faced[o.uci]) }))
  const learned = g.opening ? coverage(g.opening) : null
  const myTurn = fresh && live && pos.turn === human && !over && !warn
  const canPremove = live && !over && !warn && pos && !myTurn
  const lost = captured(fen)
  const showBetter = readRow && isNotable(readRow.label) && readRow.best && readRow.best !== readRow.uci && readRow.label !== 'brilliant'

  const help = myTurn && coached ? guide(look, { foe, youLeft: rows.some((r) => r?.off_line) }) : null
  const told = help && step >= help.hints.length
  const hint = () => { if (!help || told) return; const h = help.hints[step]; setThreatOpen(false); setChanged(false); setDraw(h.move ? { move: h.move } : h.square ? { square: h.square } : null); setStep(step + 1) }
  const reveal = () => { if (help?.threat) { setThreatOpen(true); setDraw({ threat: help.threat.uci }) } }
  const find20 = told && !help.lesson && look.people && look.people.best < 0.2 ? ` ${look.people.best < 0.01 ? 'Fewer than 1%' : `Only about ${Math.round(look.people.best * 100)}%`} of ${look.people.rating} players would find it.` : ''

  const person = (side) => (
    <Player side={side} name={side === human ? 'You' : bot.name} rating={side === human ? null : bot.rating} lost={lost.lost[other(side)]} lead={side === 'white' ? lost.lead : -lost.lead}
      time={clock[2] ? time[side] : null} active={fresh && pos.turn === side && !over} thinking={thinking && side !== human} face={side === human ? 'K' : bot.face} />
  )
  const ended = over && live && fresh
  const talk = error ? <p className="error">{error}</p>
    : asking ? <><p><b>{asking === 'resign' ? 'Resign this game?' : 'Leave this game?'}</b></p>{asking === 'new' && <p className="muted">It is not finished, so it will not be saved.</p>}</>
      : warn && live ? <Warning row={warn} opening={g.opening} people={peopleSay(warn)} />
        : ended ? (
          <div className={`outcome ${outcome}`}><h2>{g.ended ? g.ended.text : resultText(pos.result, pos.winner)}</h2>
            <p className="muted">{Math.ceil(n / 2)} moves{accuracy !== null ? `, ${accuracy.toFixed(0)}% accuracy` : ''}. {outcome === 'win' ? 'Well played.' : outcome === 'loss' ? 'Look for the move where it turned.' : 'Nobody blinked.'}</p></div>
        ) : !live ? (readRow ? <Verdict row={readRow} people={peopleSay(readRow)}>{showBetter && <p className="better">{readRow.best_text}</p>}</Verdict> : <p className="muted">Looking back at move {Math.ceil(ply / 2)}.</p>)
          : (
            <>
              {readRow && step === 0 && !threatOpen && (
                <Verdict row={readRow} brief people={peopleSay(readRow)}>
                  {showBetter && <p className="better"><span>{readRow.best_text}</span> <button className="text" onClick={() => { setView(lastYours); setDraw({ move: readRow.best }) }}>Show me</button></p>}
                </Verdict>
              )}
              {changed && !step && <p className="hint">I looked deeper and found something better. Ask me again.</p>}
              {threatOpen && help?.threat && <p className="hint threat">{help.threat.text}</p>}
              {step > 0 && !threatOpen && help && <p key={step} className="hint">{help.hints[step - 1].text}{find20}</p>}
              {!step && !threatOpen && !changed && (
                help && (g.coach === 'full' || help.lesson) && !(asked.current.stale && help.question === look.question) ? <p className="question">{help.question}</p>
                  : !readRow && <p className="muted">{!coached ? 'The coach is off for this game.' : myTurn ? 'Your move.' : n ? 'Good luck.' : `${foe} to move.`}</p>
              )}
              {help?.plan && !step && !threatOpen && (others.length > 0 || help.plan.stage !== 'line') && <Others list={others} foe={foe} onAgain={onAgain} />}
            </>
          )

  const actions = error ? <button className="hint-btn" onClick={() => setResume((r) => r + 1)}>Try again</button>
    : asking ? <><button className="danger" onClick={asking === 'resign' ? resign : onNew}>{asking === 'resign' ? 'Resign' : 'Leave'}</button><button onClick={() => setAsking(null)}>Keep playing</button></>
      : warn && live ? <><button className="go" onClick={back} autoFocus>Take it back</button><button onClick={playOn}>Play it anyway</button></>
        : ended ? <><button className="go" disabled={n < 2} onClick={() => onReview({ moves: g.moves, reviews: g.reviews })}>Review</button><button onClick={onAgain}>{g.opening ? 'Another variation' : 'Rematch'}</button><button onClick={onNew}>New game</button></>
          : !live ? <button className="hint-btn" onClick={() => go(n)}>Back to the game</button>
            : (
              <>
                {coached && <button className="hint-btn" onClick={hint} disabled={!help || told}><Icon name="hint" size={20} />{told ? 'Shown' : step === 0 ? 'Hint' : step === (help?.hints.length ?? 3) - 1 ? 'Best move' : 'More'}</button>}
                {coached && <button onClick={reveal} disabled={!help?.threat || threatOpen}><Icon name="eye" size={20} />{help && !help.threat ? 'No threat' : 'Threat'}</button>}
                <button onClick={back} disabled={n === 0 || (n === 1 && human === 'black')}><Icon name="undo" size={20} />Take back</button>
              </>
            )

  return (
    <section className={`stage play ${row?.label === 'brilliant' ? 'blaze' : ''}`}>
      <Keys map={{ h: hint, t: reveal }} />
      {coached ? <EvalBar cp={score} orientation={orientation} label={formatScore(score)} /> : <span className="evalbar-gap" />}
      <div className="board-col">
        {person(other(orientation))}
        <Board id="play" fen={fen} orientation={orientation} legal={myTurn ? pos.legal : NONE} turn={fen.split(' ')[1] === 'b' ? 'black' : 'white'} inCheck={Boolean(pos?.san[ply - 1]?.match(/[+#]/))}
          lastMove={g.moves[ply - 1]} canMove={(c) => myTurn && c === human[0]} onMove={(uci) => { setLook(null); setDraw(null); push(uci) }}
          arrows={arrows} marks={marks} badges={badges} premoveFor={canPremove ? human : null} premove={live ? premove : null} onPremove={setPremove} />
        {person(orientation)}
      </div>
      <aside className="side">
        <header className="side-head">
          <span className="opening">{pos?.opening || (n ? 'Your own path' : 'Starting position')}</span>
          {learned?.known > 0 && <span className="muted small">Replies met <b>{learned.met}</b> of {learned.known}</span>}
          {!learned && accuracy !== null && rows.filter(Boolean).length >= 6 && <span className="muted small"><b>{accuracy.toFixed(0)}%</b> accuracy</span>}
        </header>
        <div className="coach">
          <span className="coach-face" aria-hidden="true"><img src="/pieces/merida/wN.svg" alt="" /></span>
          <div className="bubble" aria-live="polite">{talk}
            {look && myTurn && g.coach === 'full' && step === 0 && !threatOpen && look.attack.attackers.length > 1 && <AttackMeter attack={look.attack} foe={other(human)} />}
          </div>
        </div>
        <Moves sans={(pos?.san || []).slice(0, n)} reviews={rows} ply={ply} onPick={go} empty="Your moves will be written here." />
        <div className="actions">{actions}</div>
        <div className="toolbar">
          <button onClick={() => go(0)} disabled={ply === 0} aria-label="First move" title="First move (↑)"><Icon name="first" /></button>
          <button onClick={() => go((view ?? n) - 1)} disabled={ply === 0} aria-label="Previous move" title="Previous move (←)"><Icon name="prev" /></button>
          <button onClick={() => go((view ?? n) + 1)} disabled={live} aria-label="Next move" title="Next move (→)"><Icon name="next" /></button>
          <button onClick={() => go(n)} disabled={live} aria-label="Latest move" title="Latest move (↓)"><Icon name="last" /></button>
          <span className="gap" />
          <button onClick={() => setFlip((f) => !f)} aria-label="Flip the board" title="Flip the board"><Icon name="flip" /></button>
          <button onClick={download} disabled={!n || !fresh} aria-label="Download the game (PGN)" title="Download the game (PGN)"><Icon name="save" /></button>
          <button onClick={() => (over || !n ? onNew() : setAsking('new'))} aria-label="New game" title="New game"><Icon name="plus" /></button>
          <button onClick={() => setAsking('resign')} disabled={over || !n} aria-label="Resign" title="Resign"><Icon name="flag" /></button>
        </div>
      </aside>
    </section>
  )
}
