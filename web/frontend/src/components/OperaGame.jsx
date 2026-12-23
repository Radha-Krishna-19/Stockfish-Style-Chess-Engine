import { useEffect, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { OPERA } from '../lib/opera'

const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The setup screen's showpiece: Morphy's Opera Game replaying on its own. */
export default function OperaGame() {
  const [ply, setPly] = useState(reduce ? OPERA.fens.length - 1 : 0)
  useEffect(() => {
    if (reduce) return
    const last = OPERA.fens.length - 1
    const id = setTimeout(() => setPly((p) => (p >= last ? 0 : p + 1)), ply === last ? 4200 : ply === 0 ? 1400 : 950)
    return () => clearTimeout(id)
  }, [ply])
  const uci = ply ? OPERA.uci[ply - 1] : null
  const mate = ply === OPERA.fens.length - 1
  const squareStyles = uci ? { [uci.slice(0, 2)]: { background: 'rgba(235,199,126,.38)' }, [uci.slice(2, 4)]: { background: 'rgba(235,199,126,.55)' } } : {}
  if (mate) squareStyles.e8 = { background: 'radial-gradient(circle, rgba(179,38,30,.9) 30%, rgba(179,38,30,0) 75%)' }
  return (
    <figure className="opera" aria-label="The Opera Game, replaying">
      <div className="opera-board">
        <Chessboard options={{
          id: 'opera', position: OPERA.fens[ply], allowDragging: false, showNotation: false, squareStyles,
          animationDurationInMs: 420,
          darkSquareStyle: { backgroundColor: '#a47b55' }, lightSquareStyle: { backgroundColor: '#efe4cc' },
          boardStyle: { borderRadius: 4 },
        }} />
      </div>
      <figcaption>
        <span className="opera-move">{ply ? `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'} ${OPERA.san[ply - 1]}` : 'Paris, 1858'}</span>
        <span className="muted small">Morphy vs the Duke of Brunswick and Count Isouard — the Opera Game{mate ? ' · checkmate in 17' : ''}</span>
        <span className="opera-track" aria-hidden="true"><i style={{ width: `${(ply / (OPERA.fens.length - 1)) * 100}%` }} /></span>
      </figcaption>
    </figure>
  )
}
