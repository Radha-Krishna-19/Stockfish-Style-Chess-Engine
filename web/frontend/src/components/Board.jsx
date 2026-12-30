import { useEffect, useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { moveFor, targetsFrom } from '../lib/game'
import { LABEL } from '../lib/review'
import { useStored } from '../lib/store'
import { BOARDS, pieceSet } from '../lib/theme'

const LAST = { background: 'rgba(214, 186, 96, 0.5)' }
const CHECK = { background: 'radial-gradient(circle, rgba(179,38,30,.9) 0%, rgba(179,38,30,.35) 55%, transparent 75%)' }
const DOT = { background: 'radial-gradient(circle, rgba(40,28,18,.32) 21%, transparent 23%)' }
const CAPTURE = { background: 'radial-gradient(circle, transparent 57%, rgba(40,28,18,.32) 59%)' }
const PICKED = { background: 'rgba(214, 170, 80, 0.62)' }
const PREMOVE = { background: 'rgba(176, 58, 46, 0.55)' }

// The piece letter standing on a square ('P', 'n', ...), or null.
export function pieceOn(fen, square) {
  const file = square.charCodeAt(0) - 97
  let c = 0
  for (const ch of fen.split(' ')[0].split('/')[8 - Number(square[1])]) {
    if (/\d/.test(ch)) { c += Number(ch); if (c > file) return null } else { if (c === file) return ch; c += 1 }
  }
  return null
}

export function findKing(fen, side) {
  const target = side === 'white' ? 'K' : 'k'
  for (let r = 1; r <= 8; r++) for (const f of 'abcdefgh') if (pieceOn(fen, f + r) === target) return f + r
  return null
}

/**
 * fen, orientation, legal (UCI list) and canMove(colourLetter) decide what the user may do.
 * onMove(uci) gets a legal move; promotions ask which piece.
 * While the opponent thinks, premoveFor names the colour that may queue a move, and
 * onPremove gets {from, to} or null.
 */
export default function Board({ id = 'board', fen, orientation = 'white', legal = [], canMove = () => false, onMove, lastMove, inCheck, turn, arrows = [], marks, badges = [], premoveFor = null, premove = null, onPremove }) {
  const [picked, setPicked] = useState(null)
  const [promo, setPromo] = useState(null)        // {from, to}
  const [look] = useStored('look', { board: 'walnut', pieces: 'classic' })
  const wood = BOARDS[look.board] || BOARDS.walnut
  useEffect(() => { setPicked(null); setPromo(null) }, [fen])

  const styles = useMemo(() => {
    const s = {}
    if (lastMove) { s[lastMove.slice(0, 2)] = LAST; s[lastMove.slice(2, 4)] = LAST }
    if (inCheck) { const k = findKing(fen, turn); if (k) s[k] = CHECK }
    if (picked) { s[picked] = premoveFor ? PREMOVE : PICKED; if (!premoveFor) for (const t of targetsFrom(legal, picked)) s[t] = pieceOn(fen, t) ? CAPTURE : DOT }
    if (premove) { s[premove.from] = PREMOVE; s[premove.to] = PREMOVE }
    return { ...s, ...marks }
  }, [lastMove, inCheck, fen, turn, picked, legal, marks, premove, premoveFor])

  const tryMove = (from, to) => {
    if (premoveFor) {
      setPicked(null)
      if (from === to) return false
      onPremove?.({ from, to }); return false
    }
    if (legal.includes(from + to + 'q')) { setPromo({ from, to }); setPicked(null); return false }
    const uci = moveFor(legal, from, to)
    if (!uci) return false
    setPicked(null); onMove?.(uci); return true
  }
  const mayMove = (colour) => (premoveFor ? colour === premoveFor[0] : canMove(colour) && colour === (turn === 'white' ? 'w' : 'b'))

  const options = {
    id,
    position: fen,
    pieces: pieceSet(look.pieces),
    boardOrientation: orientation,
    allowDragging: true,
    canDragPiece: ({ piece }) => mayMove(piece.pieceType[0]),
    onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
    onSquareClick: ({ square, piece }) => {
      if (premove && !picked) { onPremove?.(null) }
      const mine = piece && mayMove(piece.pieceType[0])
      if (picked && !mine) { tryMove(picked, square); setPicked(null); return }
      setPicked(mine && picked !== square ? square : null)
    },
    squareStyles: styles,
    arrows,
    allowDrawingArrows: true,
    boardStyle: { borderRadius: 2 },
    darkSquareStyle: { backgroundColor: wood.dark },
    lightSquareStyle: { backgroundColor: wood.light },
    animationDurationInMs: 220,
    showNotation: true,
  }
  const at = (square) => {
    const f = square.charCodeAt(0) - 97, r = Number(square[1]) - 1
    return { left: `${((orientation === 'white' ? f : 7 - f) + 1) * 12.5}%`, top: `${(orientation === 'white' ? 7 - r : r) * 12.5}%` }
  }

  return (
    <div className="board-wrap">
      <Chessboard options={options} />
      {badges.map((b) => {
        const l = LABEL[b.label]
        return <span key={b.key} className={`sq-badge ${b.square[1] === (orientation === 'white' ? '8' : '1') ? 'edge-t' : ''} ${b.square[0] === (orientation === 'white' ? 'h' : 'a') ? 'edge-r' : ''}`} style={{ ...at(b.square), background: l.color, color: l.ink }} role="img" aria-label={l.name}>{l.icon}</span>
      })}
      {promo && (
        <div className="promo" role="dialog" aria-label="Promote pawn to">
          {['q', 'r', 'b', 'n'].map((p) => (
            <button key={p} autoFocus={p === 'q'} onClick={() => { onMove?.(promo.from + promo.to + p); setPromo(null) }} aria-label={{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[p]}>
              {{ q: '♛', r: '♜', b: '♝', n: '♞' }[p]}
            </button>
          ))}
          <button className="text" onClick={() => setPromo(null)}>Cancel</button>
        </div>
      )}
    </div>
  )
}

/** Stands beside the board on a wide screen and lies above it on a phone. */
export function EvalBar({ cp, orientation = 'white', label }) {
  const share = cp == null ? 0.5 : 1 / (1 + Math.exp(-Math.max(-2000, Math.min(2000, cp)) / 400))
  return (
    <div className={`evalbar ${orientation === 'black' ? 'flip' : ''}`} style={{ '--share': `${(share * 100).toFixed(1)}%` }} role="img" aria-label={`Evaluation ${label}`}>
      <div className="evalbar-white" />
      <span className={share >= 0.5 ? 'w' : 'b'}>{String(label).replace(/^[+-]/, '').replace('Mate', 'M')}</span>
    </div>
  )
}
