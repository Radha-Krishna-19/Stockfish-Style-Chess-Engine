import { useEffect, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import Icon from '../components/Icon'
import Moves from '../components/Moves'
import { coachWords, positionOf } from '../lib/api'
import { think as search } from '../lib/coach'
import { formatScore, resultText, START_FEN } from '../lib/game'
import { useStored } from '../lib/store'
import { useSteady, useWheel } from '../lib/wheel'

const NONE = []
export default function Analyse() {
  const [s, setS] = useStored('analysis', { root: START_FEN, moves: [], cursor: 0 })
  const { root, moves, cursor } = s
  const [fenInput, setFenInput] = useState('')
  const [pos, setPos] = useState(null)
  const [an, setAn] = useState(null)
  const [here, setHere] = useState(null)
  const [flip, setFlip] = useState(false)
  const [think, setThink] = useState(2000)
  const [error, setError] = useState('')
  const step = (c) => setS({ ...s, cursor: Math.max(0, Math.min(moves.length, c)) })

  useEffect(() => {
    const ctl = new AbortController(), { signal } = ctl
    setError('')
    const run = async () => {
      const at = moves.slice(0, cursor)
      setPos(await positionOf({ fen: root, moves }, signal))
      const p = await positionOf({ fen: root, moves: at }, signal)
      setHere(p); setAn(null)
      if (p.result) return
      const sign = p.turn === 'white' ? 1 : -1
      const show = (t, more) => { if (!signal.aborted && t.lines[0]) setAn({ score_cp: sign * t.lines[0].score, depth: t.depth, nodes: t.nodes, lines: t.lines, pv: t.lines[0].pv, best: t.lines[0].uci, ...more }) }
      const t = await search({ fen: root === START_FEN ? undefined : root, moves: at, ms: think, lines: 3, signal, onInfo: (i) => { if (i.depth > 7) show(i) } })
      const lines = await Promise.all(t.lines.map((l) => positionOf({ fen: root, moves: [...at, ...l.pv.slice(0, 7)] }, signal).then((q) => ({ uci: l.uci, cp: sign * l.score, text: q.san.slice(at.length).join(' ') }))))
      const { look } = await coachWords({ fen: root, moves: at, look: true, now: { depth: t.depth, lines: t.lines.map(({ uci, score, pv }) => ({ uci, score, pv: pv.slice(0, 12) })) } }, signal)
      show(t, { said: lines, why: look.hints.at(-1).text.replace(/ Then .*/, '') })
    }
    run().catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => ctl.abort()
  }, [root, moves, cursor, think])
  useEffect(() => {
    const k = (e) => { if (/INPUT|SELECT/.test(e.target.tagName)) return; if (e.key === 'ArrowLeft') step(cursor - 1); else if (e.key === 'ArrowRight') step(cursor + 1); else return; e.preventDefault() }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })
  const stage = useWheel((d) => step(cursor + d)), text = useSteady()
  const play = (uci) => setS({ root, moves: [...moves.slice(0, cursor), uci], cursor: cursor + 1 })
  const reset = (fen) => setS({ root: fen, moves: [], cursor: 0 })
  const load = async () => { try { await positionOf({ fen: fenInput.trim() }); reset(fenInput.trim()); setFenInput('') } catch (e) { setError(e.message) } }
  const arrows = an?.pv?.length ? an.pv.slice(0, 2).map((u, i) => ({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), kind: i ? 'yellow' : 'green' })) : []
  const result = here?.result

  return (
    <section className="stage" ref={stage}>
      <EvalBar cp={an?.score_cp ?? null} orientation={flip ? 'black' : 'white'} label={an ? formatScore(an.score_cp) : '…'} />
      <div className="board-col">
        <Board id="analyse" fen={here ? here.fen : root} orientation={flip ? 'black' : 'white'} legal={here ? here.legal : NONE} turn={here?.turn}
          inCheck={here?.in_check} lastMove={moves[cursor - 1]} arrows={arrows} canMove={(c) => Boolean(here) && !result && c === here.turn[0]} onMove={play} />
        <div className="stepper">
          <button onClick={() => step(0)} aria-label="Start"><Icon name="first" /></button>
          <button onClick={() => step(cursor - 1)} aria-label="Back"><Icon name="prev" /></button>
          <button onClick={() => setFlip((f) => !f)} aria-label="Flip board"><Icon name="flip" /></button>
          <button onClick={() => step(cursor + 1)} aria-label="Forward"><Icon name="next" /></button>
          <button onClick={() => step(moves.length)} aria-label="End"><Icon name="last" /></button>
        </div>
      </div>
      <aside className="side">
        <header className="side-head"><span className="opening">{here?.opening || 'Analysis board'}</span></header>
        <div className="coach" ref={text}>
          {error && <p className="error">{error}</p>}
          {result ? <h2>{resultText(result, here.winner)}</h2> : (
            <>
              <p className="verdict-head"><b>{an ? formatScore(an.score_cp) : 'Thinking'}</b>
                {an ? <span className="muted">{Math.abs(an.score_cp) > 20000 ? 'forced mate' : Math.abs(an.score_cp) < 40 ? 'level' : an.score_cp > 0 ? 'White is better' : 'Black is better'}</span> : <span className="dots"><i /><i /><i /></span>}</p>
              {an?.why && <p>{an.why}</p>}
              {an?.said && <ul className="lines">{an.said.map((l) => <li key={l.uci}><button onClick={() => play(l.uci)} title="Play this move"><b>{formatScore(l.cp)}</b><span>{l.text}</span></button></li>)}</ul>}
              <div className="row">
                <button className="cta" disabled={!an?.best} onClick={() => play(an.best)}>Play the best move</button>
                <label className="think">Think for <select value={think} onChange={(e) => setThink(Number(e.target.value))}>{[[1000, '1 s'], [2000, '2 s'], [5000, '5 s'], [15000, '15 s']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              </div>
              {an && <p className="muted small">Stockfish, depth {an.depth}</p>}
            </>
          )}
        </div>
        <Moves sans={pos?.san || []} ply={cursor} onPick={step} empty="Move any piece." />
        <div className="fen">
          <label className="label" htmlFor="fen">Set up a position (FEN)</label>
          <div className="fen-row"><input id="fen" value={fenInput} onChange={(e) => setFenInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="Paste a FEN" spellCheck="false" />
            <button onClick={load} disabled={!fenInput.trim()}>Load</button><button onClick={() => reset(START_FEN)}>Reset</button></div>
        </div>
      </aside>
    </section>
  )
}
