import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Board from '../components/Board'
import Explain from '../components/Explain'
import Icon from '../components/Icon'
import Sign from '../components/Sign'
import { maiaReplies, positionOf } from '../lib/api'
import { explainMove, judge } from '../lib/coach'
import { applyUci } from '../lib/game'
import { clockSay, costSay, holds, paceSay, punishSay } from '../lib/moments'
import { LABEL } from '../lib/review'
import { soundFor } from '../lib/sound'
import { markMissed, markSolved, saveMistake } from '../lib/store'

const NONE = []
const posId = (fen) => fen.split(' ').slice(0, 4).join(' ')
const arrow = (uci, kind) => ({ startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), kind })

/**
 * The coach goes through every mistake of a game, the costliest first. You see the position as it was and find a
 * better move yourself; then come the best move, and the real reason yours was wrong, played out on the board.
 * list: move numbers from momentsOf(). names: {white, black}. graph: the curve of the game.
 */
export default function Moments({ game, pos, rows, list, rating, graph, onClose, onTrain, onPlay }) {
  const [k, setK] = useState(0)
  const [found, setFound] = useState({})             // {move number: 'alone' | 'helped' | 'shown'}
  const i = list[k], done = k >= list.length
  const settle = (how, best) => setFound((x) => ({ ...x, [i]: { how, best } }))
  const strip = (
    <ol className="strip" aria-label="Your mistakes in this game">{list.map((m, n) => (
      <li key={m}><button aria-current={n === k || undefined} className={found[m]?.how || ''} style={{ '--sign': LABEL[rows[m].label].color }} onClick={() => setK(n)} title={`Move ${Math.floor(m / 2) + 1}: ${LABEL[rows[m].label].name}`}>
        <span className="tag"><Sign label={rows[m].label} /></span>{Math.floor(m / 2) + 1}</button></li>))}</ol>)
  if (done) return <Summary {...{ game, pos, rows, list, found, graph, onClose, onTrain, onPlay }} onAgain={() => { setFound({}); setK(0) }} />
  return <Moment key={i} {...{ game, pos, rows, i, rating }} place={`${k + 1} of ${list.length}`} strip={strip} graph={graph(i, (ply) => { const n = list.indexOf(ply - 1); if (n >= 0) setK(n) })} onSettle={settle} onNext={() => setK(k + 1)} last={k === list.length - 1} onClose={onClose} />
}

