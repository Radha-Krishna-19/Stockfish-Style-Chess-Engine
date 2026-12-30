import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import { AttackMeter, Prompt, Warning } from '../components/Coach'
import Icon from '../components/Icon'
import Moves, { Verdict } from '../components/Moves'
import OpeningPicker from '../components/OpeningPicker'
import OperaGame from '../components/OperaGame'
import { botMove, coachLook, coachReview, listBots, positionOf, zeroMove } from '../lib/api'
import { captured, formatScore, moveFor, resultText, START_FEN } from '../lib/game'
import { accuracyOf, isBad, isNotable, toPgn } from '../lib/review'
import { sound } from '../lib/sound'
import { coverage, metAt, read, recentOpenings, saveGame, saveMet, saveMistake, useStored, write } from '../lib/store'

const CLOCKS = [['none', 'No clock', 0, 0], ['1+0', '1 min', 60, 0], ['3+2', '3 | 2', 180, 2], ['5+0', '5 min', 300, 0], ['10+0', '10 min', 600, 0]]
const COACH = [
  ['full', 'Full', 'Asks you questions, reviews every move, and stops you before a blunder.'],
  ['quiet', 'Quiet', 'Reviews every move and gives hints when you ask. Never interrupts.'],
  ['off', 'Off', 'A serious game. No reviews, no hints, no evaluation.'],
]
const ZERO = { id: 'zero', name: 'Zero', blurb: 'Taught itself, from the rules alone, by playing itself more than 160,000 times.' }
const fmt = (s) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}` }
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const other = (side) => (side === 'white' ? 'black' : 'white')

export default function Play({ onReview }) {
  const [game, setGame] = useStored('game', null)
  const [bots, setBots] = useState([])
  useEffect(() => { listBots().then((b) => setBots([...b, ZERO])).catch(() => setBots([])) }, [])
  const start = (setup) => {
    const human = setup.human === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : setup.human
    const clock = CLOCKS.find((c) => c[0] === setup.clockId)
    write('clock', { white: clock[2], black: clock[2] })
    setGame({ id: Date.now(), bot: setup.bot, human, clockId: setup.clockId, coach: setup.coach, opening: setup.opening?.name || null, variations: setup.variations !== false, recent: recentOpenings(), moves: [], reviews: {}, options: {}, ended: null, saved: false })
  }
  const again = () => setGame((x) => ({ ...x, id: Date.now(), moves: [], reviews: {}, options: {}, ended: null, saved: false }))
  if (!game) return <Setup bots={bots} onStart={start} />
  return <Game key={game.id} g={game} setGame={setGame} bot={bots.find((b) => b.id === game.bot) || { id: game.bot, name: cap(game.bot) }} onReview={onReview} onNew={() => setGame(null)} onAgain={again} />
}

// ------------------------------------------------------------------- new game
function Setup({ bots, onStart }) {
  const [s, setS] = useStored('setup', { bot: 'otto', human: 'white', clockId: 'none', coach: 'full', opening: null })
  const [learning, setLearning] = useState(Boolean(s.opening))
  const set = (patch) => setS({ ...s, ...patch })
  const bot = bots.find((b) => b.id === s.bot)
  return (
    <section className="setup">
      <div className="setup-hero">
        <h1>Think it <em>through.</em></h1>
        <OperaGame />
      </div>
      <div className="setup-form">
        <div className="field"><span className="label" id="f-bot">Opponent</span>
          <div className="seg" role="group" aria-labelledby="f-bot">{(bots.length ? bots : [{ id: s.bot, name: cap(s.bot) }]).map((b) => <button key={b.id} aria-pressed={s.bot === b.id} onClick={() => set({ bot: b.id })}>{b.name}</button>)}</div>
          <p className="muted small">{bot?.blurb || ' '}</p>
        </div>
        <div className="field"><span className="label" id="f-op">Opening</span>
          <div className="seg" role="group" aria-labelledby="f-op">
            <button aria-pressed={!learning} onClick={() => { setLearning(false); set({ opening: null }) }}>Surprise me</button>
            <button aria-pressed={learning} onClick={() => { setLearning(true) }}>Learn one</button>
          </div>
          {learning ? <OpeningPicker value={s.opening} onPick={(o) => set({ opening: o, human: o.side, clockId: 'none', coach: s.coach === 'off' ? 'full' : s.coach })} />
            : <p className="muted small">The bot varies its openings and avoids the ones from your last few games.</p>}
        </div>
        {learning && (
          <div className="field"><span className="label" id="f-var">The opponent</span>
            <div className="seg" role="group" aria-labelledby="f-var">
              <button aria-pressed={s.variations !== false} onClick={() => set({ variations: true })}>Plays every variation</button>
              <button aria-pressed={s.variations === false} onClick={() => set({ variations: false })}>Follows the main line</button>
            </div>
            <p className="muted small">{s.variations === false ? 'Always goes into the opening, then varies.' : 'Like a real person: usually goes into the opening, sometimes avoids it. Replies you have not faced come first.'}</p>
          </div>
        )}
        <div className="field"><span className="label" id="f-side">You play</span>
          <div className="seg" role="group" aria-labelledby="f-side">{['white', 'black', 'random'].map((v) => <button key={v} aria-pressed={s.human === v} onClick={() => set({ human: v })}><span className={`swatch ${v}`} />{cap(v)}</button>)}</div>
        </div>
        <div className="field"><span className="label" id="f-coach">Coach</span>
          <div className="seg" role="group" aria-labelledby="f-coach">{COACH.map(([v, l]) => <button key={v} aria-pressed={s.coach === v} disabled={learning && v === 'off'} onClick={() => set({ coach: v })}>{l}</button>)}</div>
          <p className="muted small">{COACH.find((c) => c[0] === s.coach)[2]}</p>
        </div>
        <div className="field"><span className="label" id="f-clock">Clock</span>
          <div className="seg" role="group" aria-labelledby="f-clock">{CLOCKS.map(([v, l]) => <button key={v} aria-pressed={s.clockId === v} onClick={() => set({ clockId: v })}>{l}</button>)}</div>
        </div>
        <button className="cta big" disabled={learning && !s.opening} onClick={() => onStart(s)}>{learning ? (s.opening ? `Learn the ${s.opening.name.replace(/^.*: /, '')}` : 'Choose an opening') : 'Start game'}</button>
      </div>
    </section>
  )
}

// ----------------------------------------------------------------------- game
function Game({ g, setGame, bot, onReview, onNew, onAgain }) {
  const [pos, setPos] = useState(null)
  const [busy, setBusy] = useState(null)          // 'review' | 'bot' | null
  const [look, setLook] = useState(null)
  const [warn, setWarn] = useState(null)
  const [error, setError] = useState('')
  const [view, setView] = useState(null)          // null = live, else a ply to look back at
  const [draw, setDraw] = useState(null)          // what the coach is pointing at
  const [flip, setFlip] = useState(false)
  const [premove, setPremove] = useState(null)
  const [resume, setResume] = useState(0)
  const [asking, setAsking] = useState(null)      // 'resign' | 'new'
  const [time, setTime] = useState(() => read('clock', { white: 0, black: 0 }))
  const gRef = useRef(g), premoveRef = useRef(null), allowed = useRef(-1), heard = useRef(g.moves.length), lookRef = useRef(null), timeRef = useRef(time)
  gRef.current = g; premoveRef.current = premove; lookRef.current = look; timeRef.current = time

  const clock = CLOCKS.find((c) => c[0] === g.clockId)
  const n = g.moves.length
  const { human } = g
  const fresh = pos && pos.san.length === n       // the server's answer is about the current moves
  const over = Boolean(g.ended || (fresh && pos.result))
  const patch = useCallback((f) => setGame((x) => (x && x.id === g.id ? { ...x, ...f(x) } : x)), [g.id, setGame])
  const push = useCallback((uci, row, options) => patch((x) => ({ moves: [...x.moves, uci], reviews: row ? { ...x.reviews, [x.moves.length]: row } : x.reviews, options: options?.length ? { ...x.options, [x.moves.length]: options } : x.options })), [patch])

  // One step of the game: look up the position, review your move, then let the bot answer.
  useEffect(() => {
    const ctl = new AbortController(), { signal } = ctl
    const run = async () => {
      const cur = gRef.current, count = cur.moves.length
      setError(''); setLook(null); setDraw(null); setView(null)
      const p = await positionOf({ moves: cur.moves }, signal)
      setPos(p)
      if (heard.current < count) { const san = p.san[count - 1]; sound(p.result ? 'end' : san.includes('+') ? 'check' : san.includes('x') ? 'capture' : 'move') }
      heard.current = count
      const byYou = count > 0 && (count % 2 === 1) === (human === 'white')
      let judged = null
      if (count > 0 && cur.coach !== 'off' && !cur.reviews[count - 1] && !(cur.ended)) {
        if (byYou) setBusy('review')
        const row = await coachReview({ moves: cur.moves, opening: cur.opening || undefined, movetime_ms: byYou ? 700 : 300 }, signal)
        judged = row
        patch((x) => ({ reviews: { ...x.reviews, [count - 1]: row } }))
        if (byYou) {
          const before = p.fens[count - 1], sac = lookRef.current?.sacrifice
          if (isBad(row.label)) saveMistake({ fen: before, bad: row.san, best: row.best, bestSan: row.best_san, why: row.best_text, label: row.label, date: Date.now() })
          else if (sac?.verdict === 'sound' && sac.uci !== row.uci && row.loss > 2) saveMistake({ fen: before, bad: row.san, best: sac.uci, bestSan: sac.san, why: `${sac.san} was a sacrifice that works.`, label: 'sacrifice', date: Date.now() })
          if (!p.result && cur.coach === 'full' && (row.off_line || isBad(row.label)) && allowed.current !== count) { setWarn(row); setBusy(null); return }
        }
      }
      if (p.result || cur.ended) { setBusy(null); return }
      if (p.turn === human) {
        setBusy(null)
        const pre = premoveRef.current
        if (pre) { setPremove(null); const uci = moveFor(p.legal, pre.from, pre.to); if (uci) { push(uci); return } }
        if (cur.coach !== 'off') {
          const ask = { moves: cur.moves, opening: cur.opening || undefined }
          setLook(await coachLook(ask, signal))
          // Keep thinking while you do: a longer look catches what the quick one missed.
          setLook(await coachLook({ ...ask, movetime_ms: 3000 }, signal))
        }
        return
      }
      // a sacrifice that works gets a moment on the board before the answer comes
      if (byYou) setBusy(null)
      if (byYou && judged?.label === 'brilliant') await new Promise((ok) => { setTimeout(ok, 1500) })
      if (signal.aborted) return
      setBusy('bot')
      const began = Date.now()
      const left = clock[2] ? Math.max(100, Math.round(timeRef.current[p.turn] * 40)) : undefined
      const here = p.fens[count]
      const lesson = cur.opening ? { opening: cur.opening, variations: cur.variations !== false, met: metAt(cur.opening, here) } : {}
      const r = cur.bot === 'zero' ? await zeroMove({ moves: cur.moves, sims: 3200, vary: true, ...lesson }, signal)
        : await botMove({ moves: cur.moves, bot: cur.bot, recent: cur.recent, ...lesson, movetime_ms: left && Math.min(5000, left) }, signal)
      await new Promise((ok) => { setTimeout(ok, Math.max(0, 450 - (Date.now() - began))) })
      if (signal.aborted) return
      setBusy(null)
      const options = r.options || r.review?.options
      if (cur.opening) saveMet(cur.opening, here, options, r.move)
      push(r.move, cur.coach === 'off' ? null : r.review, options)
    }
    run().catch((e) => { if (e.name !== 'AbortError' && !signal.aborted) { setBusy(null); setError(e.message) } })
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.moves, resume])

  // Clocks. They start once both sides have moved, and stop while the coach is talking.
  const ticking = Boolean(clock[2] && fresh && !over && n >= 2 && !warn && busy !== 'review')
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
  useEffect(() => {
    if (!over || !fresh || g.saved || n < 2 || busy === 'review') return
    saveGame({ id: g.id, date: Date.now(), bot: bot.name, human, moves: g.moves, sans: pos.san, reviews: g.reviews, outcome, how: g.ended ? g.ended.text : resultText(pos.result, pos.winner), accuracy, opening: pos.opening, tag })
    patch(() => ({ saved: true }))
  }, [over, fresh, g, n, busy, bot.name, human, pos, outcome, accuracy, tag, patch])

  // --------------------------------------------------------------- your actions
  const back = () => {
    const drop = warn || busy === 'review' ? 1 : pos?.turn === human ? 2 : 1
    const keep = Math.max(0, n - drop)
    setWarn(null); setBusy(null); setPremove(null); heard.current = keep; allowed.current = -1
    patch((x) => ({ moves: x.moves.slice(0, keep), reviews: Object.fromEntries(Object.entries(x.reviews).filter(([k]) => Number(k) < keep)) }))
  }
  const keep = () => { allowed.current = n; setWarn(null); setResume((r) => r + 1) }
  const resign = () => { setAsking(null); setWarn(null); setBusy(null); patch(() => ({ ended: { text: `You resigned. ${cap(other(human))} wins.`, winner: other(human) } })); setResume((r) => r + 1) }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toPgn(pos.san, { white: human === 'white' ? 'You' : bot.name, black: human === 'black' ? 'You' : bot.name, result: tag, opening: pos.opening })], { type: 'application/x-chess-pgn' }))
    a.download = 'game.pgn'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const go = (ply) => { setDraw(null); setView(ply >= n ? null : Math.max(0, ply)) }
  useEffect(() => {
    const k = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
      const at = view ?? n
      if (e.key === 'ArrowLeft') go(at - 1)
      else if (e.key === 'ArrowRight') go(at + 1)
      else if (e.key === 'ArrowUp') go(0)
      else if (e.key === 'ArrowDown') go(n)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })

  // ------------------------------------------------------------------- drawing
  const live = view === null
  const ply = live ? Math.min(n, pos?.san.length ?? 0) : view
  const fen = pos ? pos.fens[ply] : START_FEN
  const orientation = flip ? other(human) : human
  const row = rows[ply - 1]
  const yours = (i) => (i % 2 === 0) === (human === 'white')
  const lastYours = live && n && !yours(n - 1) ? n - 2 : ply - 1      // the review worth reading: your latest move
  const readRow = rows[lastYours]
  const badges = []
  if (g.coach !== 'off') {
    for (const i of [ply - 1, live ? ply - 2 : -1]) {
      const r = rows[i]
      if (!r || badges.some((b) => b.square === r.uci.slice(2, 4)) || (i === ply - 2 && (!yours(i) || rows[ply - 1]?.uci.slice(2, 4) === r.uci.slice(2, 4)))) continue
      if (!isNotable(r.label)) continue
      badges.push({ key: `${i}${r.uci}`, square: r.uci.slice(2, 4), label: r.label })
    }
  }
  const arrow = (uci, color) => ({ startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color })
  const arrows = [], marks = {}
  if (draw?.move) arrows.push(arrow(draw.move, 'rgba(47,125,79,.9)'))
  if (draw?.threat) arrows.push(arrow(draw.threat, 'rgba(179,38,30,.85)'))
  if (draw?.square) marks[draw.square] = { boxShadow: 'inset 0 0 0 4px #2f7d4f' }
  const score = g.coach === 'off' ? null : row ? row.score_after : look && live ? look.score_cp : (rows.slice(0, ply).filter(Boolean).pop()?.score_after ?? 0)
  const faced = g.opening && n ? metAt(g.opening, pos?.fens[n - 1] || START_FEN) : {}
  const others = (g.options?.[n - 1] || []).filter((o) => o.uci !== g.moves[n - 1]).slice(0, 5).map((o) => ({ ...o, met: Boolean(faced[o.uci]) }))
  const learned = g.opening ? coverage(g.opening) : null
  const myTurn = fresh && live && pos.turn === human && !over && !busy && !warn
  const canPremove = live && !over && !warn && pos && !myTurn && (busy === 'bot' || busy === 'review')
  const lost = captured(fen)
  const top = other(orientation)
  const showBetter = readRow && readRow.best && readRow.best !== readRow.uci && !['book', 'best', 'excellent', 'brilliant'].includes(readRow.label)

  const person = (side) => (
    <Player side={side} name={side === human ? 'You' : bot.name} lost={lost.lost[other(side)]} lead={side === 'white' ? lost.lead : -lost.lead}
      time={clock[2] ? time[side] : null} active={fresh && pos.turn === side && !over} thinking={busy === 'bot' && side !== human} />
  )
  return (
    <section className={`stage play ${row?.label === 'brilliant' ? 'blaze' : ''}`}>
      {g.coach !== 'off' ? <EvalBar cp={score} orientation={orientation} label={formatScore(score)} /> : <span className="evalbar-gap" />}
      <div className="board-col">
        {person(top)}
        <Board id="play" fen={fen} orientation={orientation} legal={myTurn ? pos.legal : []} turn={fen.split(' ')[1] === 'b' ? 'black' : 'white'} inCheck={Boolean(pos?.san[ply - 1]?.match(/[+#]/))}
          lastMove={g.moves[ply - 1]} canMove={(c) => Boolean(myTurn) && c === human[0]} onMove={(uci) => { setLook(null); setDraw(null); push(uci) }}
          arrows={arrows} marks={marks} badges={badges} premoveFor={canPremove ? human : null} premove={live ? premove : null} onPremove={setPremove} />
        {person(orientation)}
      </div>
      <aside className="side">
        <header className="side-head">
          <span className="opening">{pos?.opening || (n ? 'Your own path' : 'Your move sets the opening')}</span>
          {learned?.known > 0 && <span className="muted small">Replies met <b>{learned.met}</b> of {learned.known}</span>}
          {!learned && accuracy !== null && rows.filter(Boolean).length >= 6 && <span className="muted small">Your accuracy <b>{accuracy.toFixed(0)}%</b></span>}
        </header>
        <div className="coach" aria-live="polite">
          {error ? <div><p className="error">{error}</p><button onClick={() => setResume((r) => r + 1)}>Try again</button></div>
            : asking ? (
              <div className="verdict"><p className="verdict-head"><b>{asking === 'resign' ? 'Resign this game?' : 'Leave this game?'}</b></p>
                {asking === 'new' && <p className="muted">It is not finished, so it will not be saved.</p>}
                <div className="row"><button className="danger" onClick={asking === 'resign' ? resign : onNew}>{asking === 'resign' ? 'Resign' : 'Leave'}</button><button onClick={() => setAsking(null)}>Keep playing</button></div></div>
            ) : warn && live ? <Warning row={warn} opening={g.opening} onBack={back} onKeep={keep} />
              : over && live && fresh ? (
                <div className={`outcome ${outcome}`}>
                  <h2>{g.ended ? g.ended.text : resultText(pos.result, pos.winner)}</h2>
                  <p className="muted">{Math.ceil(n / 2)} moves{accuracy !== null ? `, ${accuracy.toFixed(0)}% accuracy` : ''}. {outcome === 'win' ? 'Well played.' : outcome === 'loss' ? 'Look for the move where it turned.' : 'Nobody blinked.'}</p>
                  <div className="row"><button className="cta" disabled={n < 2} onClick={() => onReview({ moves: g.moves, reviews: g.reviews })}>Review the game</button>{g.opening && <button onClick={onAgain}>Another variation</button>}<button onClick={onNew}>New game</button></div>
                </div>
              ) : (
                <>
                  {busy === 'review' && live && <p className="muted thinking">Checking your move<span className="dots"><i /><i /><i /></span></p>}
                  {readRow && !(busy === 'review' && live) && (
                    <Verdict row={readRow} brief={live}>
                      {showBetter && isNotable(readRow.label) && <p className="better"><span>{readRow.best_text}</span><button className="text" onClick={() => { setView(lastYours); setDraw({ move: readRow.best }) }}>Show me</button></p>}
                    </Verdict>
                  )}
                  {!live ? <button onClick={() => go(n)}>Back to the game</button>
                    : g.coach === 'off' ? <p className="muted">{busy === 'bot' ? `${bot.name} is thinking.` : myTurn ? 'Your move.' : ''}</p>
                      : busy === 'bot' ? <p className="muted waiting">{bot.name} is thinking. {premove ? 'Your next move is queued.' : 'You can queue your next move now.'}</p>
                        : myTurn && <Prompt key={n} look={look} full={g.coach === 'full'} onShow={setDraw} foe={cap(other(human))} others={others} youLeft={rows.some((r) => r?.off_line)} onAgain={onAgain} />}
                </>
              )}
        </div>
        {look && live && !over && !warn && g.coach === 'full' && <AttackMeter attack={look.attack} foe={other(human)} />}
        <Moves sans={(pos?.san || []).slice(0, n)} reviews={rows} ply={ply} onPick={go} compact empty="Your moves will be written here. Click one to look back." />
        <div className="toolbar">
          <button onClick={() => go((view ?? n) - 1)} disabled={ply === 0} aria-label="Previous move" title="Previous move (←)"><Icon name="prev" /></button>
          <button onClick={() => go((view ?? n) + 1)} disabled={live} aria-label="Next move" title="Next move (→)"><Icon name="next" /></button>
          <button onClick={back} disabled={over || n === 0 || (n === 1 && human === 'black')} title="Take back your move"><Icon name="undo" /><span>Take back</span></button>
          <button onClick={() => setFlip((f) => !f)} aria-label="Flip the board" title="Flip the board"><Icon name="flip" /></button>
          <button onClick={download} disabled={!n || !fresh} aria-label="Download the game (PGN)" title="Download the game (PGN)"><Icon name="save" /></button>
          <button onClick={() => (over || !n ? onNew() : setAsking('new'))} aria-label="New game" title="New game"><Icon name="plus" /></button>
          <button className="resign" onClick={() => setAsking('resign')} disabled={over || !n} title="Resign"><Icon name="flag" /><span>Resign</span></button>
        </div>
      </aside>
    </section>
  )
}

const GLYPH = { q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
function Player({ side, name, lost, lead, time, active, thinking }) {
  return (
    <div className={`player ${active ? 'on' : ''}`}>
      <span className={`swatch ${side}`} /><b>{name}</b>
      <span className="lost" aria-label={lost.length ? `Captured ${lost.length} pieces` : undefined}>{lost.map((p, i) => <i key={i} className={p === lost[i - 1] ? 'same' : ''}>{GLYPH[p]}</i>)}{lead > 0 && <em>+{lead}</em>}</span>
      {thinking && <span className="dots" aria-label="thinking"><i /><i /><i /></span>}
      {time !== null && <span className={`clock ${active ? 'run' : ''} ${time < 20 ? 'low' : ''}`}>{fmt(time)}</span>}
    </div>
  )
}
