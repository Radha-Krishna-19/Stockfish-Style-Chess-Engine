import { useEffect, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import Board, { EvalBar } from '../components/Board'
import Icon from '../components/Icon'
import Moves from '../components/Moves'
import { positionOf, startTraining, stopTraining, trainingState } from '../lib/api'
import { START_FEN } from '../lib/game'
import { useStored } from '../lib/store'
import { BOARDS, pieceSet } from '../lib/theme'

const LENGTHS = [[10, '10 min'], [30, '30 min'], [60, '1 hour'], [480, 'Overnight']]
const END = { white: 'Checkmate. White wins', black: 'Checkmate. Black wins', draw: 'Drawn', limit: 'Stopped at the move limit' }
const nice = (n) => n.toLocaleString('en-IN')
const left = (ends) => { const m = Math.max(0, Math.ceil((ends * 1000 - Date.now()) / 60000)); return m > 90 ? `${Math.round(m / 60)} hours left` : m > 1 ? `${m} minutes left` : 'finishing soon' }

// The result of the last test match, in words.
const report = ({ gen, vs, vs_best: v, best, back }) => `Last test: version ${gen} against ${vs}, the best so far: ${v.win} won, ${v.draw} drawn, ${v.loss} lost. ${best ? 'It is better, so it takes over.' : back ? `Worse twice running, so training went back to ${vs}.` : `Not better yet, so ${vs} stays in use.`}`

/** Start real training and watch the games Zero plays against itself while it learns. */
export default function TrainZero({ tabs, onMeasured }) {
  const [t, setT] = useState(null)
  const [minutes, setMinutes] = useStored('train-minutes', 30)
  const [error, setError] = useState('')
  const [asked, setAsked] = useState(null)              // 'start' | 'stop' while waiting for it to happen
  const running = Boolean(t?.running)
  const phase = t?.status?.phase

  useEffect(() => {
    let alive = true, id
    const poll = async () => {
      try { const s = await trainingState(); if (!alive) return; setT(s); setError(''); setAsked((a) => ((a === 'start') === s.running ? null : a)) } catch (e) { if (alive) setError(e.message) }
      if (alive) id = setTimeout(poll, 700)
    }
    poll()
    return () => { alive = false; clearTimeout(id) }
  }, [])
  const before = useRef(phase)
  useEffect(() => { if (before.current === 'testing' && phase !== 'testing') onMeasured(); before.current = phase }, [phase, onMeasured])

  const start = async () => { setError(''); setAsked('start'); try { await startTraining(minutes) } catch (e) { setError(e.message); setAsked(null) } }
  const stop = async () => { setAsked('stop'); try { await stopTraining() } catch (e) { setError(e.message); setAsked(null) } }

  const { game, moves, fen, ply, ended, value, follow } = useFollowed(t, running)
  const s = t?.status
  const round = s?.gen == null ? null : s.gen + 1
  const furthest = Math.max(0, ...(t?.games || []).map((g) => g.moves.length))
  const share = !t?.of ? 0 : phase === 'playing' ? Math.max(t.done / t.of, t.games.length ? furthest / 120 : 1) : 1
  const say = !running ? null : phase === 'playing' ? (s.positions < s.needed ? 'Collecting games to learn from' : `Playing round ${round} against itself`) : phase === 'learning' ? `Learning from round ${round}` : phase === 'testing' ? `Test: new Zero against its best version, ${s.best}` : 'Waking up'

  return (
    <section className="stage">
      <EvalBar cp={value * 800} label={`${Math.round((value + 1) * 50)}`} />
      <div className="board-col">
        <div className="player"><span className="swatch black" /><b>Zero</b>{ended && <span>{END[game.end]}.</span>}</div>
        <Board id="zero-live" fen={fen} lastMove={moves[ply - 1]} />
        <div className="player"><span className="swatch white" /><b>Zero</b>{game && <span className="muted small">Game {Number(game.id.split('-')[2]) + 1}, move {Math.max(1, Math.ceil(ply / 2))}</span>}</div>
      </div>
      <aside className="side">
        {tabs}
        {!t ? <p className="muted">{error || 'Waking Zero…'}</p> : running ? (
          <>
            <div className="training" aria-live="polite">
              <h1 className="side-title">{say}<span className="dots"><i /><i /><i /></span></h1>
              <div className="progress"><i style={{ transform: `scaleX(${share})` }} /></div>
              <p className="muted">{phase === 'playing' && t.of ? `${t.done} of ${t.of} games finished. ` : ''}{s.games != null && `${nice(s.games)} games learned from in total. `}{left(s.ends)}.</p>
              {phase === 'playing' && s.positions < s.needed && <p className="small muted">{Math.round((s.positions / s.needed) * 100)}% collected before learning starts. A handful of games would teach it bad habits. What it collects is kept for next time.</p>}
              {s.test && <p className="small">{report(s.test)}</p>}
              {s.last && <p className="small muted">Last round: {s.last.mate} checkmates, {s.last.draw} draws, {s.last.limit} stopped at the move limit.</p>}
            </div>
            {t.games.length > 0 && (
              <div className="minis" role="group" aria-label="Games being played now. Pick one to watch it on the big board.">
                {t.games.map((g) => <Mini key={g.id} g={g} on={g.id === game?.id} onPick={() => follow(g.id)} />)}
              </div>
            )}
            <Moves sans={game?.sans || []} ply={ply} onPick={() => {}} compact empty="The first moves are on their way." />
            <div className="row"><button className="danger" disabled={asked === 'stop'} onClick={stop}>{asked === 'stop' ? 'Stopping…' : 'Stop training'}</button><span className="muted small">You can leave this page. It keeps learning while the app is open.</span></div>
          </>
        ) : (
          <>
            <div>
              <h1 className="side-title">Zero teaches <em>itself</em></h1>
              <p>It knows the rules and nothing else. Press the button and it plays hundreds of games against itself, here, and learns from who won.</p>
            </div>
            {phase === 'done' && <p className="hint">Training finished. {s.rounds} new {s.rounds === 1 ? 'round' : 'rounds'} learned.</p>}
            {phase === 'stopped' && s.rounds > 0 && <p className="hint">Stopped. {s.rounds} finished {s.rounds === 1 ? 'round is' : 'rounds are'} saved, and the next training carries on from there.</p>}
            {phase === 'failed' && <p className="error">Training stopped because of a problem. The details are in zero/state/train.log.</p>}
            {s?.test && <p>{report(s.test)}</p>}
            {t.allowed ? (
              <>
                <div><span className="label" id="t-len">Train for</span>
                  <div className="seg" role="group" aria-labelledby="t-len">{LENGTHS.map(([m, l]) => <button key={m} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{l}</button>)}</div></div>
                <button className="cta big" disabled={asked === 'start'} onClick={start}><Icon name="play" size={20} />&nbsp; {asked === 'start' ? 'Starting…' : 'Start training'}</button>
                <p className="muted small">It uses most of your processor, so the fan may spin up and the bots may think a little slower. Keep the laptop plugged in and awake for long runs.</p>
              </>
            ) : <p className="muted">Training runs only on the computer that hosts this app. Download the project to teach your own Zero.</p>}
          </>
        )}
        {error && t && <p className="error">{error}</p>}
      </aside>
    </section>
  )
}

/**
 * Follow one live game smoothly. The trainer plays in bursts, so moves are queued here
 * and shown at a steady pace; when a game ends, its result stays up briefly and the next
 * game begins.
 */
function useFollowed(t, running) {
  const [id, setId] = useState(null)
  const [game, setGame] = useState(null)                // our own copy: the server forgets old games
  const [line, setLine] = useState({ fens: [START_FEN], sans: [] })
  const [ply, setPly] = useState(0)
  const all = t ? [...t.games, ...t.finished] : []
  const now = all.find((g) => g.id === id)
  const begin = (g) => { setId(g.id); setGame(g); setLine({ fens: [START_FEN], sans: [] }); setPly(g.end ? 0 : Math.max(0, g.moves.length - 2)) }

  useEffect(() => { if (now && (now.moves.length !== game?.moves.length || now.end !== game?.end)) setGame(now) }, [now, game])
  useEffect(() => { if (running && !id && t.games.length) begin(t.games[0]) }, [running, id, t])
  useEffect(() => { if (!running) { setId(null); setGame(null); setPly(0) } }, [running])

  const count = game?.moves.length ?? 0
  useEffect(() => {
    if (!count) return undefined
    const c = new AbortController()
    positionOf({ moves: game.moves }, c.signal).then((p) => setLine({ fens: p.fens, sans: p.san })).catch(() => {})
    return () => c.abort()
  }, [id, count]) // eslint-disable-line react-hooks/exhaustive-deps

  const known = line.fens.length - 1
  const caught = ply >= count
  // a game this worker dropped without telling us how it ended: treat it as over
  const lost = running && game && !now && caught
  useEffect(() => {
    if (ply >= known) return undefined
    const wait = setTimeout(() => setPly((p) => p + 1), known - ply > 12 ? 160 : 420)
    return () => clearTimeout(wait)
  }, [ply, known])
  const ended = Boolean(game?.end && caught)
  const pool = useRef([])
  pool.current = t?.games || []
  useEffect(() => {
    if (!ended && !lost) return undefined
    const wait = setInterval(() => { const next = pool.current.find((g) => g.id !== id); if (next) begin(next) }, 2600)
    return () => clearInterval(wait)
  }, [ended, lost, id])

  const at = Math.min(ply, known)
  // the network's opinion of the position on the board now, not of where the game has got to
  const values = game?.values || []
  const value = ended && game.end !== 'limit' ? { white: 1, black: -1, draw: 0 }[game.end] : values[Math.min(at, values.length - 1)] ?? 0
  return { value, game: game && { ...game, sans: line.sans.slice(0, at) }, moves: game?.moves || [], fen: line.fens[at], ply: at, ended, follow: (g) => { const x = pool.current.find((y) => y.id === g); if (x) begin(x) } }
}

function Mini({ g, on, onPick }) {
  const [look] = useStored('look', { board: 'walnut', pieces: 'classic' })
  const wood = BOARDS[look.board] || BOARDS.walnut
  const last = g.moves.at(-1)
  const glow = last ? { [last.slice(2, 4)]: { background: 'rgba(214,186,96,.6)' } } : {}
  const name = Number(g.id.split('-')[2]) + 1
  return (
    <button className="mini-board" aria-pressed={on} onClick={onPick} aria-label={`Watch game ${name}, move ${Math.ceil(g.moves.length / 2)}`}>
      <span inert><Chessboard options={{ id: `m${g.id}`, position: g.fen, pieces: pieceSet(look.pieces), allowDragging: false, allowDrawingArrows: false, showNotation: false, showAnimations: false, squareStyles: glow, darkSquareStyle: { backgroundColor: wood.dark }, lightSquareStyle: { backgroundColor: wood.light } }} /></span>
    </button>
  )
}
