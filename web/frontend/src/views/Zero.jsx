import { useCallback, useEffect, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import Icon from '../components/Icon'
import Moves from '../components/Moves'
import { zeroInfo, zeroMove } from '../lib/api'
import { resultText, START_FEN } from '../lib/game'
import TrainZero from './TrainZero'

const nice = (n) => n.toLocaleString('en-IN')

const verdict = ({ vs_random: r }) => `Against random moves the latest version won ${r.win}, drew ${r.draw} and lost ${r.loss}, finishing ${Math.abs(r.lead)} points of material ${r.lead >= 0 ? 'ahead' : 'behind'} on average. ${r.draw > r.win ? 'It wins pieces well but often cannot finish the game with mate, so the game ends as a draw.' : 'It has learned to finish games.'}`

export default function Zero({ onPlay }) {
  const [gens, setGens] = useState(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState('train')
  const load = useCallback(() => zeroInfo().then((r) => { setGens(r.generations); setError('') }).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])
  if (error && !gens) return <section className="page narrow"><h1>Zero</h1><p className="error">{error}</p></section>
  if (!gens) return <section className="page narrow"><p className="muted">Waking Zero…</p></section>
  const tabs = <div className="seg zero-tabs">{[['train', 'Train it'], ['watch', 'Compare versions']].map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>
  return (
    <>
      {mode === 'train' ? <TrainZero tabs={tabs} onMeasured={load} /> : <Versions tabs={tabs} gens={gens} onPlay={onPlay} />}
      <section className="page">
        {gens.length > 1 && (
          <>
            <h2>Is it learning?</h2>
            <p className="lead">{verdict(gens.at(-1))}</p>
            <Progress gens={gens} />
            <p className="muted">A new point is added every 5 rounds, and when a training session finishes.</p>
          </>
        )}
        <h2>How it works</h2>
        <p className="lead">Each round is about 96 games. The search tries moves the network likes, the games show which ones won, and the network learns to like those more. Then it plays again, a little better.</p>
        <p className="muted">The real AlphaZero played 44 million games on thousands of special chips. This one learned from 160,000 on one computer, using a faster copy of this trainer written in C. The button above runs the Python one, so expect small steps. Games that hit the move limit are scored by material, a shortcut the original did not need.</p>
      </section>
    </>
  )
}

/** Two saved versions play each other: the first against the latest shows what it learned. */
function Versions({ tabs, gens, onPlay }) {
  const [error, setError] = useState('')
  const [who, setWho] = useState(() => ({ white: gens.at(-1)?.gen ?? null, black: gens[0]?.gen ?? null }))
  const [moves, setMoves] = useState([])
  const [frames, setFrames] = useState([{ fen: START_FEN }])
  const [running, setRunning] = useState(false)
  const [view, setView] = useState(null)
  const [pace, setPace] = useState(700)
  const paceRef = useRef(pace)
  paceRef.current = pace

  const last = frames[frames.length - 1]
  useEffect(() => {
    if (!running) return undefined
    if (last.result || moves.length >= 300) { setRunning(false); return undefined }
    const ctl = new AbortController(), began = Date.now()
    zeroMove({ moves, gen: moves.length % 2 ? who.black : who.white, sims: 200, vary: true }, ctl.signal).then((r) => {
      const id = setTimeout(() => { setFrames((f) => [...f, r]); setMoves((m) => [...m, r.move]) }, Math.max(0, paceRef.current - (Date.now() - began)))
      ctl.signal.addEventListener('abort', () => clearTimeout(id))
    }).catch((e) => { if (e.name !== 'AbortError') { setError(e.message); setRunning(false) } })
    return () => ctl.abort()
  }, [running, moves, who, last.result])
  const reset = () => { setRunning(false); setMoves([]); setFrames([{ fen: START_FEN }]); setView(null); setError('') }
  const pick = (side, gen) => { reset(); setWho((w) => ({ ...w, [side]: Number(gen) })) }

  const latest = gens.at(-1)
  const ply = Math.min(view ?? moves.length, moves.length)
  const frame = frames[ply]
  const label = (g) => (g.gen === 0 ? 'Before any training' : `Generation ${g.gen}, after ${nice(g.games)} games`)
  const name = (g) => (g === 0 ? 'Untrained' : `Gen ${g}`)
  return (
      <section className="stage">
        <EvalBar cp={frame.value === undefined ? 0 : frame.value * 800} label={frame.value === undefined ? '0' : `${Math.round((frame.value + 1) * 50)}`} />
        <div className="board-col">
          <div className="player"><span className="swatch black" /><b>{latest ? name(who.black) : 'Zero'}</b></div>
          <Board id="zero" fen={frame.fen} lastMove={moves[ply - 1]} inCheck={frame.in_check} turn={frame.turn} />
          <div className="player"><span className="swatch white" /><b>{latest ? name(who.white) : 'Zero'}</b></div>
        </div>
        <aside className="side">
          {tabs}
          {latest ? (
            <>
              <div className="versus">
                {['white', 'black'].map((s) => <label key={s}><span className={`swatch ${s}`} /><span className="label">{s}</span><select value={who[s] ?? ''} onChange={(e) => pick(s, e.target.value)}>{gens.map((g) => <option key={g.gen} value={g.gen}>{label(g)}</option>)}</select></label>)}
              </div>
              <div className="coach" aria-live="polite">
                {last.result && view === null ? <h2>{resultText(last.result, last.winner)}</h2>
                  : frame.considered ? <><p className="muted small">{name(ply % 2 ? who.white : who.black)} weighed these moves</p><ul className="bars thin">{frame.considered.map((c) => <li key={c.uci}><span>{c.san}</span><span className="muted small">{Math.round(c.share * 100)}%</span><i><u style={{ width: `${c.share * 100}%` }} /></i></li>)}</ul></>
                    : <p className="muted">Pick two versions and press Watch. The early one barely knows what a queen is for.</p>}
                {error && <p className="error">{error}</p>}
                <div className="row">
                  <button className="cta" onClick={() => { if (last.result) { reset(); setTimeout(() => setRunning(true)) } else { setView(null); setRunning(!running) } }}>{running ? 'Pause' : last.result ? 'Watch another' : moves.length ? 'Continue' : 'Watch it play'}</button>
                  <button onClick={onPlay}>Play against it</button>
                  <button className="text" onClick={() => setPace(pace === 700 ? 150 : 700)} aria-pressed={pace === 150}>{pace === 700 ? 'Speed up' : 'Slow down'}</button>
                </div>
              </div>
              <Moves sans={last.san || []} ply={ply} onPick={(p) => setView(p >= moves.length ? null : p)} empty="No moves yet." />
              <div className="toolbar"><button onClick={() => setView(Math.max(0, ply - 1))} disabled={!ply} aria-label="Previous move"><Icon name="prev" /></button><button onClick={() => setView(ply + 1 >= moves.length ? null : ply + 1)} disabled={ply >= moves.length} aria-label="Next move"><Icon name="next" /></button><button onClick={reset} disabled={!moves.length}><Icon name="plus" /><span>Clear</span></button></div>
            </>
          ) : <p>No trained versions yet. Train it first, then come back.</p>}
        </aside>
      </section>
  )
}

function Progress({ gens }) {
  const W = 720, H = 220, L = 34, B = 26, max = gens.at(-1).games || 1
  const x = (g) => L + (g.games / max) * (W - L - 12)
  const top = Math.max(10, Math.ceil(Math.max(...gens.flatMap((g) => [g.vs_random.lead, g.vs_first?.lead ?? 0])) / 5) * 5), low = -5
  const y = (v) => 10 + ((top - v) / (top - low)) * (H - B - 10)
  const line = (key) => gens.filter((g) => g[key]).map((g) => `${x(g).toFixed(1)},${y(Math.max(low, g[key].lead)).toFixed(1)}`).join(' ')
  const end = gens.at(-1)
  return (
    <figure className="learn">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`After ${nice(end.games)} games Zero ends ${end.vs_random.lead} points of material ahead of random moves and ${end.vs_first.lead} ahead of its untrained self`}>
        {[0, top / 2, top].map((v) => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} className={v === 0 ? 'mid' : 'grid'} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
        <polyline points={line('vs_random')} className="l1" /><polyline points={line('vs_first')} className="l2" />
        <text x={L} y={H - 4}>0 games played</text><text x={W - 12} y={H - 4} textAnchor="end">{nice(end.games)} games</text>
      </svg>
      <figcaption><span><i className="k1" />Points ahead of random moves, now {end.vs_random.lead}</span><span><i className="k2" />Points ahead of its untrained self, now {end.vs_first.lead}</span></figcaption>
    </figure>
  )
}
