import { useEffect, useMemo, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import Explain from '../components/Explain'
import Icon from '../components/Icon'
import Moves from '../components/Moves'
import Sign from '../components/Sign'
import { positionOf, sanToUci } from '../lib/api'
import { explainMove, judge, think } from '../lib/coach'
import { START_FEN, applyUci, formatScore } from '../lib/game'
import { LABEL, LABELS, accuracyOf, countLabels, sansFromPgn, toPgn, winChance } from '../lib/review'
import { soundFor } from '../lib/sound'
import { Count } from './Play'
import { useWheel } from '../lib/wheel'

/** given: {moves, reviews}. Reviews already made during the game are reused. */
export default function Review({ given, onBack }) {
  const [game, setGame] = useState(given)
  const [pgn, setPgn] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const load = async () => {
    setError(''); setLoading(true)
    try { const r = await sanToUci(sansFromPgn(pgn)); if (!r.moves.length) throw new Error('There are no moves in that text.'); setGame({ moves: r.moves, reviews: {} }) } catch (e) { setError(e.message) } finally { setLoading(false) }
  }
  if (game?.moves?.length) return <Reviewed key={game.moves.join('')} game={game} onClose={() => { setGame(null); setPgn('') }} />
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={START_FEN} /></div>
      <aside className="side setup">
        <div className="panel-title"><button className="icon-btn" aria-label="Back to games" onClick={onBack}><Icon name="prev" /></button><h1>Review a game</h1></div>
        <div className="paste"><label className="muted" htmlFor="pgn">Paste the moves (PGN)</label>
          <textarea id="pgn" className="pgn" value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder="1. e4 e5 2. Nf3 Nc6 …" />
          {error && <p className="error">{error}</p>}</div>
        <div className="solve-foot"><button className="go big" onClick={load} disabled={!pgn.trim() || loading}>{loading ? 'Reading…' : 'Review'}</button></div>
      </aside>
    </section>
  )
}

const NONE = []
const VERSION = 2            // reviews saved by an older coach are made again (engine/coach.py)
/** Your own line, tried out from move `from` of the game. Stockfish judges each move and shows what is best now. */
function useTry(moves, line) {
  const [sans, setSans] = useState(NONE), [rows, setRows] = useState({}), [an, setAn] = useState(null), [error, setError] = useState('')
  const all = useMemo(() => (line ? [...moves.slice(0, line.from), ...line.moves] : null), [moves, line?.from, line?.moves])       // eslint-disable-line react-hooks/exhaustive-deps
  const at = line ? line.from + line.at : 0, from = line?.from
  useEffect(() => {
    if (!all) { setSans(NONE); return }
    const ctl = new AbortController()
    positionOf({ moves: all }, ctl.signal).then((p) => { setSans(p.san.slice(from)); soundFor(p.san.at(-1), Boolean(p.result)) }).catch(() => {})
    return () => ctl.abort()
  }, [all, from])
  useEffect(() => {
    setAn(null); setError('')
    if (!all) return
    const ctl = new AbortController(), { signal } = ctl, cur = all.slice(0, at), sign = at % 2 ? -1 : 1, k = cur.join(' ')
    const show = async (t) => {
      const lines = t.lines.filter((l, i) => t.lines.findIndex((x) => x.uci === l.uci) === i)      // a search cut short can name a move twice
      const said = await Promise.all(lines.map((l) => positionOf({ moves: [...cur, ...l.pv.slice(0, 8)] }, signal).then((p) => ({ uci: l.uci, cp: sign * l.score, text: p.san.slice(at).join(' ') }))))
      if (!signal.aborted) setAn({ cp: said[0]?.cp, best: said[0]?.uci, said })
    }
    const run = async () => {
      const t = await think({ moves: cur, ms: 450, lines: 3, signal })
      if (t.lines.length) await show(t)
      const r = await judge({ moves: cur, rating: 1500, ms: 200 }, signal)
      if (!signal.aborted) setRows((x) => ({ ...x, [k]: r }))
      if (t.lines.length) await show(await think({ moves: cur, ms: 2500, lines: 3, signal }))
    }
    run().catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => ctl.abort()
  }, [all, at])
  return { sans, an, error, row: all ? rows[all.slice(0, at).join(' ')] : null }
}

