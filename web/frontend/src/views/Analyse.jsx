import { useEffect, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import Icon from '../components/Icon'
import { analyse, positionOf } from '../lib/api'
import { START_FEN, formatScore, movePairs } from '../lib/game'

export default function Analyse() {
  const [root, setRoot] = useState(START_FEN)
  const [fenInput, setFenInput] = useState('')
  const [moves, setMoves] = useState([])
  const [cursor, setCursor] = useState(0)      // how many of `moves` are on the board
  const [pos, setPos] = useState(null)
  const [an, setAn] = useState(null)
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState('')
  const [flip, setFlip] = useState(false)
  const [depth, setDepth] = useState(900)

  const shown = moves.slice(0, cursor)
  useEffect(() => {
    const ctl = new AbortController()
    setAn(null); setThinking(true)
    positionOf({ fen: root, moves: shown }, ctl.signal)
      .then((p) => { setPos(p); setError(''); return analyse({ fen: root, moves: shown, movetime_ms: depth }, ctl.signal) })
      .then((a) => setAn(a))
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => setThinking(false))
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, cursor, moves, depth])

  const play = (uci) => { const m = [...shown, uci]; setMoves(m); setCursor(m.length) }
  const loadFen = () => { setRoot(fenInput.trim() || START_FEN); setMoves([]); setCursor(0) }
  useEffect(() => {
    const k = (e) => {
      if (e.target.tagName === 'INPUT') return
      if (e.key === 'ArrowLeft') setCursor((c) => Math.max(0, c - 1))
      if (e.key === 'ArrowRight') setCursor((c) => Math.min(moves.length, c + 1))
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [moves.length])

  const arrows = an?.pv?.length ? an.pv.slice(0, 2).map((u, i) => ({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: i ? 'rgba(212,168,87,.55)' : 'rgba(47,125,79,.9)' })) : []
  const rows = movePairs(pos ? pos.san : [])
  const turnName = pos?.turn === 'white' ? 'White' : 'Black'

  return (
    <section className="stage">
      <EvalBar cp={an?.score_cp ?? null} orientation={flip ? 'black' : 'white'} label={an ? formatScore(an.score_cp) : '…'} />
      <div className="board-col">
        <div className="board-frame">
          <Board id="analyse" fen={pos ? pos.fen : root} orientation={flip ? 'black' : 'white'} legal={pos ? pos.legal : []} turn={pos?.turn}
            inCheck={pos?.in_check} lastMove={shown[shown.length - 1]} arrows={arrows} canMove={(c) => Boolean(pos) && !pos.result && c === (pos.turn === 'white' ? 'w' : 'b')} onMove={play} />
        </div>
        <div className="stepper">
          <button onClick={() => setCursor(0)} aria-label="Start"><Icon name="first" /></button>
          <button onClick={() => setCursor((c) => Math.max(0, c - 1))} aria-label="Back"><Icon name="prev" /></button>
          <button onClick={() => setFlip((f) => !f)} aria-label="Flip board"><Icon name="flip" /></button>
          <button onClick={() => setCursor((c) => Math.min(moves.length, c + 1))} aria-label="Forward"><Icon name="next" /></button>
          <button onClick={() => setCursor(moves.length)} aria-label="End"><Icon name="last" /></button>
        </div>
      </div>
      <aside className="side">
        <div className="coach" style={{ '--c': 'var(--gold)' }}>
          {error ? <p className="status bad">{error}</p> : pos?.result ? <p className="coach-head"><b>Game over:</b> {pos.result.replace(/_/g, ' ')}.</p> : (
            <>
              <p className="coach-head">{thinking && <span className="spinner" aria-hidden="true" />}<b>{an ? formatScore(an.score_cp) : 'Thinking'}</b>
                <span className="muted"> {an ? (an.mate ? 'forced mate' : Math.abs(an.score_cp) < 40 ? 'level position' : an.score_cp > 0 ? 'White is better' : 'Black is better') : ''}</span></p>
              {an?.pv_san?.length > 0 && (
                <p className="line"><span className="muted">Best line · </span>
                  {an.pv_san.map((s, i) => <span key={i} className={i ? '' : 'best'}>{s} </span>)}</p>
              )}
              {an && <p className="muted small">{turnName} to move · {an.depth} moves deep · {an.nodes.toLocaleString('en-IN')} positions in {(an.ms / 1000).toFixed(2)} s</p>}
              <div className="btns">
                <button className="cta" disabled={!an?.best} onClick={() => an?.best && play(an.best)}>Play best move</button>
                <label className="think">Think for
                  <select value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
                    {[[400, '0.4 s'], [900, '0.9 s'], [2000, '2 s'], [4000, '4 s']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
              </div>
            </>
          )}
        </div>
        <ol className="moves" aria-label="Moves">
          {rows.length === 0 && <li className="muted">Move pieces for either side. The engine evaluates every position.</li>}
          {rows.map((r) => <li key={r.n}><span className="n">{r.n}</span><span>{r.white}</span><span>{r.black}</span></li>)}
        </ol>
        <div className="fen">
          <label htmlFor="fen">Set up a position (FEN)</label>
          <div className="fen-row">
            <input id="fen" value={fenInput} onChange={(e) => setFenInput(e.target.value)} placeholder={START_FEN} spellCheck="false" />
            <button onClick={loadFen}>Load</button>
          </div>
          <button className="ghost" onClick={() => { setRoot(START_FEN); setMoves([]); setCursor(0); setFenInput('') }}>Reset to the start</button>
        </div>
      </aside>
    </section>
  )
}
