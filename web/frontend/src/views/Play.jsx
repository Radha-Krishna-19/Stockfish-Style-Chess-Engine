import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Board, { EvalBar } from '../components/Board'
import OperaGame from '../components/OperaGame'
import { getBestMove, getPosition } from '../lib/api'
import { formatScore, movePairs, resultText } from '../lib/game'
import { toPgn } from '../lib/review'
import { sound } from '../lib/sound'

const LEVELS = [['beginner', 'Beginner'], ['casual', 'Casual'], ['club', 'Club'], ['strong', 'Strong']]
const CLOCKS = [['none', 'No clock', 0, 0], ['1+0', 'Bullet 1+0', 60, 0], ['3+2', 'Blitz 3+2', 180, 2], ['5+0', 'Blitz 5+0', 300, 0], ['10+0', 'Rapid 10+0', 600, 0]]
const fmt = (s) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}` }

export default function Play({ onReview }) {
  const [setup, setSetup] = useState(true)
  const [human, setHuman] = useState('white')
  const [level, setLevel] = useState('casual')
  const [clockId, setClockId] = useState('5+0')
  const [moves, setMoves] = useState([])
  const [pos, setPos] = useState(null)
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState('')
  const [score, setScore] = useState(null)
  const [info, setInfo] = useState(null)
  const [flip, setFlip] = useState(false)
  const [time, setTime] = useState({ white: 0, black: 0 })
  const [ended, setEnded] = useState(null)        // {text, result} when resigned / flagged
  const abortRef = useRef(null)
  const clock = CLOCKS.find((c) => c[0] === clockId)

  const fen = pos ? pos.fen : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const over = Boolean((pos && pos.result) || ended)
  const myTurn = pos && pos.turn === human && !over && !thinking

  useEffect(() => {
    if (setup) return undefined
    const ctl = new AbortController()
    getPosition(moves, ctl.signal).then((p) => {
      setPos(p); setError('')
      if (moves.length) {
        const san = p.san[p.san.length - 1] || ''
        sound(p.result ? 'end' : san.includes('+') ? 'check' : san.includes('x') ? 'capture' : 'move')
      }
    }).catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => ctl.abort()
  }, [moves, setup])

  // engine's turn
  useEffect(() => {
    if (setup || !pos || over || pos.turn === human || thinking) return undefined
    const ctl = new AbortController()
    abortRef.current = ctl
    setThinking(true)
    getBestMove(moves, level, ctl.signal)
      .then((r) => { setScore(r.score_cp); setInfo({ san: r.move_san, depth: r.depth, nodes: r.nodes, ms: r.ms }); setMoves((m) => [...m, r.move]) })
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => setThinking(false))
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, human, setup])

  // clocks: the side to move loses time; increment after each move
  const lastTurn = useRef(null)
  useEffect(() => {
    if (!clock[2] || setup || !pos || over) return undefined
    if (lastTurn.current && lastTurn.current !== pos.turn && moves.length > 1) {
      setTime((t) => ({ ...t, [lastTurn.current]: t[lastTurn.current] + clock[3] }))
    }
    lastTurn.current = pos.turn
    if (moves.length < 2) return undefined           // the clock starts after both sides have moved once
    const side = pos.turn
    const id = setInterval(() => setTime((t) => {
      const left = Math.max(0, t[side] - 0.1)
      if (left === 0) setEnded({ text: `${side === 'white' ? 'White' : 'Black'} ran out of time. ${side === 'white' ? 'Black' : 'White'} wins.`, result: side === 'white' ? '0-1' : '1-0' })
      return { ...t, [side]: left }
    }), 100)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos?.turn, pos?.fen, setup, over])

  const start = () => {
    abortRef.current?.abort()
    setThinking(false); setScore(null); setInfo(null); setPos(null); setMoves([]); setEnded(null); setError('')
    setTime({ white: clock[2], black: clock[2] }); lastTurn.current = null
    setFlip(false); setSetup(false)
  }
  const play = useCallback((uci) => setMoves((m) => [...m, uci]), [])
  const undo = () => { if (!thinking && moves.length && !clock[2]) setMoves((m) => m.slice(0, pos && pos.turn === human ? -2 : -1)) }
  const resign = () => setEnded({ text: `You resigned. ${human === 'white' ? 'Black' : 'White'} wins.`, result: human === 'white' ? '0-1' : '1-0' })

  const resultTag = ended ? ended.result : pos?.result === 'checkmate' ? (pos.winner === 'white' ? '1-0' : '0-1') : pos?.result ? '1/2-1/2' : '*'
  const pgn = useMemo(() => toPgn(pos ? pos.san : [], { white: human === 'white' ? 'You' : `Engine (${level})`, black: human === 'black' ? 'You' : `Engine (${level})`, result: resultTag }), [pos, human, level, resultTag])
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([pgn], { type: 'application/x-chess-pgn' }))
    a.download = `game-${new Date().toISOString().slice(0, 10)}.pgn`
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const orientation = flip ? (human === 'white' ? 'black' : 'white') : human
  const top = orientation === 'white' ? 'black' : 'white', bottom = orientation
  const rows = movePairs(pos ? pos.san : [])
  const status = error || (ended ? ended.text : over ? resultText(pos.result, pos.winner) : thinking ? 'The engine is thinking' : myTurn ? `Your move${pos.in_check ? ' — you are in check' : ''}` : 'Loading')

  if (setup) {
    return (
      <section className="setup">
        <div className="setup-hero">
          <p className="eyebrow">A chess engine written from scratch in Python</p>
          <h1>Think it <em>through.</em></h1>
          <OperaGame />
        </div>
        <div className="setup-card">
          <h2>New game</h2>
          <p className="muted">Every rule written by hand, principal-variation search with a transposition table. Pick a side and a clock.</p>
          <div className="field"><span>Play as</span>
            <div className="seg">{[['white', 'White'], ['black', 'Black'], ['random', 'Random']].map(([v, l]) => (
              <button key={v} aria-pressed={(v === 'random' ? false : human === v)} onClick={() => setHuman(v === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : v)}>
                <span className={`swatch ${v}`} />{l}</button>))}</div>
          </div>
          <div className="field"><span>Engine strength</span>
            <div className="seg">{LEVELS.map(([v, l]) => <button key={v} aria-pressed={level === v} onClick={() => setLevel(v)}>{l}</button>)}</div>
          </div>
          <div className="field"><span>Time control</span>
            <div className="seg wrap">{CLOCKS.map(([v, l]) => <button key={v} aria-pressed={clockId === v} onClick={() => setClockId(v)}>{l}</button>)}</div>
          </div>
          <button className="cta" onClick={start}>Start game</button>
        </div>
      </section>
    )
  }

  return (
    <section className="stage">
      <EvalBar cp={score} orientation={orientation} label={formatScore(score)} />
      <div className="board-col">
        <PlayerRow side={top} human={human} level={level} time={clock[2] ? fmt(time[top]) : null} active={pos?.turn === top && !over} thinking={thinking && top !== human} />
        <div className="board-frame">
          <Board id="play" fen={fen} orientation={orientation} legal={pos ? pos.legal : []} turn={pos?.turn} inCheck={pos?.in_check}
            lastMove={moves[moves.length - 1]} canMove={(c) => Boolean(myTurn) && c === (human === 'white' ? 'w' : 'b')} onMove={play} />
          {over && (
            <div className="result" role="dialog" aria-labelledby="result-title">
              <div className="result-card">
                <h2 id="result-title">{ended ? ended.text : resultText(pos.result, pos.winner)}</h2>
                <p className="muted">{Math.ceil((pos?.san.length || 0) / 2)} moves · {pos?.winner === human ? 'well played' : pos?.winner ? 'the engine won this one' : 'a hard-fought game'}</p>
                <div className="btns">
                  <button className="cta" onClick={() => onReview(moves)}>Review this game</button>
                  <button onClick={download}>Download PGN</button>
                  <button onClick={() => setSetup(true)}>New game</button>
                </div>
              </div>
            </div>
          )}
        </div>
        <PlayerRow side={bottom} human={human} level={level} time={clock[2] ? fmt(time[bottom]) : null} active={pos?.turn === bottom && !over} />
      </div>
      <aside className="side">
        <p className={`status ${error ? 'bad' : ''}`} role="status" aria-live="polite">{thinking && <span className="spinner" aria-hidden="true" />}{status}</p>
        {info && <p className="engine-info">Engine played <b>{info.san}</b> after looking at {info.nodes.toLocaleString('en-IN')} positions, {info.depth} moves deep, in {(info.ms / 1000).toFixed(2)} s.</p>}
        <ol className="moves" aria-label="Moves">
          {rows.length === 0 && <li className="muted">Moves appear here.</li>}
          {rows.map((r) => <li key={r.n}><span className="n">{r.n}</span><span>{r.white}</span><span>{r.black}</span></li>)}
        </ol>
        <div className="actions">
          <button onClick={() => setFlip((f) => !f)}>Flip board</button>
          <button onClick={undo} disabled={thinking || !moves.length || Boolean(clock[2]) || over} title={clock[2] ? 'No takebacks in timed games' : undefined}>Take back</button>
          <button onClick={resign} disabled={over || !moves.length}>Resign</button>
          <button onClick={() => onReview(moves)} disabled={moves.length < 2}>Review so far</button>
          <button onClick={download} disabled={!moves.length}>PGN</button>
          <button onClick={() => setSetup(true)}>New game</button>
        </div>
      </aside>
    </section>
  )
}

function PlayerRow({ side, human, level, time, active, thinking }) {
  const you = side === human
  return (
    <div className={`player ${active ? 'on' : ''}`}>
      <span className={`swatch ${side}`} />
      <b>{you ? 'You' : 'Engine'}</b><span className="muted">{you ? side : `${level} · ${side}`}</span>
      {thinking && <span className="dots" aria-label="thinking"><i /><i /><i /></span>}
      {time && <span className={`clock ${active ? 'run' : ''} ${time.startsWith('0:') && Number(time.slice(2)) < 20 ? 'low' : ''}`}>{time}</span>}
    </div>
  )
}
