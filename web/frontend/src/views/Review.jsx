import { useEffect, useMemo, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import Icon from '../components/Icon'
import Moves, { Comment } from '../components/Moves'
import Sign from '../components/Sign'
import { positionOf, sanToUci } from '../lib/api'
import { judge } from '../lib/coach'
import { START_FEN, formatScore } from '../lib/game'
import { LABEL, LABELS, accuracyOf, countLabels, sansFromPgn, toPgn, winChance } from '../lib/review'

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

function Reviewed({ game, onClose }) {
  const { moves } = game
  const [rows, setRows] = useState(() => moves.map((_, i) => game.reviews?.[i]))
  const [pos, setPos] = useState(null)
  const [ply, setPly] = useState(0)
  const [flip, setFlip] = useState(game.human === 'black')
  const [error, setError] = useState('')
  const [again, setAgain] = useState(0)
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const total = moves.length

  useEffect(() => {
    const ctl = new AbortController()
    const run = async () => {
      setError('')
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
  }, [moves, again])
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'ArrowRight') setPly((p) => Math.min(total, p + 1))
      else if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1))
      else return
      e.preventDefault()
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [total])

  const ready = rows.filter(Boolean).length
  const evals = useMemo(() => { const out = [20]; for (const r of rows) { if (!r) break; out.push(r.score_after) } return out }, [rows])
  const counts = { white: countLabels(rows, true), black: countLabels(rows, false) }
  const row = rows[ply - 1]
  const showArrow = row && row.best && row.best !== row.uci && row.label !== 'book'
  const next = (keys) => { for (let k = 1; k <= total; k++) { const i = (ply + k - 1) % total; if (rows[i] && keys.includes(rows[i].label)) { setPly(i + 1); return } } }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toPgn(pos.san, { white: 'White', black: 'Black' })], { type: 'application/x-chess-pgn' }))
    a.download = 'game.pgn'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const turning = rows.some((r) => r && ['mistake', 'miss', 'blunder'].includes(r.label))

  return (
    <>
      <section className="stage">
        <EvalBar orientation={flip ? 'black' : 'white'} cp={evals[ply] ?? evals[evals.length - 1]} label={formatScore(evals[ply] ?? evals[evals.length - 1])} />
        <div className="board-col">
          <Board orientation={flip ? 'black' : 'white'} fen={pos ? pos.fens[ply] : undefined} lastMove={moves[ply - 1]}
            arrows={showArrow ? [{ startSquare: row.best.slice(0, 2), endSquare: row.best.slice(2, 4), kind: 'green' }] : []}
            badges={row ? [{ key: ply, square: row.uci.slice(2, 4), label: row.label }] : []} />
          <div className="stepper">
            <button onClick={() => setPly(0)} aria-label="Start"><Icon name="first" /></button>
            <button onClick={() => setPly((p) => Math.max(0, p - 1))} aria-label="Previous move"><Icon name="prev" /></button>
            <span className="muted">{ply ? `Move ${Math.ceil(ply / 2)} of ${Math.ceil(total / 2)}` : 'Start'}</span>
            <button onClick={() => setPly((p) => Math.min(total, p + 1))} aria-label="Next move"><Icon name="next" /></button>
            <button onClick={() => setPly(total)} aria-label="End"><Icon name="last" /></button>
          </div>
        </div>
        <aside className="side">
          <div className="scores">
            {['white', 'black'].map((s) => { const a = accuracyOf(rows, s === 'white'); return <div key={s}><span className={`swatch ${s}`} /><b>{a === null ? '–' : a.toFixed(0)}</b><span className="muted small">{s === 'white' ? 'White' : 'Black'}</span></div> })}
          </div>
          <EvalGraph evals={evals} total={total + 1} rows={rows} ply={ply} onPick={setPly} />
          {error && <p className="error">{error} <button className="text" onClick={() => setAgain((a) => a + 1)}>Try again</button></p>}
          {ready < total && !error && <div className="progress-line"><span className="muted small">Reviewing move {Math.ceil((ready + 1) / 2)} of {Math.ceil(total / 2)}</span><div className="progress"><i style={{ transform: `scaleX(${ready / total})` }} /></div></div>}
          {row && <div className="say"><Comment row={row}>{showArrow && <span className="muted"> Best was <b>{row.best_san}</b>.</span>}</Comment></div>}
          {turning && <div className="row"><button onClick={() => next(['mistake', 'miss', 'blunder'])}>Next mistake</button>{rows.some((r) => r && ['brilliant', 'brave'].includes(r.label)) && <button onClick={() => next(['brilliant', 'brave'])}>Next sacrifice</button>}</div>}
          <Moves sans={pos?.san || []} reviews={rows} ply={ply} onPick={setPly} />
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
