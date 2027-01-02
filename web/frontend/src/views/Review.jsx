import { useEffect, useMemo, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import Explain from '../components/Explain'
import Icon from '../components/Icon'
import Lines from '../components/Lines'
import Report from '../components/Report'
import Moves from '../components/Moves'
import Sign from '../components/Sign'
import { glide } from '../lib/motion'
import { positionOf } from '../lib/api'
import { explainMove, judge } from '../lib/coach'
import { START_FEN, applyUci, formatScore } from '../lib/game'
import { useLines } from '../lib/lines'
import { momentsOf } from '../lib/moments'
import { LABEL, accuracyOf, toPgn, winChance } from '../lib/review'
import { keepReview } from '../lib/store'
import { soundFor } from '../lib/sound'
import Bring from './Bring'
import Moments from './Moments'
import { Count } from './Play'
import { useWheel } from '../lib/wheel'

/** given: {moves, reviews}. Reviews already made during the game are reused. */
export default function Review({ given, onBack, onAnalyse, onTrain, onPlay }) {
  const [game, setGame] = useState(given)
  if (game?.moves?.length) return <Reviewed key={game.moves.join('')} game={game} onAnalyse={onAnalyse} onTrain={onTrain} onPlay={onPlay} onClose={onBack} />
  return <Bring onGame={setGame} onBack={onBack} />
}

const NONE = []
const VERSION = 3            // reviews saved by an older coach are made again (engine/coach.py)
/** Your own line, tried out from move `from` of the game. Stockfish judges each move and shows what is best now. */
function useTry(moves, line) {
  const [sans, setSans] = useState(NONE), [rows, setRows] = useState({}), [error, setError] = useState('')
  const all = useMemo(() => (line ? [...moves.slice(0, line.from), ...line.moves] : null), [moves, line?.from, line?.moves])       // eslint-disable-line react-hooks/exhaustive-deps
  const at = line ? line.from + line.at : 0, from = line?.from
  useEffect(() => {
    if (!all) { setSans(NONE); return }
    const ctl = new AbortController()
    positionOf({ moves: all }, ctl.signal).then((p) => { setSans(p.san.slice(from)); soundFor(p.san.at(-1), Boolean(p.result)) }).catch(() => {})
    return () => ctl.abort()
  }, [all, from])
  useEffect(() => {
    setError('')
    if (!all) return undefined
    const ctl = new AbortController(), cur = all.slice(0, at), k = cur.join(' ')
    judge({ moves: cur, rating: 1500, ms: 300 }, ctl.signal).then((r) => { if (!ctl.signal.aborted) setRows((x) => ({ ...x, [k]: r })) })
      .catch((e) => { if (e.name !== 'AbortError' && !ctl.signal.aborted) setError(e.message) })
    return () => ctl.abort()
  }, [all, at])
  return { sans, error, row: all ? rows[all.slice(0, at).join(' ')] : null }
}

function Reviewed({ game, onClose, onAnalyse, onTrain, onPlay }) {
  const { moves } = game
  const [talking, setTalking] = useState(false)   // the coach is going through your mistakes
  const [rows, setRows] = useState(() => moves.map((_, i) => (game.reviews?.[i]?.v === VERSION ? game.reviews[i] : undefined)))
  const [pos, setPos] = useState(null)
  const [started, setStarted] = useState(game.at !== undefined)  // the report comes first, over the final position
  const [ply, setPly] = useState(game.at ?? moves.length)
  const [flip, setFlip] = useState(game.human === 'black')
  const [error, setError] = useState('')
  const [again, setAgain] = useState(0)
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const total = moves.length
  const [line, setLine] = useState(null)          // {from, moves, at}: moves you are trying instead of the game's; with `k` it is a line of the explanation
  const [why, setWhy] = useState(null)            // {key, ...}: the explanation of the move on the board
  const guide = line?.k !== undefined
  const [here, setHere] = useState(null)          // {key, legal}: what may be played on the board now
  const mine = useTry(moves, guide ? null : line), exploring = Boolean(line) && !guide
  const cur = useMemo(() => (line ? [...moves.slice(0, line.from), ...line.moves.slice(0, line.at)] : moves.slice(0, ply)), [moves, line, ply]), curKey = cur.join(' ')
  const lines = useLines(cur)
  const goTo = (p) => { setLine(null); setStarted(true); setPly(Math.max(0, Math.min(total, p))) }
  const begin = () => { quiet.current = false; glide(() => goTo(Math.min(1, total))) }
  const step = (d) => {
    if (!started) { if (d > 0) begin(); else goTo(total - 1); return }
    if (!line) goTo(ply + d)
    else if (line.at + d < 1) { if (guide) setLine(null); else goTo(line.from) }
    else setLine({ ...line, at: Math.min(line.moves.length, line.at + d) })
  }
  const tryMove = (uci) => {
    setStarted(true)
    if (line) setLine({ from: line.from, moves: line.moves[line.at] === uci ? line.moves : [...line.moves.slice(0, line.at), uci], at: line.at + 1 })
    else if (moves[ply] === uci) setPly(ply + 1)
    else setLine({ from: ply, moves: [uci], at: 1 })
  }

  useEffect(() => {
    const ctl = new AbortController()
    const run = async () => {
      setError('')
      if (exploring) return          // your own line comes first; the review carries on afterwards
      setPos(await positionOf({ moves }, ctl.signal))
      for (let i = 0; i < moves.length; i++) {
        if (rowsRef.current[i]) continue
        const r = await judge({ moves: moves.slice(0, i + 1), rating: 1500, ms: 200 }, ctl.signal)
        if (ctl.signal.aborted) return
        setRows((x) => { const y = [...x]; y[i] = r; return y })
      }
    }
    run().catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => ctl.abort()
  }, [moves, again, exploring])
  useEffect(() => {
    const ctl = new AbortController()
    positionOf({ moves: cur }, ctl.signal).then((p) => setHere({ key: curKey, legal: p.result ? NONE : p.legal })).catch(() => {})
    return () => ctl.abort()
  }, [cur, curKey])
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'Escape' && line) { if (guide) setLine(null); else goTo(line.from) }
      else return
      e.preventDefault()
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })

  const stage = useWheel(step)

  // why this move got its label; the next move is prepared while you read
  const told = why?.key === moves.slice(0, ply).join(' ') ? why : null
  useEffect(() => {
    if (!pos || !ply || exploring || !started) return undefined
    const ctl = new AbortController()
    const about = (n) => explainMove({ moves: moves.slice(0, n), here: pos.fens[n], check: /[+#]/.test(pos.san[n - 1]), over: n === total && Boolean(pos.result), tricky: rowsRef.current[n - 1]?.label === 'tricky' }, ctl.signal)
    const run = async () => {
      await new Promise((ok) => { setTimeout(ok, 160) })          // not for moves you only scroll past
      if (ctl.signal.aborted) return
      const w = await about(ply)
      if (ctl.signal.aborted) return
      setWhy({ key: moves.slice(0, ply).join(' '), ...w })
      setRows((x) => { const old = x[ply - 1]; if (!old || old.label === w.row.label || (['brilliant', 'great'].includes(old.label) && w.row.loss <= 3)) return x;     // on the line between two signs: keep the first
        const y = [...x]; y[ply - 1] = w.row; return y })
      if (ply < total) await about(ply + 1)
    }
    run().catch((e) => { if (e.name !== 'AbortError' && !ctl.signal.aborted) setWhy({ key: moves.slice(0, ply).join(' '), failed: true }) })
    return () => ctl.abort()
  }, [pos, ply, moves, total, exploring, started])
  // a move clicked in the engine lines: put it on the board, on top of what is there
  const follow = (pv, n) => setLine(line ? { from: line.from, moves: [...line.moves.slice(0, line.at), ...pv], at: line.at + n } : { from: ply, moves: pv, at: n })
  const show = (k, at) => setLine({ k, at, from: ply - told.lines[k].back, moves: told.lines[k].moves.map((m) => m.uci) })
  const shownSan = guide ? told?.lines[line.k]?.moves[line.at - 1]?.san : line ? null : pos?.san[ply - 1]
  const quiet = useRef(true), analyse = () => onAnalyse({ ...game, reviews: Object.fromEntries(rows.map((r, i) => [i, r]).filter(([, r]) => r)), at: ply }, line ? [...moves.slice(0, line.from), ...line.moves] : moves, cur.length, flip)
  useEffect(() => { if (quiet.current) { quiet.current = !pos; return } if (shownSan) soundFor(shownSan, shownSan.includes('#')) }, [curKey, shownSan, pos])

  const ready = rows.filter(Boolean).length
  const list = useMemo(() => (game.human && ready === total ? momentsOf(rows, game.human) : NONE), [rows, ready, total, game.human])
  // a game from the list keeps its review, so opening it again costs nothing
  useEffect(() => { if (game.id && ready === total && total) keepReview(game.id, rows, accuracyOf(rows, game.human === 'white')) }, [game.id, game.human, ready, total])      // eslint-disable-line react-hooks/exhaustive-deps
  const evals = useMemo(() => { const out = [20]; for (const r of rows) { if (!r) break; out.push(r.score_after) } return out }, [rows])
  const row = exploring ? mine.row : rows[ply - 1]
  const last = cur.at(-1), best = exploring ? lines?.[0]?.uci : null
  const fen = !pos ? undefined : line ? line.moves.slice(0, line.at).reduce(applyUci, pos.fens[line.from]) : pos.fens[ply]
  const san = guide ? shownSan : line ? mine.sans[line.at - 1] : pos?.san[ply - 1]
  const score = line ? lines?.[0]?.cp ?? mine.row?.score_after ?? evals[line.from] : evals[ply] ?? evals[evals.length - 1]
  const showArrow = row && row.best && row.best !== row.uci && row.label !== 'book'
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toPgn(pos.san, { white: 'White', black: 'Black' })], { type: 'application/x-chess-pgn' }))
    a.download = 'game.pgn'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  // the next move with this sign, after the one on the board
  const jump = (label, white) => {
    const all = rows.map((x, i) => (x?.label === label && x.white === white ? i + 1 : 0)).filter(Boolean)
    if (all.length) goTo((started && all.find((p) => p > ply)) || all[0])
  }
  const foe = game.bot || 'Opponent', names = game.human ? { [game.human]: 'You', [game.human === 'white' ? 'black' : 'white']: foe } : { white: 'White', black: 'Black' }
  const tag = game.tag || (pos?.winner ? (pos.winner === 'white' ? '1-0' : '0-1') : pos?.result ? '1/2-1/2' : null), won = tag && tag !== '*' ? (tag === '1/2-1/2' ? { white: '½', black: '½' } : { white: tag[0], black: tag[2] }) : null
  const curve = (at, pick, lit) => <EvalGraph evals={evals} total={total + 1} rows={rows} ply={at} onPick={pick} lit={lit} />
  const graph = curve(ply, goTo)
  const talk = () => glide(() => setTalking(true))
  const rating = Math.min(1900, Math.max(1100, game.opponent || 1500))
  if (talking && list.length) return <Moments game={game} pos={pos} rows={rows} list={list} rating={rating} graph={(i, pick) => curve(i + 1, pick, list)} onClose={() => glide(() => setTalking(false), -1)} onTrain={onTrain} onPlay={onPlay} />
  return (
      <section className="stage" ref={stage}>
        <EvalBar orientation={flip ? 'black' : 'white'} cp={score} label={formatScore(score ?? 0)} />
        <div className="board-col">
          <Board orientation={flip ? 'black' : 'white'} fen={fen} lastMove={last}
            legal={here?.key === curKey ? here.legal : NONE} turn={cur.length % 2 ? 'black' : 'white'} canMove={(c) => Boolean(fen) && c === (cur.length % 2 ? 'b' : 'w')} onMove={tryMove} inCheck={Boolean(san?.match(/[+#]/))}
            arrows={guide ? [] : line ? (best ? [{ startSquare: best.slice(0, 2), endSquare: best.slice(2, 4), kind: 'best' }] : []) : showArrow && started ? [{ startSquare: row.best.slice(0, 2), endSquare: row.best.slice(2, 4), kind: 'best' }] : []}
            badges={row && !guide && started ? [{ key: curKey, square: row.uci.slice(2, 4), label: row.label }] : []} />
          <div className="stepper">
            <button onClick={() => goTo(0)} aria-label="Start"><Icon name="first" /></button>
            <button onClick={() => step(-1)} aria-label="Previous move"><Icon name="prev" /></button>
            <span className="muted">{guide ? told?.lines[line.k]?.title : line ? 'Your line' : ply ? `Move ${Math.ceil(ply / 2)} of ${Math.ceil(total / 2)}` : 'Start'}</span>
            <button onClick={() => step(1)} aria-label="Next move"><Icon name="next" /></button>
            <button onClick={() => goTo(total)} aria-label="End"><Icon name="last" /></button>
          </div>
        </div>
        {!started ? (
          <aside className="side side-report"><Report helped={game.helped ? game.human : null} moves={moves} engine={game.human && !/^Maia /.test(game.bot || '') ? (game.human === 'white' ? 'black' : 'white') : null} rows={rows} fens={pos?.fens} names={names} result={won} ready={ready} total={total} graph={graph} onPick={jump} onStart={begin} mistakes={game.human ? list.length : null} onTalk={talk} />
            <div className="tools"><button onClick={onClose}><Icon name="prev" size={20} /><span>Games</span></button><button onClick={() => setFlip(!flip)}><Icon name="flip" size={20} /><span>Flip</span></button><button onClick={download} disabled={!pos}><Icon name="save" size={20} /><span>PGN</span></button></div></aside>
        ) : (
        <aside className="side">
          <div className="review-top">
            <div className="scores">
              {line ? <><div><b>{lines?.[0] ? formatScore(lines[0].cp) : '…'}</b><span className="muted small">{guide ? told?.lines[line.k]?.title : 'Your line'}</span></div><button className="back" onClick={() => (guide ? setLine(null) : goTo(line.from))}>Back to game</button></>
                : ['white', 'black'].map((s) => { const a = accuracyOf(rows, s === 'white'); return <div key={s}><span className={`swatch ${s}`} /><Count to={a} /><span className="muted small">{s === 'white' ? 'White' : 'Black'}</span></div> })}
            </div>
            {graph}
            <div className={`progress ${ready < total && !error ? '' : 'done'}`} role="progressbar" aria-label="Review" aria-valuenow={ready} aria-valuemax={total}><i style={{ transform: `scaleX(${ready / total})` }} /></div>
          </div>
          {(error || mine.error) && <p className="error">{error || mine.error} <button className="text" onClick={() => setAgain((a) => a + 1)}>Try again</button></p>}
          <Lines lines={lines} ply={cur.length} onPick={follow} />
          <div className="why-slot">{!row ? null : exploring ? <div className="say explain"><h2><span className="tag" style={{ '--sign': LABEL[row.label].color }}><Sign label={row.label} /></span>{row.san}<span>{LABEL[row.label].name}</span></h2><p>{row.text}</p></div>
            : <Explain key={ply} row={row} why={told?.points ? told : null} failed={told?.failed} ply={ply} shown={guide ? { k: line.k, at: line.at } : null} onShow={show} />}</div>
          <Moves sans={pos?.san || []} reviews={rows} ply={line ? -1 : ply} onPick={goTo} branch={exploring ? { from: line.from, sans: mine.sans.slice(0, line.moves.length), at: line.at, onPick: (at) => setLine({ ...line, at }) } : null} />
          <div className="tools"><button onClick={() => glide(() => { setLine(null); setPly(total); setStarted(false) }, -1)}><Icon name="list" size={20} /><span>Report</span></button><button onClick={() => setFlip(!flip)}><Icon name="flip" size={20} /><span>Flip</span></button><button onClick={analyse}><Icon name="scope" size={20} /><span>Analyse</span></button><button onClick={download} disabled={!pos}><Icon name="save" size={20} /><span>PGN</span></button></div>
        </aside>)}
      </section>
  )
}

/** The story of a game: White's winning chances, move by move. lit: move numbers to keep bright; the rest fade. */
export function EvalGraph({ evals, total, rows, ply, onPick, lit }) {
  const W = 1000, H = 160
  const x = (i) => (total > 1 ? (i / (total - 1)) * W : 0)
  const y = (cp) => H - (winChance(cp) / 100) * H
  const pts = evals.map((e, i) => `${x(i).toFixed(1)} ${y(e).toFixed(1)}`)
  return (
    <div className={`graph ${lit ? 'has-lit' : ''}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="White's winning chances through the game. Click to jump to a move."
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onPick(Math.round(((e.clientX - r.left) / r.width) * (total - 1))) }}>
        <path d={`M0 ${H} L${pts.join(' L')} L${x(evals.length - 1).toFixed(1)} ${H} Z`} className="g-white" />
        {pts.length > 1 && <path d={`M${pts.join(' L')}`} className="g-line" />}
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="g-mid" />
        <line x1={x(ply)} x2={x(ply)} y1="0" y2={H} className="g-cur" />
      </svg>
      {rows.map((r, i) => r && evals[i + 1] !== undefined && (lit ? lit.includes(i) : ['brilliant', 'great', 'tricky', 'brave', 'mistake', 'miss', 'blunder'].includes(r.label)) && (
        <i key={i} className={`g-dot ${lit && ply === i + 1 ? 'now' : ''}`} style={{ left: `${x(i + 1) / 10}%`, top: `${(y(evals[i + 1]) / H) * 100}%`, background: LABEL[r.label].color }} />))}
    </div>
  )
}
