import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import Lines from '../components/Lines'
import { Astray, BAD, guide, Keys, Others, short } from '../components/Coach'
import Icon from '../components/Icon'
import Moves, { Comment } from '../components/Moves'
import TypeMove from '../components/TypeMove'
import Player, { YOU } from '../components/Player'
import { COST, next as nextPremove } from '../lib/premove'
import { positionOf } from '../lib/api'
import { judge, scoutBest, study, trapFor, wake } from '../lib/coach'
import { applyUci, captured, formatScore, resultText, START_FEN } from '../lib/game'
import { glide, useCount } from '../lib/motion'
import { assisted, FREE } from '../lib/challenge'
import { canMate, thinkTime } from '../lib/clock'
import { CLOCKS, rematch } from '../lib/newgame'
import { find, obvious, pause, peerRating, reply, verify } from '../lib/opponents'
import { accuracyOf, isBad, isNotable } from '../lib/review'
import { sound, soundFor } from '../lib/sound'
import { coverage, metAt, read, saveGame, saveMet, saveMistake, useStored, write } from '../lib/store'
import { moment, rude, rudest, SHOWS, speak, talks } from '../lib/taunt'
import { trapWords } from '../lib/people'
import { fileTal, sacrificesOf } from '../lib/tal'
import Setup from './Setup'
import { useLines } from '../lib/lines'
import { useWheel } from '../lib/wheel'


const other = (side) => (side === 'white' ? 'black' : 'white')
const NONE = []
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms) })

export default function Play({ onReview, onLeave, onAnalyse }) {
  const [game, setGame] = useStored('game', null)
  useEffect(() => { wake() }, [])
  if (!game) return <Setup />
  const leave = () => { if (game.mode !== 'tal' && game.mode !== 'lesson') { glide(() => setGame(null), -1); return } setGame(null); if (game.mode === 'tal') onLeave('tal'); else if (game.mode === 'lesson') onLeave('openings') }
  return <Game key={game.id} g={game} setGame={setGame} bot={find(game.bot)} onReview={onReview} onAnalyse={onAnalyse} onNew={leave} onAgain={() => rematch(game)} />
}

