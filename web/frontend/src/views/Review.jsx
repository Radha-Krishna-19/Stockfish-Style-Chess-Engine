import { useEffect, useMemo, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import { analyse, positionOf, sanToUci } from '../lib/api'
import Icon from '../components/Icon'
import { formatScore } from '../lib/game'
import { LABELS, reviewGame, sansFromPgn, winChance } from '../lib/review'

const ICON = { best: '★', excellent: '!', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' }

export default function Review({ moves: given }) {
  const [moves, setMoves] = useState(given || [])
  const [pgn, setPgn] = useState('')
  const [evals, setEvals] = useState([])
  const [sans, setSans] = useState([])
  const [fens, setFens] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ply, setPly] = useState(0)          // position shown: after `ply` moves
  const stop = useRef(false)

  const run = async (mv) => {
    setError(''); setBusy(true); setEvals([]); setPly(0); stop.current = false
    try {
      const fs = [], ev = []
      for (let i = 0; i <= mv.length; i++) {
        if (stop.current) break
        const [p, a] = await Promise.all([positionOf({ moves: mv.slice(0, i) }), analyse({ moves: mv.slice(0, i), movetime_ms: 320 })])
        fs.push(p.fen); ev.push(a)
        if (i === mv.length) setSans(p.san)
        setFens([...fs]); setEvals([...ev])
      }
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { if (given?.length) { setMoves(given); run(given) } }, [given]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { stop.current = true }, [])

  const load = async () => {
    setError('')
    try { const r = await sanToUci(sansFromPgn(pgn)); setMoves(r.moves); run(r.moves) } catch (e) { setError(e.message) }
  }

  const done = evals.length === moves.length + 1 && moves.length > 0
  const rev = useMemo(() => (done ? reviewGame(moves, evals) : null), [done, moves, evals])
  useEffect(() => {
    const k = (e) => {
      if (!done) return
      if (e.key === 'ArrowRight') setPly((p) => Math.min(moves.length, p + 1))
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1))
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [done, moves.length])

  if (!moves.length) {
    return (
      <section className="setup">
        <div className="setup-card wide">
          <h2>Game Review</h2>
          <p className="muted">Finish a game on the Play page and press <b>Review this game</b>, or paste any game in PGN. The engine checks every move and tells you which were best, and where the game turned.</p>
          <textarea className="pgn" value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 …" aria-label="PGN" />
          {error && <p className="status bad">{error}</p>}
          <button className="cta" onClick={load} disabled={!pgn.trim()}>Review</button>
        </div>
      </section>
    )
  }

  if (!done) {
    const pct = Math.round((evals.length / (moves.length + 1)) * 100)
    return (
      <section className="setup">
        <div className="setup-card">
          <h2>Reviewing your game</h2>
          <p className="muted">The engine is checking position {evals.length} of {moves.length + 1}. About a third of a second each.</p>
          <div className="progress"><i style={{ width: `${pct}%` }} /></div>
          <EvalGraph evals={evals} total={moves.length + 1} rows={[]} ply={-1} />
          {error && <p className="status bad">{error}</p>}
        </div>
      </section>
    )
  }

  const row = ply > 0 ? rev.rows[ply - 1] : null
  const ev = evals[ply]
  const arrows = []
  if (row && row.label.key !== 'best' && row.best) arrows.push({ startSquare: row.best.slice(0, 2), endSquare: row.best.slice(2, 4), color: 'rgba(47,125,79,.85)' })
  const marks = row ? { [row.uci.slice(2, 4)]: { background: `${row.label.color}66` } } : {}
  const side = (w) => (w ? 'White' : 'Black')

  return (
    <section className="review">
      <div className="review-top">
        {['white', 'black'].map((s) => (
          <div className="acc" key={s}>
            <span className={`swatch ${s}`} /><span className="muted">{s === 'white' ? 'White' : 'Black'} accuracy</span>
            <b>{rev.accuracy[s] == null ? '—' : <CountUp to={rev.accuracy[s]} />}</b>
          </div>
        ))}
        <table className="counts">
          <thead><tr><th /><th>White</th><th>Black</th></tr></thead>
          <tbody>{LABELS.map((l) => (
            <tr key={l.key}><td><span className="tag" style={{ background: l.color }}>{ICON[l.key]}</span>{l.name}</td><td>{rev.counts.white[l.key]}</td><td>{rev.counts.black[l.key]}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <EvalGraph evals={evals} total={evals.length} rows={rev.rows} ply={ply} onPick={setPly} />
      <div className="stage">
        <EvalBar cp={ev.score_cp} label={formatScore(ev.score_cp)} />
        <div className="board-col">
          <div className="board-frame">
            <Board id="review" fen={fens[ply]} lastMove={row?.uci} arrows={arrows} marks={marks}
              badge={row ? { square: row.uci.slice(2, 4), color: row.label.color, icon: ICON[row.label.key], key: ply } : null} />
          </div>
          <div className="stepper">
            <button onClick={() => setPly(0)} aria-label="Start"><Icon name="first" /></button>
            <button onClick={() => setPly((p) => Math.max(0, p - 1))} aria-label="Previous move"><Icon name="prev" /></button>
            <span className="muted">{ply ? `Move ${Math.ceil(ply / 2)}${ply % 2 ? '' : '…'}` : 'Start'}</span>
            <button onClick={() => setPly((p) => Math.min(moves.length, p + 1))} aria-label="Next move"><Icon name="next" /></button>
            <button onClick={() => setPly(moves.length)} aria-label="End"><Icon name="last" /></button>
          </div>
        </div>
        <aside className="side">
          <div className="coach" style={{ '--c': row ? row.label.color : 'var(--gold)' }}>
            {row ? (
              <>
                <p className="coach-head"><span className="tag" style={{ background: row.label.color }}>{ICON[row.label.key]}</span><b>{sans[ply - 1]}</b> is {/^[aeiou]/i.test(row.label.name) ? 'an' : 'a'} {row.label.name.toLowerCase()} move.</p>
                <p className="muted">{row.label.key === 'best' ? `${side(row.white)} found the engine's choice.` : `${side(row.white)}'s winning chances dropped by ${row.loss.toFixed(1)} points. The engine preferred ${row.bestSan}${evals[ply - 1].pv_san?.length > 1 ? `, continuing ${evals[ply - 1].pv_san.slice(1, 4).join(' ')}` : ''}.`}</p>
                <p className="muted small">Evaluation after the move: {formatScore(row.scoreAfter)} · White's winning chance {winChance(row.scoreAfter).toFixed(0)}%</p>
              </>
            ) : <p>Step through the game with the arrows or the ← → keys. Click any point on the graph to jump there.</p>}
          </div>
          <ol className="moves labelled" aria-label="Moves">
            {sans.map((s, i) => i % 2 === 0 && (
              <li key={i}><span className="n">{i / 2 + 1}</span>
                {[i, i + 1].map((j) => (j < sans.length ? (
                  <button key={j} className={ply === j + 1 ? 'cur' : ''} onClick={() => setPly(j + 1)}>
                    <span className="mini" style={{ background: rev.rows[j].label.color }} title={rev.rows[j].label.name}>{ICON[rev.rows[j].label.key]}</span>{sans[j]}
                  </button>) : <span key={j} />))}
              </li>
            ))}
          </ol>
          <button onClick={() => { setMoves([]); setEvals([]); setPgn('') }}>Review another game</button>
        </aside>
      </div>
    </section>
  )
}

function EvalGraph({ evals, total, rows, ply, onPick }) {
  const W = 1000, H = 160
  const x = (i) => (total > 1 ? (i / (total - 1)) * W : 0)
  const y = (cp) => H - (winChance(cp) / 100) * H
  const pts = evals.map((e, i) => [x(i), y(e.score_cp)])
  const area = pts.length ? `M0 ${H} ${pts.map(([a, b]) => `L${a.toFixed(1)} ${b.toFixed(1)}`).join(' ')} L${pts[pts.length - 1][0].toFixed(1)} ${H} Z` : ''
  return (
    <div className="graph">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="White's winning chances through the game"
        onClick={(e) => { if (!onPick) return; const r = e.currentTarget.getBoundingClientRect(); onPick(Math.round(((e.clientX - r.left) / r.width) * (total - 1))) }}>
        <rect width={W} height={H} className="g-black" />
        <path d={area} className="g-white" />
        {pts.length > 1 && <path d={`M${pts.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join(' L')}`} className="g-line" pathLength="1" />}
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="g-mid" />
        {rows.filter((r) => ['mistake', 'blunder', 'inaccuracy'].includes(r.label.key)).map((r) => (
          <circle key={r.i} className="g-dot" style={{ animationDelay: `${(r.i / Math.max(1, total)) * 1.2}s` }} cx={x(r.i + 1)} cy={y(evals[r.i + 1].score_cp)} r="7" fill={r.label.color} stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        ))}
        {ply >= 0 && <line x1={x(ply)} x2={x(ply)} y1="0" y2={H} className="g-cur" />}
      </svg>
    </div>
  )
}

/** Counts a number up from zero, so the accuracy lands with a little weight. */
function CountUp({ to }) {
  const [v, setV] = useState(matchMedia('(prefers-reduced-motion: reduce)').matches ? to : 0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(to); return }
    let raf; const t0 = performance.now()
    const step = (n) => { const k = Math.min(1, (n - t0) / 1100); setV(to * (1 - (1 - k) ** 3)); if (k < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf)
  }, [to])
  return v.toFixed(1)
}
