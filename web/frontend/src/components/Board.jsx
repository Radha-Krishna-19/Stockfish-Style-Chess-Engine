import { useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { moveFor, targetsFrom } from '../lib/game'

// Classic walnut-and-cream board, shared by every page.
const LAST = { background: 'rgba(214, 186, 96, 0.5)' }
const CHECK = { background: 'radial-gradient(circle, rgba(179,38,30,.9) 0%, rgba(179,38,30,.35) 55%, transparent 75%)' }
const DOT = { background: 'radial-gradient(circle, rgba(40,28,18,.32) 21%, transparent 23%)' }
const CAPTURE = { background: 'radial-gradient(circle, transparent 57%, rgba(40,28,18,.32) 59%)' }
const PICKED = { background: 'rgba(214, 170, 80, 0.62)' }

export function occupied(fen, square) {
  const rows = fen.split(' ')[0].split('/')
  const file = square.charCodeAt(0) - 97
  let c = 0
  for (const ch of rows[8 - Number(square[1])]) {
    if (/\d/.test(ch)) c += Number(ch)
    else { if (c === file) return true; c += 1 }
    if (c > file) return false
  }
  return false
}

export function findKing(fen, side) {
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

/**
 * fen, orientation, legal (UCI list) and canMove(colourLetter) decide what the user may do.
 * onMove(uci) gets a legal move; promotions ask which piece.
 */
export default function Board({ id = 'board', fen, orientation = 'white', legal = [], canMove = () => false, onMove, lastMove, inCheck, turn, arrows = [], marks = {}, badge = null }) {
  const [picked, setPicked] = useState(null)
  const [promo, setPromo] = useState(null)        // {from, to}
  const targets = picked ? targetsFrom(legal, picked) : []

  const styles = useMemo(() => {
    const s = {}
    if (lastMove) { s[lastMove.slice(0, 2)] = LAST; s[lastMove.slice(2, 4)] = LAST }
    if (inCheck) { const k = findKing(fen, turn); if (k) s[k] = CHECK }
    if (picked) { s[picked] = PICKED; for (const t of targets) s[t] = occupied(fen, t) ? CAPTURE : DOT }
    return { ...s, ...marks }
  }, [lastMove, inCheck, fen, turn, picked, targets, marks])

  const tryMove = (from, to) => {
    if (legal.includes(from + to + 'q')) { setPromo({ from, to }); setPicked(null); return true }
    const uci = moveFor(legal, from, to)
    if (!uci) return false
    setPicked(null); onMove?.(uci); return true
  }

  const options = {
    id,
    position: fen,
    boardOrientation: orientation,
    allowDragging: true,
    canDragPiece: ({ piece }) => canMove(piece.pieceType[0]),
    onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare && canMove(turn === 'white' ? 'w' : 'b') ? tryMove(sourceSquare, targetSquare) : false),
    onSquareClick: ({ square, piece }) => {
      if (picked && tryMove(picked, square)) return
      const mine = piece && canMove(piece.pieceType[0]) && piece.pieceType[0] === (turn === 'white' ? 'w' : 'b')
      setPicked(mine && picked !== square ? square : null)
    },
    squareStyles: styles,
    arrows,
    allowDrawingArrows: true,
    boardStyle: { borderRadius: 2, boxShadow: '0 1px 0 rgba(0,0,0,.08), 0 24px 48px -28px rgba(40,28,18,.55)' },
    darkSquareStyle: { backgroundColor: '#a47b55' },
    lightSquareStyle: { backgroundColor: '#efe4cc' },
    animationDurationInMs: 260,
    showNotation: true,
  }

  return (
    <div className="board-wrap">
      <Chessboard options={options} />
      {badge && (() => {
        // pin the move-quality icon to the top-right corner of the square it landed on
        const f = badge.square.charCodeAt(0) - 97, r = Number(badge.square[1]) - 1
        const col = orientation === 'white' ? f : 7 - f, row = orientation === 'white' ? 7 - r : r
        return (
          <span key={badge.key} className="sq-badge" style={{ left: `${(col + 1) * 12.5}%`, top: `${row * 12.5}%`, background: badge.color }} aria-hidden="true">
            {badge.icon}
          </span>
        )
      })()}
      {promo && (
        <div className="promo" role="dialog" aria-label="Promote pawn to">
          {['q', 'r', 'b', 'n'].map((p) => (
            <button key={p} onClick={() => { onMove?.(promo.from + promo.to + p); setPromo(null) }} aria-label={{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[p]}>
              {{ q: '♛', r: '♜', b: '♝', n: '♞' }[p]}
            </button>
          ))}
          <button className="ghost" onClick={() => setPromo(null)}>Cancel</button>
        </div>
      )}
    </div>
  )
}

export function EvalBar({ cp, orientation = 'white', label }) {
  const share = cp == null ? 0.5 : 1 / (1 + Math.exp(-Math.max(-2000, Math.min(2000, cp)) / 400))
  return (
    <div className={`evalbar ${orientation === 'black' ? 'flip' : ''}`} role="img" aria-label={`Evaluation ${label}`}>
      <div className="evalbar-white" style={{ height: `${share * 100}%` }} />
      <span className={`evalbar-num ${share >= 0.5 ? 'w' : 'b'}`}>{label}</span>
    </div>
  )
}