function Moment({ game, pos, rows, i, rating, place, strip, graph, onSettle, onNext, last, onClose }) {
  const { moves, human } = game, row = rows[i], fen = pos.fens[i], before = useMemo(() => moves.slice(0, i), [moves, i])
  const [legal, setLegal] = useState(NONE)
  const [state, setState] = useState('ask')          // ask | check | no | done
  const [tried, setTried] = useState(null)           // {uci, row}
  const [hint, setHint] = useState(false)
  const [why, setWhy] = useState(null)
  const [line, setLine] = useState(null)             // {k, at}: a line of the explanation on the board
  const [error, setError] = useState('')
  const alive = useRef(true), slips = useRef(0)
  useEffect(() => {
    alive.current = true
    const ctl = new AbortController()
    positionOf({ moves: before }, ctl.signal).then((p) => setLegal(p.legal)).catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => { alive.current = false; ctl.abort() }
  }, [before])
  // the reason is worked out while you think, so it is ready when you need it
  const reason = useCallback((signal) => explainMove({ moves: moves.slice(0, i + 1), here: pos.fens[i + 1], check: /[+#]/.test(pos.san[i]), over: i + 1 === moves.length && Boolean(pos.result), rating, deep: true }, signal), [moves, i, pos, rating])
  useEffect(() => { const ctl = new AbortController(); reason(ctl.signal).then((w) => !ctl.signal.aborted && setWhy(w)).catch((e) => { if (e.name !== 'AbortError' && !ctl.signal.aborted) setWhy({ failed: true }) }); return () => ctl.abort() }, [reason])

  const [share, setShare] = useState(null)           // how many people of this rating punish it
  useEffect(() => {
    if (!why?.answers?.length) return undefined
    const ctl = new AbortController()
    maiaReplies({ moves: before, rating: Math.round(rating / 100) * 100, tries: [[moves[i]]] }, ctl.signal).then(({ replies }) => setShare(replies[0].filter(([u]) => why.answers.includes(u)).reduce((n, [, , p]) => n + p, 0))).catch(() => {})
    return () => ctl.abort()
  }, [why, before, moves, i, rating])

  // one judge: the longer search behind the explanation. The quick one from the report only fills in until it is ready
  const top = why?.row && !why.failed ? why.row : row, equal = why?.equal || []
  const finish = (how) => {
    setState('done'); onSettle(how, top.best_san)
    saveMistake({ fen, bad: row.san, best: top.best, bestSan: top.best_san, why: top.best_text, label: row.label, date: Date.now() })
    if (how === 'alone') markSolved(posId(fen)); else markMissed(posId(fen))       // found it alone: it comes back tomorrow. Otherwise today
  }
  const play = async (uci) => {
    setError('')
    if (uci === top.best) { setTried({ uci, san: top.best_san }); soundFor(top.best_san, false); finish(slips.current || hint ? 'helped' : 'alone'); return }
    if (uci === moves[i]) { slips.current += 1; setTried({ uci, same: true }); setState('no'); return }
    try { if (equal.includes(uci)) { const p = await positionOf({ moves: [...before, uci] }); if (!alive.current) return; setTried({ uci, san: p.san.at(-1) }); soundFor(p.san.at(-1), false); finish(slips.current || hint ? 'helped' : 'alone'); return }
      setTried({ uci }); setState('check')
      const r = await judge({ moves: [...before, uci], rating, ms: 300 })
      if (!alive.current) return
      soundFor(r.san, false); setTried({ uci, row: r, san: r.san })
      if (holds(r)) finish(slips.current || hint ? 'helped' : 'alone'); else { slips.current += 1; setState('no') }
    } catch (e) { if (alive.current && e.name !== 'AbortError') { setError(e.message); setState('ask'); setTried(null) } }
  }
  const again = () => { setTried(null); setState('ask') }
  useEffect(() => {
    const f = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
      if (e.key === 'Escape') { if (line) setLine(null); else return } else if (line && e.key === 'ArrowRight') setLine({ ...line, at: Math.min(why.lines[line.k].moves.length, line.at + 1) })
      else if (line && e.key === 'ArrowLeft') setLine(line.at > 1 ? { ...line, at: line.at - 1 } : null)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  })

  const over = state === 'done', shown = line && why?.lines?.[line.k]
  const from = shown ? i + 1 - shown.back : i
  const played = shown ? shown.moves.slice(0, line.at).map((m) => m.uci) : tried && !over ? [tried.uci] : []
  const fenNow = played.reduce(applyUci, pos.fens[from])
  const clock = clockSay(game.clocks?.[i]) || paceSay(game.clocks, i, game.inc), no = Math.floor(i / 2) + 1
  const alt = over && tried?.san && tried.uci !== top.best ? tried.san : null
  return (
    <section className="stage moments">
      <span className="evalbar-gap" />
      <div className="board-col">
        <Board fen={fenNow} orientation={human} legal={state === 'ask' ? legal : NONE} turn={fenNow.split(' ')[1] === 'b' ? 'black' : 'white'} canMove={(c) => state === 'ask' && c === human[0]} onMove={play}
          lastMove={played.at(-1) || moves[from - 1]} marks={hint && state === 'ask' ? { [top.best.slice(0, 2)]: true } : undefined}
          arrows={over && !shown ? [arrow(top.best, 'best')] : NONE}
          badges={!shown && state === 'no' && tried ? [{ key: tried.uci, square: tried.uci.slice(2, 4), label: tried.same ? row.label : tried.row.label }] : NONE} />
        <div className="stepper">{shown ? <><button onClick={() => setLine(line.at > 1 ? { ...line, at: line.at - 1 } : null)} aria-label="Previous move"><Icon name="prev" /></button><span className="muted">{shown.title}</span><button onClick={() => setLine({ ...line, at: Math.min(shown.moves.length, line.at + 1) })} aria-label="Next move"><Icon name="next" /></button></> : graph}</div>
      </div>
      <aside className="side">
        <header className="talk-head"><h1>Mistake {place}</h1><button className="icon-btn" aria-label="Back to the report" onClick={onClose}><Icon name="close" /></button></header>
        {strip}
        <div className="talk" aria-live="polite">
          {error && <p className="error">{error}</p>}
          {!over ? (
            <div className="ask-move" key={state}>
              <p className="muted">Move {no}. In the game you played <b>{row.san}</b>. {costSay(row.loss)} {clock}</p>
              <h2>{state === 'no' ? (tried.same ? 'That is what you played.' : `Not ${tried.row.san} either.`) : state === 'check' ? 'Let me look at that.' : 'What would you play now?'}</h2>
              {state === 'no' ? <p>{tried.same ? 'Look again. What can they do after it?' : tried.row.text}</p> : state === 'ask' && <p>{hint ? 'The marked piece has the best move.' : 'Look at every check, capture and attack. First yours, then theirs.'}</p>}
            </div>
          ) : (
            <div className="answer">
              <div className="best-line"><span className="tag" style={{ '--sign': LABEL.best.color }}><Sign label="best" /></span><div><h2>{alt ? equal.includes(tried.uci) ? <>{alt} works. So does {top.best_san}.</> : <>{alt} is good. Best is {top.best_san}.</> : <>{top.best_san} is the move.</>}</h2><p>{(top.best_text || '').replace(new RegExp(`^${top.best_san.replace(/[+#=]/g, '\\$&')} `), 'It ')}</p></div></div>
              <Explain row={why?.row && !why.failed ? { ...why.row, label: row.label } : row} why={why?.points ? why : null} failed={why?.failed} ply={i + 1} shown={line} onShow={(a, at) => setLine({ k: a, at })} />
              {punishSay(share, Math.round(rating / 100) * 100) && <p className="punish">{punishSay(share, Math.round(rating / 100) * 100)}</p>}
            </div>)}
        </div>
        {over ? <div className="solve-foot bare"><button className="go big" onClick={onNext} autoFocus>{last ? 'See how you did' : 'Next mistake'}</button></div>
          : <div className="tools">{state === 'no' ? <button className="strong" onClick={again} autoFocus><Icon name="undo" size={20} /><span>Try again</span></button> : <button onClick={() => setHint(true)} disabled={hint || state !== 'ask'}><Icon name="hint" size={20} /><span>Hint</span></button>}
            <button onClick={() => { setTried(null); finish('shown') }}><Icon name="eye" size={20} /><span>Show me</span></button><button onClick={onNext}><Icon name="next" size={20} /><span>Later</span></button></div>}
      </aside>
    </section>
  )
}

const WORD = { alone: 'Found alone', helped: 'Found on a second look', shown: 'Shown to you' }
function Summary({ game, pos, rows, list, found, graph, onClose, onTrain, onPlay, onAgain }) {
  const alone = list.filter((i) => found[i]?.how === 'alone').length, top = list[0]
  return (
    <section className="stage moments">
      <span className="evalbar-gap" />
      <div className="board-col"><Board fen={pos.fens[top]} orientation={game.human} lastMove={game.moves[top - 1]} arrows={[arrow(rows[top].best, 'best')]} /><div className="stepper">{graph(top, () => {})}</div></div>
      <aside className="side">
        <header className="talk-head"><h1>You found {alone} of {list.length} alone</h1><button className="icon-btn" aria-label="Back to the report" onClick={onClose}><Icon name="close" /></button></header>
        <ul className="sum">{[...list].sort((a, b) => a - b).map((i) => (
          <li key={i}><span className="tag" style={{ '--sign': LABEL[rows[i].label].color }}><Sign label={rows[i].label} /></span><b>{Math.floor(i / 2) + 1}{i % 2 ? '…' : '.'} {rows[i].san}</b><Icon name="next" size={14} /><b className="better-move">{found[i]?.best || rows[i].best_san}</b><span className="muted">{WORD[found[i]?.how] || 'Left for later'}</span></li>))}</ul>
        <p className="muted">They are in Train now. The ones you missed come back today, the others tomorrow.</p>
        <div className="solve-foot bare"><button className="go big" onClick={onTrain}>Train them</button></div>
        <div className="tools"><button onClick={onAgain}><Icon name="undo" size={20} /><span>Again</span></button><button onClick={onClose}><Icon name="list" size={20} /><span>Report</span></button><button onClick={onPlay}><Icon name="board" size={20} /><span>Play</span></button></div>
      </aside>
    </section>
  )
}
