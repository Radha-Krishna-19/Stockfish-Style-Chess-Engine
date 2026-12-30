import { useEffect, useMemo, useState } from 'react'
import Board from '../components/Board'
import Icon from '../components/Icon'
import { positionOf } from '../lib/api'
import { judge } from '../lib/coach'
import { sideToMove } from '../lib/game'
import { OPERA } from '../lib/opera'
import { sound } from '../lib/sound'
import { markSolved, useStored } from '../lib/store'

// Three real sacrifices to start with, from Morphy's Opera Game (Paris, 1858).
const CLASSICS = [[18, 'Black has just hit the bishop with ...b5. Morphy did not retreat.'], [24, 'Every black piece is tied up. Break the defence of d7.'], [30, 'Mate in two. It costs the most expensive piece you have.']]
  .map(([p, why]) => ({ id: `opera-${p}`, fen: OPERA.fens[p], best: OPERA.uci[p], bestSan: OPERA.san[p], prompt: why, why: `${OPERA.san[p]} is what Morphy played against the Duke of Brunswick and Count Isouard.`, label: 'classic' }))

export default function Train({ onPlay }) {
  const [mistakes] = useStored('mistakes', [])
  const [done, setDone] = useStored('classics', [])
  const [set, setSet] = useState(() => (mistakes.some((m) => !m.solved) ? 'mine' : 'classics'))
  const [idx, setIdx] = useState(0)
  const mine = useMemo(() => [...mistakes].sort((a, b) => a.solved - b.solved || b.date - a.date), [set]) // eslint-disable-line react-hooks/exhaustive-deps
  const list = set === 'mine' ? mine : CLASSICS
  const puzzle = list[Math.min(idx, list.length - 1)]
  const open = mistakes.filter((m) => !m.solved).length
  const solved = (p) => (set === 'mine' ? markSolved(p.id) : setDone([...new Set([...done, p.id])]))
  const isDone = (p) => (set === 'mine' ? mistakes.find((m) => m.id === p.id)?.solved : done.includes(p.id))
  const pick = (k) => { setSet(k); setIdx(0) }
  const tabs = (
    <div className="seg">
      <button aria-pressed={set === 'mine'} onClick={() => pick('mine')}>Your mistakes{open ? ` (${open})` : ''}</button>
      <button aria-pressed={set === 'classics'} onClick={() => pick('classics')}>Famous sacrifices</button>
    </div>
  )
  if (!puzzle) {
    return (
      <section className="page narrow">
        <h1>Train on your <em>own</em> games</h1>{tabs}
        <p className="lead">When you blunder with the coach on, or walk past a sacrifice that works, the position is saved here so you can find the right move.</p>
        <div className="row"><button className="cta" onClick={onPlay}>Play a game</button><button onClick={() => pick('classics')}>Try a famous sacrifice</button></div>
      </section>
    )
  }
  return <Puzzle key={puzzle.id} p={puzzle} tabs={tabs} index={Math.min(idx, list.length - 1)} total={list.length} done={isDone(puzzle)} onSolved={() => solved(puzzle)} onNext={() => setIdx((i) => (i + 1) % list.length)} />
}

function Puzzle({ p, tabs, index, total, done, onSolved, onNext }) {
  const [pos, setPos] = useState(null)
  const [state, setState] = useState('try')        // try | wait | wrong | right | shown
  const [played, setPlayed] = useState(null)
  const [after, setAfter] = useState(null)
  const [note, setNote] = useState('')
  const [hint, setHint] = useState(false)
  const side = sideToMove(p.fen)
  useEffect(() => { const c = new AbortController(); positionOf({ fen: p.fen }, c.signal).then(setPos).catch((e) => { if (e.name !== 'AbortError') setNote(e.message) }); return () => c.abort() }, [p.fen])

  const show = async (uci) => { const r = await positionOf({ fen: p.fen, moves: [uci] }); setPlayed(uci); setAfter(r); sound(r.san[0].includes('x') ? 'capture' : 'move'); return r }
  const tryMove = async (uci) => {
    setState('wait')
    try {
      await show(uci)
      if (uci === p.best) { setNote(p.why || `${p.bestSan} it is.`); setState('right'); onSolved(); return }
      const row = await judge({ fen: p.fen, moves: [uci] })
      const ok = ['best', 'excellent', 'brilliant'].includes(row.label) && p.label !== 'classic'
      setNote(ok ? `${row.text} That works too. The engine's first choice was ${p.bestSan}.` : p.label === 'classic' && ['best', 'excellent', 'good', 'brilliant'].includes(row.label) ? `${row.text} A fair move, but look for the sacrifice.` : row.text)
      setState(ok ? 'right' : 'wrong')
      if (ok) onSolved()
    } catch (e) { setNote(e.message); setState('wrong') }
  }
  const retry = () => { setAfter(null); setPlayed(null); setNote(''); setState('try') }
  const answer = async () => { try { await show(p.best); setNote(p.why || ''); setState('shown') } catch (e) { setNote(e.message) } }
  const live = state === 'try'
  return (
    <section className="stage">
      <span className="evalbar-gap" />
      <div className="board-col">
        <Board id="train" fen={after ? after.fen : p.fen} orientation={side} legal={live && pos ? pos.legal : []} turn={live ? side : null} lastMove={played} inCheck={Boolean(after?.in_check)}
          canMove={(c) => live && c === side[0]} onMove={tryMove} marks={hint && live ? { [p.best.slice(0, 2)]: { boxShadow: 'inset 0 0 0 4px #2f7d4f' } } : undefined}
          badges={state === 'right' || state === 'shown' ? [{ key: 'ok', square: p.best.slice(2, 4), label: p.label === 'classic' || p.label === 'sacrifice' ? 'brilliant' : 'best' }] : []} />
      </div>
      <aside className="side">
        {tabs}
        <div className="coach" aria-live="polite">
          <h2>{state === 'right' ? 'Found it.' : state === 'wrong' ? 'Not this one.' : state === 'shown' ? p.bestSan : `${side === 'white' ? 'White' : 'Black'} to move`}</h2>
          {live && <p className="question">{p.prompt || (p.label === 'sacrifice' ? 'There was a sacrifice here that worked. You played something else.' : `You played ${p.bad} here. Find something better.`)}</p>}
          {state === 'wait' && <p className="muted thinking">Checking<span className="dots"><i /><i /><i /></span></p>}
          {note && <p>{note}</p>}
          <div className="row">
            {live && !hint && <button onClick={() => setHint(true)}><Icon name="hint" />Hint</button>}
            {state === 'wrong' && <button className="cta" onClick={retry}>Try again</button>}
            {(live || state === 'wrong') && <button onClick={answer}>Show the answer</button>}
            {(state === 'right' || state === 'shown') && <button className="cta" onClick={onNext} disabled={total < 2}>Next position</button>}
            {state === 'shown' && <button onClick={retry}>Try it yourself</button>}
          </div>
        </div>
        <p className="muted small">Position {index + 1} of {total}{done ? ', solved' : ''}{p.date ? `, from ${new Date(p.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}</p>
        {total > 1 && !(state === 'right' || state === 'shown') && <div className="toolbar"><button onClick={onNext}><Icon name="next" /><span>Skip</span></button></div>}
      </aside>
    </section>
  )
}