function Reviewed({ game, onClose }) {
  const { moves } = game
  const [rows, setRows] = useState(() => moves.map((_, i) => (game.reviews?.[i]?.v === VERSION ? game.reviews[i] : undefined)))
  const [pos, setPos] = useState(null)
  const [ply, setPly] = useState(0)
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
  const goTo = (p) => { setLine(null); setPly(Math.max(0, Math.min(total, p))) }
  const step = (d) => {
    if (!line) goTo(ply + d)
    else if (line.at + d < 1) { if (guide) setLine(null); else goTo(line.from) }
    else setLine({ ...line, at: Math.min(line.moves.length, line.at + d) })
  }
  const tryMove = (uci) => {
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
    if (!pos || !ply || exploring) return undefined
    const ctl = new AbortController()
    const about = (n) => explainMove({ moves: moves.slice(0, n), here: pos.fens[n], check: /[+#]/.test(pos.san[n - 1]), over: n === total && Boolean(pos.result) }, ctl.signal)
    const run = async () => {
      await new Promise((ok) => { setTimeout(ok, 160) })          // not for moves you only scroll past
      if (ctl.signal.aborted) return
      const w = await about(ply)
      if (ctl.signal.aborted) return
      setWhy({ key: moves.slice(0, ply).join(' '), ...w })
      setRows((x) => { if (!x[ply - 1] || x[ply - 1].label === w.row.label) return x; const y = [...x]; y[ply - 1] = w.row; return y })
      if (ply < total) await about(ply + 1)
    }
    run().catch((e) => { if (e.name !== 'AbortError' && !ctl.signal.aborted) setWhy({ key: moves.slice(0, ply).join(' '), failed: true }) })
    return () => ctl.abort()
  }, [pos, ply, moves, total, exploring])
  const show = (k, at) => setLine({ k, at, from: ply - told.lines[k].back, moves: told.lines[k].moves.map((m) => m.uci) })
  const shownSan = guide ? told?.lines[line.k]?.moves[line.at - 1]?.san : line ? null : pos?.san[ply - 1]
  const quiet = useRef(true)
  useEffect(() => { if (quiet.current) { quiet.current = !pos; return } if (shownSan) soundFor(shownSan, shownSan.includes('#')) }, [curKey, shownSan, pos])

  const ready = rows.filter(Boolean).length
  const evals = useMemo(() => { const out = [20]; for (const r of rows) { if (!r) break; out.push(r.score_after) } return out }, [rows])
  const counts = { white: countLabels(rows, true), black: countLabels(rows, false) }
  const row = exploring ? mine.row : rows[ply - 1]
  const last = cur.at(-1), best = exploring ? mine.an?.best : null
  const fen = !pos ? undefined : line ? line.moves.slice(0, line.at).reduce(applyUci, pos.fens[line.from]) : pos.fens[ply]
  const san = guide ? shownSan : line ? mine.sans[line.at - 1] : pos?.san[ply - 1]
  const score = guide ? told?.lines[line.k]?.score : line ? mine.an?.cp ?? mine.row?.score_after ?? evals[line.from] : evals[ply] ?? evals[evals.length - 1]
  const showArrow = row && row.best && row.best !== row.uci && row.label !== 'book'
  const next = (keys) => { for (let k = 1; k <= total; k++) { const i = (ply + k - 1) % total; if (rows[i] && keys.includes(rows[i].label)) { goTo(i + 1); return } } }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toPgn(pos.san, { white: 'White', black: 'Black' })], { type: 'application/x-chess-pgn' }))
    a.download = 'game.pgn'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const turning = rows.some((r) => r && ['mistake', 'miss', 'blunder'].includes(r.label))

  return (
    <>
      <section className="stage" ref={stage}>
        <EvalBar orientation={flip ? 'black' : 'white'} cp={score} label={formatScore(score ?? 0)} />
        <div className="board-col">
          <Board orientation={flip ? 'black' : 'white'} fen={fen} lastMove={last}
            legal={here?.key === curKey ? here.legal : NONE} turn={cur.length % 2 ? 'black' : 'white'} canMove={(c) => Boolean(fen) && c === (cur.length % 2 ? 'b' : 'w')} onMove={tryMove} inCheck={Boolean(san?.match(/[+#]/))}
            arrows={guide ? [] : line ? (best ? [{ startSquare: best.slice(0, 2), endSquare: best.slice(2, 4), kind: 'best' }] : []) : showArrow ? [{ startSquare: row.best.slice(0, 2), endSquare: row.best.slice(2, 4), kind: 'best' }] : []}
            badges={row && !guide ? [{ key: curKey, square: row.uci.slice(2, 4), label: row.label }] : []} />
          <div className="stepper">
            <button onClick={() => goTo(0)} aria-label="Start"><Icon name="first" /></button>
            <button onClick={() => step(-1)} aria-label="Previous move"><Icon name="prev" /></button>
            <span className="muted">{guide ? told?.lines[line.k]?.title : line ? 'Your line' : ply ? `Move ${Math.ceil(ply / 2)} of ${Math.ceil(total / 2)}` : 'Start'}</span>
            <button onClick={() => step(1)} aria-label="Next move"><Icon name="next" /></button>
            <button onClick={() => goTo(total)} aria-label="End"><Icon name="last" /></button>
          </div>
        </div>
        <aside className="side">
          <div className="review-top">
            {exploring ? (
              <div className="trying">
                <header><b>{mine.an ? formatScore(mine.an.cp) : '…'}</b><span className="muted">Your line</span><button onClick={() => goTo(line.from)}>Back to game</button></header>
                <ul className="lines">{mine.an?.said.map((l) => <li key={l.uci}><button onClick={() => tryMove(l.uci)} title="Play this move"><b>{formatScore(l.cp)}</b><span>{l.text}</span></button></li>)}</ul>
              </div>
            ) : (
              <>
                <div className="scores">
                  {['white', 'black'].map((s) => { const a = accuracyOf(rows, s === 'white'); return <div key={s}><span className={`swatch ${s}`} /><Count to={a} /><span className="muted small">{s === 'white' ? 'White' : 'Black'}</span></div> })}
                </div>
                <EvalGraph evals={evals} total={total + 1} rows={rows} ply={ply} onPick={goTo} />
              </>
            )}
            <div className={`progress ${ready < total && !error ? '' : 'done'}`} role="progressbar" aria-label="Review" aria-valuenow={ready} aria-valuemax={total}><i style={{ transform: `scaleX(${ready / total})` }} /></div>
          </div>
          {(error || mine.error) && <p className="error">{error || mine.error} <button className="text" onClick={() => setAgain((a) => a + 1)}>Try again</button></p>}
          <div className="why-slot">{!row ? null : exploring ? <div className="say explain"><h2><span className="tag" style={{ '--sign': LABEL[row.label].color }}><Sign label={row.label} /></span>{row.san}<span>{LABEL[row.label].name}</span></h2><p>{row.text}</p></div>
            : <Explain key={ply} row={row} why={told?.points ? told : null} failed={told?.failed} ply={ply} shown={guide ? { k: line.k, at: line.at } : null} onShow={show} />}</div>
          <div className="row"><button disabled={!turning} onClick={() => next(['mistake', 'miss', 'blunder'])}>Next mistake</button><button disabled={!rows.some((r) => r && ['brilliant', 'brave'].includes(r.label))} onClick={() => next(['brilliant', 'brave'])}>Next sacrifice</button></div>
          <Moves sans={pos?.san || []} reviews={rows} ply={line ? -1 : ply} onPick={goTo} branch={exploring ? { from: line.from, sans: mine.sans.slice(0, line.moves.length), at: line.at, onPick: (at) => setLine({ ...line, at }) } : null} />
          <div className="tools"><button onClick={onClose}><Icon name="plus" size={20} /><span>Another</span></button><button onClick={() => setFlip(!flip)}><Icon name="flip" size={20} /><span>Flip</span></button><button onClick={download} disabled={!pos}><Icon name="save" size={20} /><span>PGN</span></button></div>
        </aside>
      </section>
      <details className="page fold">
        <summary>All the numbers</summary>
        <table className="ledger">
          <thead><tr><th scope="col">Kind of move</th><th scope="col">White</th><th scope="col">Black</th></tr></thead>
          <tbody>{LABELS.map((l) => (
            <tr key={l.key}><th scope="row"><span className="tag" style={{ '--sign': l.color }}><Sign label={l.key} /></span>{l.name}</th><td>{counts.white[l.key] || '–'}</td><td>{counts.black[l.key] || '–'}</td></tr>))}</tbody>
        </table>
      </details>
    </>
  )
}

function EvalGraph({ evals, total, rows, ply, onPick }) {
  const W = 1000, H = 160
  const x = (i) => (total > 1 ? (i / (total - 1)) * W : 0)
  const y = (cp) => H - (winChance(cp) / 100) * H
  const pts = evals.map((e, i) => `${x(i).toFixed(1)} ${y(e).toFixed(1)}`)
  return (
    <div className="graph">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="White's winning chances through the game. Click to jump to a move."
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onPick(Math.round(((e.clientX - r.left) / r.width) * (total - 1))) }}>
        <path d={`M0 ${H} L${pts.join(' L')} L${x(evals.length - 1).toFixed(1)} ${H} Z`} className="g-white" />
        {pts.length > 1 && <path d={`M${pts.join(' L')}`} className="g-line" />}
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="g-mid" />
        <line x1={x(ply)} x2={x(ply)} y1="0" y2={H} className="g-cur" />
      </svg>
      {rows.map((r, i) => r && evals[i + 1] !== undefined && ['brilliant', 'great', 'brave', 'mistake', 'miss', 'blunder'].includes(r.label) && (
        <i key={i} className="g-dot" style={{ left: `${x(i + 1) / 10}%`, top: `${(y(evals[i + 1]) / H) * 100}%`, background: LABEL[r.label].color }} />))}
    </div>
  )
}
