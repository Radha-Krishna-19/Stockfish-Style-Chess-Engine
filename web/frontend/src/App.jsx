import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { getBestMove, getPosition } from './lib/api'
import { START_FEN, formatScore, moveFor, movePairs, resultText, targetsFrom, whiteShare } from './lib/game'

const LEVELS = [
  ['beginner', 'Beginner'],
  ['casual', 'Casual'],
  ['club', 'Club'],
  ['strong', 'Strong'],
]

const LAST = { background: 'rgba(247, 232, 150, 0.55)' }
const CHECK = { background: 'radial-gradient(circle, rgba(215,90,80,.95) 0%, rgba(215,90,80,.35) 55%, transparent 75%)' }
const DOT = { background: 'radial-gradient(circle, rgba(30,24,18,.34) 22%, transparent 24%)' }
const CAPTURE = { background: 'radial-gradient(circle, transparent 58%, rgba(30,24,18,.34) 60%)' }
const PICKED = { background: 'rgba(222, 178, 96, 0.6)' }

export default function App() {
  const [moves, setMoves] = useState([])
  const [pos, setPos] = useState(null)          // the engine's description of the current position
  const [human, setHuman] = useState('white')
  const [level, setLevel] = useState('casual')
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState('')
  const [score, setScore] = useState(null)      // centipawns, White's point of view
  const [info, setInfo] = useState(null)        // what the engine did on its last move
  const [picked, setPicked] = useState(null)
  const abortRef = useRef(null)

  const fen = pos ? pos.fen : START_FEN
  const over = Boolean(pos && pos.result)
  const myTurn = pos && pos.turn === human && !over && !thinking
  const lastMove = moves.length ? moves[moves.length - 1] : null

  // Whenever the move list changes, ask the engine what the position is.
  useEffect(() => {
    const ctl = new AbortController()
    getPosition(moves, ctl.signal)
      .then((p) => { setPos(p); setError('') })
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => ctl.abort()
  }, [moves])

  // When it is the engine's turn, ask it to move.
  useEffect(() => {
    if (!pos || over || pos.turn === human || thinking) return
    const ctl = new AbortController()
    abortRef.current = ctl
    setThinking(true)
    getBestMove(moves, level, ctl.signal)
      .then((r) => {
        setScore(r.score_cp)
        setInfo({ san: r.move_san, depth: r.depth, nodes: r.nodes, ms: r.ms })
        setMoves((m) => [...m, r.move])
        setError('')
      })
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => setThinking(false))
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, human])

  const play = useCallback((uci) => {
    setPicked(null)
    setMoves((m) => [...m, uci])
  }, [])

  const newGame = (color) => {
    abortRef.current?.abort()
    setThinking(false)
    setPicked(null)
    setScore(null)
    setInfo(null)
    setPos(null)
    setMoves([])
    setHuman(color)
  }

  const undo = () => {
    if (thinking || moves.length === 0) return
    // take back the engine's reply and your own move
    setMoves((m) => m.slice(0, pos && pos.turn === human ? -2 : -1))
    setScore(null)
    setPicked(null)
  }

  const legal = pos ? pos.legal : []
  const targets = picked ? targetsFrom(legal, picked) : []

  const squareStyles = useMemo(() => {
    const s = {}
    if (lastMove) { s[lastMove.slice(0, 2)] = LAST; s[lastMove.slice(2, 4)] = LAST }
    if (pos && pos.in_check) {
      const king = findKing(fen, pos.turn)
      if (king) s[king] = CHECK
    }
    if (picked) {
      s[picked] = PICKED
      for (const t of targets) s[t] = occupied(fen, t) ? CAPTURE : DOT
    }
    return s
  }, [lastMove, pos, picked, targets, fen])

  const options = {
    id: 'main-board',
    position: fen,
    boardOrientation: human,
    allowDragging: Boolean(myTurn),
    canDragPiece: ({ piece }) => Boolean(myTurn) && piece.pieceType[0] === (human === 'white' ? 'w' : 'b'),
    onPieceDrop: ({ sourceSquare, targetSquare }) => {
      if (!myTurn || !targetSquare) return false
      const uci = moveFor(legal, sourceSquare, targetSquare)
      if (!uci) return false
      play(uci)
      return true
    },
    onSquareClick: ({ square, piece }) => {
      if (!myTurn) return
      if (picked) {
        const uci = moveFor(legal, picked, square)
        if (uci) return play(uci)
      }
      const mine = piece && piece.pieceType[0] === (human === 'white' ? 'w' : 'b')
      setPicked(mine && picked !== square ? square : null)
    },
    squareStyles,
    boardStyle: { borderRadius: 6, boxShadow: '0 30px 60px -30px rgba(0,0,0,.8)' },
    darkSquareStyle: { backgroundColor: '#a67c58' },
    lightSquareStyle: { backgroundColor: '#eee2c8' },
    animationDurationInMs: 180,
    allowDrawingArrows: false,
    showNotation: true,
  }

  let status = 'Loading…'
  if (error) status = error
  else if (over) status = resultText(pos.result, pos.winner)
  else if (thinking) status = 'Engine is thinking…'
  else if (pos) status = (myTurn ? 'Your move' : 'Waiting') + (pos.in_check ? ' — check!' : '')

  const share = whiteShare(score)
  const rows = movePairs(pos ? pos.san : [])

  return (
    <main className="shell">
      <header className="top">
        <p className="eyebrow">Python engine · FastAPI · React</p>
        <h1>Chess <span>Engine</span></h1>
      </header>

      <section className="stage">
        <div className="eval" role="img" aria-label={`Evaluation ${formatScore(score)}`}>
          <div className="eval-white" style={{ height: `${share * 100}%` }} />
          <span className="eval-num">{formatScore(score)}</span>
        </div>

        <div className="board" data-testid="board">
          <Chessboard options={options} />
          {over && (
            <div className="result" role="dialog" aria-labelledby="result-title">
              <div className="result-card">
                <p className="eyebrow">Game over</p>
                <h2 id="result-title">{resultText(pos.result, pos.winner)}</h2>
                <p className="muted">{Math.ceil(pos.san.length / 2)} {Math.ceil(pos.san.length / 2) === 1 ? 'move' : 'moves'}{pos.winner ? ` · ${pos.winner === human ? 'you won' : 'the engine won'}` : ''}</p>
                <div className="btns">
                  <button onClick={() => newGame('white')}>Play White</button>
                  <button onClick={() => newGame('black')}>Play Black</button>
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className="side">
          <p className={`status ${error ? 'bad' : ''}`} role="status" aria-live="polite">{status}</p>
          {info && (
            <p className="engine-info" aria-label="What the engine did">
              Engine played <b>{info.san}</b>: searched {info.nodes.toLocaleString('en-IN')} positions to depth {info.depth} in {(info.ms / 1000).toFixed(2)} s
            </p>
          )}

          <div className="moves" aria-label="Moves">
            {rows.length === 0 && <p className="muted">Moves appear here.</p>}
            {rows.map((r) => (
              <div className="row" key={r.n}><span className="n">{r.n}.</span><span>{r.white}</span><span>{r.black}</span></div>
            ))}
          </div>

          <div className="controls">
            <label>Strength
              <select value={level} onChange={(e) => setLevel(e.target.value)} disabled={thinking}>
                {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <div className="btns">
              <button onClick={() => newGame('white')}>New game · White</button>
              <button onClick={() => newGame('black')}>New game · Black</button>
              <button className="ghost" onClick={undo} disabled={thinking || moves.length === 0}>Undo</button>
            </div>
          </div>
        </aside>
      </section>

      <footer className="foot">
        All rules and the AI run in a Python engine on the server; this page only draws the board.
        Board by <a href="https://github.com/Clariity/react-chessboard" rel="noopener noreferrer">react-chessboard</a>.
      </footer>
    </main>
  )
}

// --- tiny FEN helpers (drawing only; the engine decides legality) ---
function occupied(fen, square) {
  const rows = fen.split(' ')[0].split('/')
  const file = square.charCodeAt(0) - 97
  const row = rows[8 - Number(square[1])]
  let c = 0
  for (const ch of row) {
    if (/\d/.test(ch)) c += Number(ch)
    else { if (c === file) return true; c += 1 }
    if (c > file) return false
  }
  return false
}

function findKing(fen, side) {
  const rows = fen.split(' ')[0].split('/')
  const target = side === 'white' ? 'K' : 'k'
  for (let r = 0; r < 8; r++) {
    let c = 0
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) c += Number(ch)
      else { if (ch === target) return String.fromCharCode(97 + c) + (8 - r); c += 1 }
    }
  }
  return null
}
