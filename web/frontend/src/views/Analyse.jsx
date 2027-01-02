import { useEffect, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import Icon from '../components/Icon'
import Moves from '../components/Moves'
import { positionOf } from '../lib/api'
import { think as search } from '../lib/coach'
import { formatScore, resultText, START_FEN } from '../lib/game'
import { readPaste } from '../lib/position'
import { useStored } from '../lib/store'
import { useSteady, useWheel } from '../lib/wheel'

const NONE = []
/** onBack(from): return to the game this position came from. */
export default function Analyse({ onBack }) {
  const [s, setS] = useStored('analysis', { root: START_FEN, moves: [], cursor: 0 })
  const { root, moves, cursor, from } = s
  const [text, setText] = useState(''), [pasting, setPasting] = useState(false)
  const [pos, setPos] = useState(null)
  const [an, setAn] = useState(null)
  const [here, setHere] = useState(null)
  const [flip, setFlip] = useState(Boolean(s.flip))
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
      show(t, { said: lines })
    }
    run().catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => ctl.abort()
  }, [root, moves, cursor, think])
  useEffect(() => {
    const k = (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.key === 'ArrowLeft') step(cursor - 1); else if (e.key === 'ArrowRight') step(cursor + 1); else return; e.preventDefault() }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })
  const stage = useWheel((d) => step(cursor + d)), steady = useSteady()
  const play = (uci) => setS({ ...s, moves: [...moves.slice(0, cursor), uci], cursor: cursor + 1 })
  const reset = (fen) => { setError(''); setS({ root: fen, moves: [], cursor: 0 }) }
  const load = async (t) => { setError(''); try { const g = await readPaste(t); setS({ root: g.root, moves: g.moves, names: g.names, cursor: 0 }); setText(''); setPasting(false) } catch (e) { setPasting(true); setText(t); setError(e.message) } }
  // Ctrl+V anywhere on this page does the same as the box
  useEffect(() => {
    const f = (e) => { const t = e.clipboardData?.getData('text'); if (!t?.trim() || /INPUT|TEXTAREA/.test(e.target.tagName)) return; e.preventDefault(); load(t) }
    addEventListener('paste', f); return () => removeEventListener('paste', f)
  })
  const arrows = an?.pv?.length ? an.pv.slice(0, 2).map((u, i) => ({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), kind: i ? 'next' : 'best' })) : []
  const result = here?.result

  return (
    <section className="stage analysis" ref={stage}>
      <EvalBar cp={an?.score_cp ?? null} orientation={flip ? 'black' : 'white'} label={an ? formatScore(an.score_cp) : '…'} />
      <div className="board-col">
        <Board id="analyse" fen={here ? here.fen : root} orientation={flip ? 'black' : 'white'} legal={here ? here.legal : NONE} turn={here?.turn}
          inCheck={here?.in_check} lastMove={moves[cursor - 1]} arrows={arrows} canMove={(c) => Boolean(here) && !result && c === here.turn[0]} onMove={play} />
        <div className="stepper">
          <button onClick={() => step(0)} aria-label="Start"><Icon name="first" /></button>
          <button onClick={() => step(cursor - 1)} aria-label="Back"><Icon name="prev" /></button>
          <button onClick={() => step(cursor + 1)} aria-label="Forward"><Icon name="next" /></button>
          <button onClick={() => step(moves.length)} aria-label="End"><Icon name="last" /></button>
        </div>
      </div>
      <aside className="side">
        <header className="side-head"><span className="opening">{s.names || here?.opening || 'Analysis board'}</span>{from && <button className="back" onClick={() => onBack(from)}>Back to {from === 'play' ? 'game' : 'review'}</button>}</header>
        <div className="coach" ref={steady}>
          {error && <p className="error">{error}</p>}
          {result ? <h2>{resultText(result, here.winner)}</h2> : (
            <>
              <p className="verdict-head"><b>{an ? formatScore(an.score_cp) : 'Thinking'}</b>
                {an ? <span className="muted">{Math.abs(an.score_cp) > 20000 ? 'forced mate' : Math.abs(an.score_cp) < 40 ? 'level' : an.score_cp > 0 ? 'White is better' : 'Black is better'}</span> : <span className="dots"><i /><i /><i /></span>}
                <label className="think"><select aria-label="Thinking time" value={think} onChange={(e) => setThink(Number(e.target.value))}>{[[2000, '2 s'], [5000, '5 s'], [15000, '15 s']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label></p>
              {an?.said && <ul className="lines">{an.said.map((l) => <li key={l.uci}><button onClick={() => play(l.uci)} title="Play this move"><b>{formatScore(l.cp)}</b><span>{l.text}</span></button></li>)}</ul>}
            </>
          )}
        </div>
        {pasting ? (
          <div className="paste-box">
            <label htmlFor="paste">Paste a game (PGN) or a position (FEN)</label>
            <textarea id="paste" className="pgn" autoFocus spellCheck="false" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setPasting(false); setError('') } }} placeholder="1. e4 e5 2. Nf3 Nc6 …" />
            <div className="row"><button className="go" disabled={!text.trim()} onClick={() => load(text)}>Open</button><button onClick={() => { setPasting(false); setError('') }}>Cancel</button></div>
          </div>
        ) : (
          <>
            <Moves sans={pos?.san || []} ply={cursor} onPick={step} empty="Move any piece, or paste a game." />
            <div className="tools"><button onClick={() => setPasting(true)}><Icon name="save" size={20} /><span>Paste game</span></button><button onClick={() => setFlip((f) => !f)}><Icon name="flip" size={20} /><span>Flip</span></button>{(moves.length > 0 || root !== START_FEN) && <button onClick={() => reset(START_FEN)}><Icon name="plus" size={20} /><span>New board</span></button>}</div>
          </>)}
      </aside>
    </section>
  )
}