function Game({ g, setGame, bot, onReview, onAnalyse, onNew, onAgain }) {
  const [pos, setPos] = useState(null)
  const [thinking, setThinking] = useState(false)
  const [look, setLook] = useState(null)
  const [step, setStep] = useState(0)             // hints shown so far
  const [warn, setWarn] = useState(null)
  const [error, setError] = useState('')
  const [view, setView] = useState(null)          // null = live, else a ply to look back at
  const [draw, setDraw] = useState(null)          // what the coach is pointing at
  const [flip, setFlip] = useState(false)
  const [queue, setQueue] = useState(NONE)          // premoves waiting for your turn
  const [resume, setResume] = useState(0)
  const [asking, setAsking] = useState(false)     // really resign?
  const [card, setCard] = useState(true)          // the result card, until you close it
  const [says, setSays] = useState(null)          // what the opponent just said
  const [peek, setPeek] = useState(false)
  const [time, setTime] = useState(() => read('clock', { white: 0, black: 0 }))
  const gRef = useRef(g), queueRef = useRef(NONE), heard = useRef(g.moves.length), timeRef = useRef(time)
  const chance = useRef(null), heardAt = useRef(g.moves.length)
  gRef.current = g; queueRef.current = queue; timeRef.current = time

  const clock = CLOCKS.find((c) => c[0] === g.clockId)
  const n = g.moves.length
  const { human } = g
  const foe = bot.name
  const lesson = g.mode === 'lesson', tal = g.mode === 'tal'
  const help = g.help || FREE
  const coached = tal || Boolean(help.signs)          // otherwise a game is silent: signs and comments wait for the review
  const fresh = Boolean(pos && pos.san.length === n)       // the server's answer is about the current moves
  const over = Boolean(g.ended || (fresh && pos.result))
  const patch = useCallback((f) => setGame((x) => (x && x.id === g.id ? { ...x, ...f(x) } : x)), [g.id, setGame])
  const push = useCallback((uci, options) => patch((x) => ({ moves: [...x.moves, uci], ...(clock[2] ? { clocks: { ...x.clocks, [x.moves.length]: Math.round(timeRef.current[x.moves.length % 2 ? 'black' : 'white']) } } : {}), options: options?.length ? { ...x.options, [x.moves.length]: options } : x.options })), [patch, clock])

  // out of time: a loss, or a draw when the other side has nothing left to mate with
  const flag = (side, fen) => patch(() => ({ ended: canMate(fen, other(side)) ? { text: 'on time', winner: other(side) } : { text: 'time ran out, but there is nothing left to mate with', winner: null } }))
  const chatty = talks(g), patchRef = useRef(patch)
  patchRef.current = patch
  const tell = useCallback((kind, row) => {
    const x = gRef.current, l = talks(x) && speak(kind, { said: x.said, ply: x.moves.length, row, heard: read('heard', []) })
    if (!l) return
    setSays(l.text)
    write('heard', [...read('heard', []), l.said.used.at(-1)].slice(-45))
    patchRef.current(() => ({ said: l.said }))
  }, [])
  useEffect(() => { if (!says) return undefined; const id = setTimeout(() => setSays(null), 6500); return () => clearTimeout(id) }, [says])

  // One step of the game. After your move the opponent starts thinking at once, while the
  // coach checks what you played; its answer only counts if the coach has no objection.
  useEffect(() => {
    const ctl = new AbortController(), { signal } = ctl
    const run = async () => {
      const cur = gRef.current, count = cur.moves.length
      setError(''); setLook(null); setDraw(null); setView(null); setStep(0); setWarn(null)
      const p = await positionOf({ moves: cur.moves }, signal)
      setPos(p)
      if (heard.current < count) soundFor(p.san[count - 1], p.result)
      heard.current = count
      const here = p.fens[count], byYou = count > 0 && (count % 2 === 1) === (human === 'white'), done = Boolean(p.result || cur.ended)
      const sign = p.turn === 'white' ? 1 : -1
      const ask = { moves: cur.moves, opening: cur.opening || undefined, rating: peerRating(bot) }
      const file = (row) => patch((x) => ({ reviews: { ...x.reviews, [count - 1]: row } }))
      const unread = count > (cur.start?.length || 0) && !cur.reviews[count - 1] && !cur.ended
      const began = Date.now(), left = clock[2] ? timeRef.current[p.turn] : null
      const theory = cur.opening ? { opening: cur.opening, variations: cur.variations !== false, met: metAt(cur.opening, here), ...(cur.people ? { people: true } : {}) } : {}
      const answer = !done && p.turn !== human ? reply(bot, { moves: cur.moves, recent: cur.recent, lesson: theory, left }, signal) : null
      answer?.catch(() => {})
      setThinking(Boolean(answer))

      let judged = null
      if (unread && (byYou || done)) {
        judged = await judge({ ...ask, mine: byYou }, signal)
        file(judged)
        if (byYou && !done) tell(moment({ moves: cur.moves, fens: p.fens, sans: p.san, rows: { ...cur.reviews, [count - 1]: judged }, human }), judged)
        if (byYou) {
          const sac = chance.current?.count === count - 1 ? chance.current : null
          if (isBad(judged.label)) saveMistake({ fen: p.fens[count - 1], bad: judged.san, best: judged.best, bestSan: judged.best_san, why: judged.best_text, label: judged.label, date: Date.now() })
          else if (sac && sac.uci !== judged.uci && judged.loss > 2) saveMistake({ fen: p.fens[count - 1], bad: judged.san, best: sac.uci, bestSan: sac.san, why: `${sac.san} was a sacrifice that works.`, label: 'sacrifice', date: Date.now() })
          if (!done && judged.off_line) { setThinking(false); setWarn(judged); ctl.abort(); return }
        }
      }
      if (done) {
        const w = cur.ended ? cur.ended.winner : p.winner
        if (count > 1 && !cur.saved) tell(!w ? 'drew' : w === human ? 'lost' : cur.ended?.text === 'by resignation' ? 'resigned' : 'won')
        return
      }
      if (!byYou && count > 1 && heardAt.current !== count) { heardAt.current = count; tell(moment({ moves: cur.moves, fens: p.fens, sans: p.san, rows: cur.reviews, human, showed: cur.showed?.ply === count && cur.showed.kind })) }
      if (answer) {
        const r = await answer
        if (talks(cur) && (cur.shows || 0) < SHOWS && !(left < 30 && left !== null)) {
          const tries = rude({ fen: here, legal: p.legal, best: r.move })
          const pick = tries.length ? rudest(tries, (await verify(cur.moves, tries.map((t) => t.uci), signal)).lines) : null
          if (pick) { r.move = pick.uci; patch((x) => ({ shows: (x.shows || 0) + 1, showed: { ply: count + 1, kind: pick.kind } })) }
        }
        // a sacrifice that works gets a moment on the board before the answer comes
        const wait = (easy) => (left !== null && !lesson ? thinkTime({ seconds: clock[2], plus: clock[3], left, moves: count, doubt: r.doubt, easy, rating: bot.rating || 2600 }) : pause({ pace: read('pace', 'human'), doubt: r.doubt, ply: count, lesson, easy }))
        const rest = Math.max(tal && judged?.label === 'brilliant' ? 1500 : 0, wait(obvious(cur.moves, p.legal, p.fens, r.move)))
        await sleep(Math.max(0, rest - (Date.now() - began)))
        if (signal.aborted || gRef.current.ended) return
        setThinking(false)
        if (cur.opening) saveMet(cur.opening, here, r.options, r.move)
        push(r.move, r.options)
        return
      }
      if (queueRef.current.length) {
        const pre = nextPremove(queueRef.current, p.legal, here, human)
        setQueue(pre.rest)
        if (pre.uci) {
          // each premove costs a tenth of a second; with less than that left, time runs out first
          const after = clock[2] ? timeRef.current[human] - COST : 1
          if (clock[2] && count > 1) setTime((t) => ({ ...t, [human]: Math.max(0, after) }))
          if (after > 0) push(pre.uci); else flag(human, here)
          return
        }
      }
      const onLook = (l) => {
        if (signal.aborted) return
        chance.current = l.sacrifice?.verdict === 'sound' ? { count, ...l.sacrifice } : null
        if (chance.current) patch((x) => ({ chances: { ...x.chances, [count]: { uci: l.sacrifice.uci, san: l.sacrifice.san } } }))
        setLook(l)
      }
      await study({ ...ask, here, inCheck: p.in_check, reviewLast: unread, onLook, onReview: file }, signal)
    }
    run().catch((e) => { if (e.name !== 'AbortError' && !signal.aborted) { setThinking(false); setError(e.message) } })
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.moves, resume])

  useEffect(() => { if (!gRef.current.moves.some((_, i) => (i % 2 === 0) === (human === 'white'))) { const id = setTimeout(() => tell('hello'), 700); return () => clearTimeout(id) } return undefined }, [human, tell])
  const waiting = fresh && !over && pos.turn === human && n > 1
  useEffect(() => { if (!waiting) return undefined; const id = setTimeout(() => tell('slow'), 60000); return () => clearTimeout(id) }, [waiting, n, tell])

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
      if (left === 0) { setThinking(false); flag(side, pos.fens[pos.fens.length - 1]) }
    }, 100)
    return () => { clearInterval(id); write('clock', timeRef.current) }
  }, [ticking, pos?.turn, patch])
  const counted = useRef(n)
  useEffect(() => {
    if (clock[3] && n > counted.current && n > 2) { const mover = n % 2 ? 'white' : 'black'; setTime((t) => ({ ...t, [mover]: t[mover] + clock[3] })) }
    counted.current = n
  }, [n, clock])

  const [lessonAids] = useStored('aids', { bar: false, lines: false }), aids = g.help || lessonAids      // a game keeps what you chose before it
  // Finished: file it under Games, once.
  const winner = g.ended ? g.ended.winner : pos?.winner
  const outcome = !over ? null : !winner ? 'draw' : winner === human ? 'win' : 'loss'
  const rows = useMemo(() => Array.from({ length: n }, (_, i) => g.reviews[i]), [g.reviews, n])
  const accuracy = accuracyOf(rows, human === 'white')
  const tag = !over ? '*' : !winner ? '1/2-1/2' : winner === 'white' ? '1-0' : '0-1'
  const title = bot.rating || bot.tag ? `${bot.name} ${bot.rating || bot.tag}` : bot.name
  const settled = Boolean(g.reviews[n - 1]) || Boolean(g.ended) || Boolean(error)
  useEffect(() => {
    if (!over || !fresh || g.saved || n < 2 || !settled) return
    saveGame({ id: g.id, date: Date.now(), bot: title, human, moves: g.moves, sans: pos.san, reviews: g.reviews, clocks: g.clocks, inc: g.inc ?? null, opponent: bot.rating || null, outcome, how: g.ended ? g.ended.text : resultText(pos.result, pos.winner), accuracy, opening: pos.opening, tag, mode: g.mode, helped: Boolean(g.helped || aids.lines || assisted(g.help)) })
    if (tal) fileTal(g, outcome)
    patch(() => ({ saved: true }))
  }, [over, fresh, g, n, settled, title, human, pos, outcome, accuracy, tag, tal, patch, aids.lines])

  // --------------------------------------------------------------- your actions
  const back = () => {
    const keep = Math.max(g.start?.length || 0, n - (warn || pos?.turn !== human ? 1 : 2))
    setWarn(null); setThinking(false); setQueue(NONE); heard.current = keep
    tell('undo'); if (!warn) helped()
    patch((x) => ({ moves: x.moves.slice(0, keep), reviews: Object.fromEntries(Object.entries(x.reviews).filter(([k]) => Number(k) < keep)) }))
  }
  const playOn = () => { setWarn(null); setResume((r) => r + 1) }
  const resign = () => { setAsking(false); setWarn(null); setThinking(false); sound('end'); patch(() => ({ ended: { text: 'by resignation', winner: other(human) } })); setResume((r) => r + 1) }
  // looking back keeps the coach's space as tall as it was, so the list under it does not jump
  const slot = useRef(null), [tall, setTall] = useState(0)
  const go = (ply) => { if (view === null) setTall(slot.current?.offsetHeight || 0); setDraw(null); setView(ply >= n ? null : Math.max(0, ply)) }
  useEffect(() => {
    const k = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
      if (e.key === 'Escape' && queue.length) setQueue(NONE)
      const at = view ?? n, to = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: 0, ArrowDown: n }[e.key]
      if (to === undefined) return
      go(to); e.preventDefault()
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })

  const stage = useWheel((d) => go((view ?? n) + d))

  const canHint = (help.hints || lesson || tal) && fresh && view === null && pos.turn === human && !over && !warn
  const [scouted, setScouted] = useState(null)       // the best move found so far this turn
  useEffect(() => {
    if (!canHint) return undefined
    const ctl = new AbortController()
    scoutBest(gRef.current.moves, (b) => setScouted((x) => (x?.key === n && x.uci === b.uci ? x : { key: n, ...b })), ctl.signal).catch(() => {})
    return () => ctl.abort()
  }, [canHint, n])

  // the other kind of hint: a move that people of this rating often answer wrongly
  const [trap, setTrap] = useState(null)             // {key, found}, found is null when there is nothing worth trying
  const wantTrap = trap?.key === n && canHint, people = peerRating(bot)
  useEffect(() => {
    if (!wantTrap) return undefined
    const ctl = new AbortController()
    trapFor({ moves: gRef.current.moves, rating: people }, ctl.signal).then(async (found) => {
      const sans = found ? (await positionOf({ moves: [...gRef.current.moves, found.uci, ...(found.after || [])] }, ctl.signal)).san.slice(n) : null
      if (!ctl.signal.aborted) setTrap({ key: n, done: true, found: found && { ...found, sans } })
    }).catch(() => { if (!ctl.signal.aborted) setTrap({ key: n, done: true, found: null }) })
    return () => ctl.abort()
  }, [wantTrap, n, people])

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
      if (!r || badges.some((b) => b.square === r.uci.slice(2, 4)) || (i === ply - 2 && g.moves[ply - 1]?.slice(2, 4) === r.uci.slice(2, 4))) continue
      badges.push({ key: `${i}${r.uci}`, square: r.uci.slice(2, 4), label: r.label })
    }
  }
  const arrow = (uci, kind) => ({ startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), kind })
  const arrows = []
  const myTurn = fresh && live && pos.turn === human && !over && !warn
  const hinted = step > 1 && myTurn ? look?.lesson?.next?.[0]?.uci || (scouted?.key === n ? scouted.uci : null) : null
  if (hinted) arrows.push(arrow(hinted, 'best'))
  if (wantTrap && trap.found) arrows.push(arrow(trap.found.uci, 'trap'))
  if (draw?.move) arrows.push(arrow(draw.move, 'best'))
  const marks = useMemo(() => (draw?.square ? { [draw.square]: true } : undefined), [draw?.square])
  const faced = g.opening && n ? metAt(g.opening, pos?.fens[n - 1] || START_FEN) : {}
  const others = (g.options?.[n - 1] || []).filter((o) => o.uci !== g.moves[n - 1]).slice(0, 4).map((o) => ({ ...o, met: Boolean(faced[o.uci]) }))
  const learned = lesson ? coverage(g.opening) : null
  const canPremove = live && !over && !warn && pos && !myTurn
  const lost = captured(fen)
  const tip = myTurn ? guide(look, { foe, youLeft: rows.some((r) => r?.off_line) }) : null

  const helped = () => { if (!g.helped) patch(() => ({ helped: true })) }          // such a game says little about your own strength
  // one press shows the move; the arrow follows if a deeper look finds a better one
  const hint = () => { if (canHint) { if (step < 2) tell('hint'); setStep(2); helped() } }
  // against real people the book ends early: say so, and make a question of it
  const odd = (i) => lesson && g.people && live && !warn && rows[i] && rows[i].label !== 'book' ? rows[i] : null
  const slip = (i) => (BAD.includes(odd(i)?.label) ? odd(i) : null)
  const held = myTurn && step < 2 && !slip(n - 1) && slip(n - 3) && rows[n - 2]       // what you answered stays up to be read
  const astray = held ? slip(n - 3) : tip?.lesson ? null : odd(myTurn ? n - 1 : n - 2)
  const off = astray ? <Astray key={n} row={astray} answer={held || (myTurn ? null : rows[n - 1])} foe={foe} shown={step > 1 ? look : null} first={rows[n - 3]?.label === 'book' || n < 4} /> : null
  const whisper = tal && myTurn && look?.sacrifice?.verdict === 'sound'

  const person = (side) => (
    <Player side={side} who={side === human ? YOU : bot} lost={lost.lost[other(side)]} lead={side === 'white' ? lost.lead : -lost.lead}
      time={clock[2] ? time[side] : null} active={fresh && pos.turn === side && !over} thinking={thinking && side !== human} says={chatty && side !== human ? says : null} />
  )
  const ended = over && live && fresh
  // blindfold: what you can still see. Everything comes back when the game is over, or while you peek
  const blind = g.blind && !over ? g.blind : null, seenNow = blind === 'empty' ? 0 : blind === 'fade' ? Math.max(0, 1 - n / 20) : 1
  // the bar and the lines, if you asked for them. Never in a blindfold game: they would give the board away
  const bar = aids.bar && !g.blind, showLines = aids.lines && !g.blind
  const shownMoves = useMemo(() => g.moves.slice(0, ply), [g.moves, ply]), best = useLines(shownMoves, bar || showLines), level = useRef(20)
  if (best?.[0]) level.current = best[0].cp             // the bar waits at the last value while the next one is worked out
  else if (ended && pos.result) level.current = pos.winner ? (pos.winner === 'white' ? 100000 : -100000) : 0
  const heardSan = pos?.san[n - 1]
  useEffect(() => { if (!peek) return undefined; const off = () => setPeek(false); addEventListener('pointerup', off); addEventListener('blur', off); return () => { removeEventListener('pointerup', off); removeEventListener('blur', off) } }, [peek])
  const lure = wantTrap ? <Trap {...trap} rating={people} /> : null
  const say = error ? <p className="error">{error} <button className="text" onClick={() => setResume((r) => r + 1)}>Try again</button></p>
    : g.blind && !over && live ? <p>{n ? <>{yours(n - 1) ? 'You' : foe} played <b>{heardSan && fresh ? heardSan : '…'}</b>.</> : 'The pieces are set up as always.'} {myTurn && 'Your move.'}</p>
    : warn && live ? <div className="off-line" role="alert"><p><b>{warn.san}</b> leaves the {short(g.opening)}. The line goes <b>{warn.off_line.map((x) => x.san).join(' or ')}</b>.</p><div className="row"><button className="go" onClick={back} autoFocus>Try again</button><button onClick={playOn}>Play on</button></div></div>
      : lure ? lure : whisper ? <p className="whisper"><Icon name="flame" size={20} />Look at their king.</p>
        : held ? off : lesson && live && tip?.lesson ? <><p><b>{step > 1 ? `${tip.lesson.next[0].san}.` : 'Your move.'}</b> {step > 1 ? tip.lesson.note || tip.lesson.next[0].text : 'What does theory play here?'}</p>{others.length > 0 && !step && <Others list={others} foe={foe} />}</>
          : off ? off : lesson && live && myTurn && tip?.plan && step === 0 && !row?.off_line && rows[lastYours]?.label === 'book' ? <p>That was all the theory. Play on.</p>
            : coached && readRow ? <Comment row={readRow} onShow={isNotable(readRow.label) && readRow.best !== readRow.uci && !tal ? () => { setView(lastYours); setDraw({ move: readRow.best }) } : null} /> : null

  const sacs = tal && ended ? sacrificesOf(g) : null
  const how = g.ended ? g.ended.text : resultText(pos?.result, pos?.winner).replace(/^Checkmate.*/, 'by checkmate').replace(/^Draw(:| by)? /, (m) => (m.includes('by') ? 'by ' : '')).replace(/\.$/, '')

  return (
    <section className="stage play" ref={stage}>
      <Keys map={{ h: hint }} />
      {bar ? <EvalBar cp={level.current} orientation={orientation} label={formatScore(level.current)} /> : <span className="evalbar-gap" />}
      <div className="board-col">
        {person(other(orientation))}
        <div className={`board-box ${blind && !peek ? `blind ${blind}` : ''}`} style={blind ? { '--seen': seenNow } : undefined}>
          <Board fen={pos ? fen : undefined} fallen={ended && winner && !/time/.test(g.ended?.text || '') ? other(winner) : null} orientation={orientation} legal={myTurn ? pos.legal : NONE} turn={fen.split(' ')[1] === 'b' ? 'black' : 'white'} inCheck={blind !== 'empty' && Boolean(pos?.san[ply - 1]?.match(/[+#]/))}
            lastMove={blind === 'empty' && !peek ? undefined : g.moves[ply - 1]} canMove={(c) => myTurn && c === human[0]} onMove={(uci) => { setLook(null); setDraw(null); push(uci) }}
            arrows={arrows} marks={marks} badges={badges} premoveFor={canPremove ? human : null} queue={canPremove ? queue : NONE} onQueue={(q) => { if (q.length > queue.length) sound('move', 0.45); setQueue(q) }} />
          {ended && card && (
            <div className={`finish ${winner ? 'after' : ''}`} role="dialog" aria-label="Game over">
              <div className={`finish-head ${outcome}`}><h2>{outcome === 'win' ? 'You won!' : outcome === 'loss' ? `${foe} won` : 'Draw'}</h2><p>{how}</p><button className="icon-btn" aria-label="Close" onClick={() => setCard(false)}><Icon name="close" /></button></div>
              <div className="finish-body">
                <p className="finish-score">{tag === '1/2-1/2' ? '½ – ½' : tag.replace('-', ' – ')}</p>
                {sacs ? <TalLine s={sacs} /> : accuracy !== null && <p className="muted"><Count to={accuracy} />% accuracy</p>}
                <button className="go big" disabled={n < 2} onClick={() => onReview({ id: g.id, moves: g.moves, reviews: g.reviews, clocks: g.clocks, inc: g.inc ?? null, opponent: bot.rating || null, human, bot: title, tag, helped: g.helped || assisted(g.help) })}>Game review</button>
                <div className="finish-row"><button onClick={onAgain}>{lesson ? 'Again' : 'Rematch'}</button><button onClick={onNew}>New game</button></div>
              </div>
            </div>
          )}
        </div>
        {person(orientation)}
      </div>
      <aside className="side">
        <header className="side-head">
          <span className="opening">{pos?.opening || (tal ? 'Tal game' : n ? '' : 'New game')}</span>
          {learned?.known > 0 && <span className="muted small"><b>{learned.met}</b> of {learned.known} replies met</span>}
        </header>
        {(say || (!live && tall > 0)) && <div className="say-slot" ref={slot} style={live ? undefined : { minHeight: tall }}>{say && <div className="say" aria-live="polite">{say}</div>}</div>}
        {showLines && <Lines lines={best} ply={ply} />}
        <Moves sans={(pos?.san || []).slice(0, n)} reviews={coached ? rows : NONE} ply={ply} onPick={go} empty="" />
        {blind && <TypeMove fen={pos?.fen} legal={myTurn ? pos.legal : NONE} ready={myTurn} onMove={(uci) => { setLook(null); setDraw(null); push(uci) }}
          peeks={g.peeks || 0} onPeek={(on) => { setPeek(on); if (on && !peek) patch((x) => ({ peeks: (x.peeks || 0) + 1 })) }} />}
        <div className="steps">
          <button onClick={() => go(0)} disabled={ply === 0} aria-label="First move"><Icon name="first" size={20} /></button>
          <button onClick={() => go((view ?? n) - 1)} disabled={ply === 0} aria-label="Previous move"><Icon name="prev" size={20} /></button>
          <button onClick={() => go((view ?? n) + 1)} disabled={live} aria-label="Next move"><Icon name="next" size={20} /></button>
          <button onClick={() => go(n)} disabled={live} aria-label="Latest move"><Icon name="last" size={20} /></button>
        </div>
        {asking ? <div className="tools confirm"><span>Resign?</span><button className="danger" onClick={resign}>Yes</button><button onClick={() => setAsking(false)}>No</button></div>
          : ended ? <div className="tools confirm"><button className="go" onClick={() => onReview({ id: g.id, moves: g.moves, reviews: g.reviews, clocks: g.clocks, inc: g.inc ?? null, opponent: bot.rating || null, human, bot: title, tag, helped: g.helped || assisted(g.help) })}>Review</button><button onClick={onAgain}>{lesson ? 'Again' : 'Rematch'}</button><button onClick={onNew}>New</button></div>
            : (
              <div className="tools">
                <button onClick={() => (n < 2 + (g.start?.length || 0) ? onNew() : setAsking(true))}><Icon name="flag" size={20} /><span>{n < 2 + (g.start?.length || 0) ? 'Leave' : 'Resign'}</span></button>
                <button onClick={() => setFlip((f) => !f)}><Icon name="flip" size={20} /><span>Flip</span></button>
                {(help.undo || lesson || tal) && <button onClick={back} disabled={n <= (g.start?.length || 0) + (human === 'black' ? 1 : 0)}><Icon name="undo" size={20} /><span>Undo</span></button>}
                {(help.hints || lesson || tal) && <><button onClick={() => { setTrap(null); hint() }} disabled={!canHint || (step > 1 && !trap)} aria-label="Engine hint" title="The best move"><Icon name="hint" size={20} /><span>Engine</span></button>
                <button onClick={() => { setStep(0); setTrap({ key: n }); tell('hint'); helped() }} disabled={!canHint || wantTrap} aria-label="Tactical hint" title="The move people get wrong"><Icon name="flame" size={20} /><span>Tactical</span></button></>}
                {!g.blind && (help.hints || lesson || tal) && <button onClick={() => onAnalyse('play', g.moves, ply, orientation === 'black')}><Icon name="scope" size={20} /><span>Analyse</span></button>}
              </div>
            )}
      </aside>
    </section>
  )
}

/** The answer to the Trap button. */
function Trap({ done, found, rating }) {
  if (!done) return <p>Looking for a move they get wrong <span className="dots"><i /><i /><i /></span></p>
  if (!found) return <p>No tactical hint here.</p>
  const w = trapWords(found), [move, reply, next] = found.sans
  if (!w) return <p><b>{move}</b>, the same as the engine. There is no trap worth trying here.</p>
  return <div className="trap"><p><b>{move}</b>{found.after && <> {reply} <b>{next}</b></>}. {w.often} at {rating}{w.bad.length > 0 && <>, mostly with <b>{w.bad.join(' or ')}</b></>}.</p><p>{w.price}</p></div>
}
export const Count = ({ to }) => <b>{useCount(to)?.toFixed(0) ?? '–'}</b>
function TalLine({ s }) {
  return <ul className="tal-line"><li><b>{s.found.length}</b> found</li><li><b>{s.missed.length}</b> missed</li><li><b>{s.early.length}</b> too early</li></ul>
}
