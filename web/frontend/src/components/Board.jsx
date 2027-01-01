import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Chessground } from 'chessground'
import 'chessground/assets/chessground.base.css'
import { moveFor, START_FEN } from '../lib/game'
import { ahead, asCastle, reach } from '../lib/premove'
import { calm, changed } from '../lib/motion'
import { LABEL } from '../lib/review'
import Arrows from './Arrows'
import Sign from './Sign'
import { useStored } from '../lib/store'
import { BOARDS, LOOK, pieceSrc } from '../lib/theme'

const NONE = []
const full = { w: 'white', b: 'black' }
const pair = (uci) => (uci ? [uci.slice(0, 2), uci.slice(2, 4)] : undefined)

export const useLook = () => {
  const [look, setLook] = useStored('look3', LOOK)
  return [{ board: BOARDS[look.board] ? look.board : LOOK.board }, setLook]
}
const skin = (look) => ({ className: 'cg-wrap', style: { '--light': BOARDS[look.board].light, '--dark': BOARDS[look.board].dark } })

// The board seems to stay while the pages change: a new one starts from the position the last one
// showed, and its pieces glide from there.
let last = null, opened = false
const spot = (p) => (p.style.transform.match(/-?[\d.]+/g) || [0, 0]).map(Number)
/** Turning the board: the pieces travel round the middle, as they do when a real board is turned, and stay upright. */
function turnAround(board) {
  const mid = (board.clientWidth * 7) / 16
  for (const p of board.querySelectorAll('piece')) {
    const [x, y] = spot(p), dx = x - mid, dy = y - mid
    const path = Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (1 - i / 12), c = Math.cos(a), s = Math.sin(a); return { transform: `translate(${mid + dx * c - dy * s}px, ${mid + dx * s + dy * c}px)` } })
    p.animate(path, { duration: 560, easing: 'cubic-bezier(.45,0,.2,1)' })
  }
}
/** The first board of a visit: pieces drop onto the squares as the wave uncovers them. */
function dropIn(board) {
  const one = (board?.clientWidth || 0) / 8
  if (!one) return                    // on a phone the first page has no board to show
  for (const p of board.querySelectorAll('piece')) {
    const [x, y] = spot(p)
    p.animate([{ opacity: 0, transform: `translate(${x}px, ${y - one * 0.55}px)` }, { opacity: 1, offset: 0.5 }, { opacity: 1, transform: `translate(${x}px, ${y}px)` }], { duration: 340, delay: 170 + (x / one + (7 - y / one)) * 30, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'backwards' })
  }
}

/**
 * The board Lichess uses (Chessground), fed by React.
 * legal (UCI list) and canMove(colourLetter) decide what the user may do. onMove(uci) gets a
 * legal move; promotions ask which piece first. While the opponent thinks, premoveFor names
 * the colour that may queue moves; `queue` holds them (UCI) and onQueue gets the new list.
 */
export default function Board({ fen, orientation = 'white', legal = NONE, canMove = () => false, onMove, lastMove, inCheck, turn = 'white', arrows = [], marks, badges = [], premoveFor = null, queue = NONE, onQueue, fallen = null }) {
  const el = useRef(null), cg = useRef(null), now = useRef({})
  const [promo, setPromo] = useState(null)        // {from, to}
  const [drawn, setDrawn] = useState(NONE)        // your own right-click arrows and squares
  const [again, setAgain] = useState(0)           // put the pieces back after a cancelled promotion
  const [opening, setOpening] = useState(!opened && !calm())      // the wave, once per visit
  const [look] = useLook()
  const mover = premoveFor || (['w', 'b'].map((c) => (full[c] === turn && canMove(c) ? full[c] : null)).find(Boolean) ?? undefined)
  const real = fen || last?.fen || START_FEN, planned = queue.join(' ')
  const shown = useMemo(() => (premoveFor && planned ? ahead(real, planned.split(' '), premoveFor).fen : real), [real, planned, premoveFor])
  now.current = { legal, onMove, onQueue, queue, premoveFor, shown }

  const dests = useMemo(() => {
    if (premoveFor) return reach(shown, premoveFor)
    const m = new Map()
    for (const u of legal) { const a = u.slice(0, 2), b = u.slice(2, 4); if (!m.has(a)) m.set(a, []); if (!m.get(a).includes(b)) m.get(a).push(b) }
    return m
  }, [legal, premoveFor, shown])

  // laid out before the first paint, so a new page never shows an empty board
  useLayoutEffect(() => {
    cg.current = Chessground(el.current, {
      ...(last || {}),
      animation: { duration: 180 },
      draggable: { distance: 3, showGhost: true },
      highlight: { lastMove: true, check: true },
      movable: {
        free: false,
        events: {
          after: (from, to) => {
            const { legal: l, onMove: go, queue: q, onQueue: add, premoveFor: side, shown: f } = now.current
            if (side) {
              const uci = asCastle(f, side, from + to)
              if (cg.current.state.pieces.get(to)?.role === 'pawn' && /[18]/.test(to[1])) setPromo({ from, to, queued: true })
              else flushSync(() => add?.([...q, uci]))          // at once: the next premove may be milliseconds away
              return
            }
            if (l.includes(from + to + 'q')) { setPromo({ from, to }); return }
            const uci = moveFor(l, from, to)
            if (uci) go?.(uci)
          },
        },
      },
      drawable: { eraseOnClick: true, onChange: (l) => setDrawn([...l]) },
      premovable: { enabled: false },
    })
    // a right click takes back every premove; with none waiting it draws, as always
    const press = (e) => {
      const { queue: q, onQueue: set, premoveFor: side } = now.current, s = cg.current.state
      if (!side) return
      const p = e.touches?.[0] || e, key = cg.current.getKeyAtDomPos([p.clientX, p.clientY]), mine = key && s.pieces.get(key)?.color === side
      if (e.button === 2 && q.length) { e.stopPropagation(); e.preventDefault(); cg.current.selectSquare(null); flushSync(() => { setPromo(null); set([]) }); return }
      if (e.button === 2) return
      // pressing another of your pieces picks that one up; only a drag premoves onto your own piece
      if (mine && s.selected && s.selected !== key) cg.current.selectSquare(null)
      // no right button on a phone: touch an empty square instead
      else if (e.touches && q.length && !mine && !s.selected) set([])
    }
    const box = el.current
    box.addEventListener('mousedown', press, true); box.addEventListener('touchstart', press, { capture: true, passive: true })
    opened = true
    return () => { box.removeEventListener('mousedown', press, true); box.removeEventListener('touchstart', press, true); cg.current.destroy() }
  }, [])
  useLayoutEffect(() => {
    if (!opening) return undefined
    const id = requestAnimationFrame(() => dropIn(el.current.querySelector('cg-board'))), off = setTimeout(() => setOpening(false), 1100)
    return () => { cancelAnimationFrame(id); clearTimeout(off) }
  }, [opening])

  useEffect(() => { setPromo(null); cg.current.setShapes([]); setDrawn(NONE) }, [fen])
  // the newest signed move colours its own two squares
  const top = badges.find((b) => lastMove && b.square === lastMove.slice(2, 4))
  const tints = JSON.stringify(top ? pair(lastMove).map((s) => [s, `sign-${top.label}`]) : [])
  useLayoutEffect(() => {
    // no position yet means: keep showing the last one
    const next = shown, turned = cg.current.state.orientation !== orientation
    // a whole new position takes a little longer than a move
    const far = !opening && changed(cg.current.getFen(), next) > 5
    last = { fen: real, orientation }
    cg.current.set({
      animation: { duration: far ? 460 : 180, enabled: !calm() },
      fen: next, orientation, turnColor: premoveFor || turn || 'white', check: inCheck && !planned ? turn : false, lastMove: pair(lastMove),
      highlight: { custom: new Map([...JSON.parse(tints), ...(premoveFor && planned ? planned.split(' ').flatMap(pair).map((s) => [s, 'queued']) : []), ...Object.keys(marks || {}).map((s) => [s, 'pointed']), ...drawn.filter((d) => !d.dest).map((d) => [d.orig, 'drawn'])]) },
      movable: { color: mover, dests },
      drawable: { shapes: [...drawn] },          // setting a position would otherwise wipe what you drew
    })
    if (!lastMove) cg.current.set({ lastMove: [] })
    if (turned && !opening && !calm()) requestAnimationFrame(() => { const b = el.current?.querySelector('cg-board'); if (b) turnAround(b) })
  }, [fen, orientation, turn, inCheck, lastMove, marks, mover, dests, premoveFor, real, shown, planned, drawn, tints, again])

  // the king of the side that lost falls over
  useEffect(() => {
    if (!fallen) return undefined
    let fall
    const id = setTimeout(() => {
      const k = el.current.querySelector(`piece.king.${fallen}`)
      if (!k) return
      const [x, y] = spot(k), to = `translate(${x}px, ${y}px)`
      k.style.transformOrigin = '50% 82%'
      fall = k.animate([{ transform: `${to} rotate(0)` }, { transform: `${to} rotate(-9deg)`, offset: 0.25, easing: 'cubic-bezier(.6,0,.9,.5)' }, { transform: `${to} rotate(88deg)`, offset: 0.8, easing: 'ease-out' }, { transform: `${to} rotate(80deg)`, offset: 0.9, easing: 'ease-in' }, { transform: `${to} rotate(86deg)` }], { duration: calm() ? 1 : 720, fill: 'forwards' })
    }, 260)
    return () => { clearTimeout(id); fall?.cancel() }
  }, [fallen, fen, orientation])

  const at = (square) => {
    const f = square.charCodeAt(0) - 97, r = Number(square[1]) - 1
    return { left: `${((orientation === 'white' ? f : 7 - f) + 1) * 12.5}%`, top: `${(orientation === 'white' ? 7 - r : r) * 12.5}%` }
  }
  const { className, style } = skin(look)
  const side = (promo?.queued && premoveFor ? premoveFor : turn) === 'white' ? 'w' : 'b'
  return (
    <div className="board-wrap">
      <div ref={el} className={`${className} manipulable`} style={style} />
      <Arrows black={orientation === 'black'} list={[...arrows.map((a) => ({ from: a.startSquare, to: a.endSquare, kind: a.kind })), ...drawn.filter((d) => d.dest).map((d) => ({ from: d.orig, to: d.dest, kind: 'yours' }))]} />
      {badges.map((b) => {
        const l = LABEL[b.label]
        return <span key={b.key} className={`sq-badge s-${b.label} ${b.square[1] === (orientation === 'white' ? '8' : '1') ? 'edge-t' : ''} ${b.square[0] === (orientation === 'white' ? 'h' : 'a') ? 'edge-r' : ''}`} style={{ ...at(b.square), '--sign': l.color }} role="img" aria-label={l.name}><Sign label={b.label} />{b.label === 'brilliant' && <span className="sparks">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <i key={i} style={{ '--i': i }} />)}</span>}</span>
      })}
      {opening && <div className="wave" aria-hidden="true">{Array.from({ length: 64 }, (_, i) => <i key={i} style={{ '--d': (i % 8) + 7 - (i >> 3) }} />)}</div>}
      {promo && (
        <div className="promo-back" onClick={() => { setPromo(null); setAgain((n) => n + 1) }}>
          <div className={`promo ${(promo.to[1] === '8') === (orientation === 'white') ? '' : 'low'}`} style={{ left: `calc(${at(promo.to).left} - 12.5%)` }} role="dialog" aria-label="Promote pawn to">
            {['q', 'n', 'r', 'b'].map((p) => (
              <button key={p} autoFocus={p === 'q'} onClick={(e) => { e.stopPropagation(); if (promo.queued) onQueue?.([...queue, promo.from + promo.to + p]); else onMove?.(promo.from + promo.to + p); setPromo(null) }} aria-label={{ q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[p]}>
                <img src={pieceSrc(side + p.toUpperCase())} alt="" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** A small board to look at, not to play on. */
export function MiniBoard({ fen, lastMove }) {
  const el = useRef(null), cg = useRef(null)
  const [look] = useLook()
  useEffect(() => { cg.current = Chessground(el.current, { viewOnly: true, coordinates: false, animation: { duration: 150 } }); return () => cg.current.destroy() }, [])
  useEffect(() => { cg.current.set({ fen, lastMove: pair(lastMove) }) }, [fen, lastMove])
  return <span className="mini-wrap"><span ref={el} {...skin(look)} /></span>
}

/** Stands beside the board on a wide screen and lies above it on a phone. */
export function EvalBar({ cp, orientation = 'white', label }) {
  const share = cp == null ? 0.5 : 1 / (1 + Math.exp(-Math.max(-2000, Math.min(2000, cp)) / 400))
  return (
    <div className={`evalbar ${orientation === 'black' ? 'flip' : ''}`} style={{ '--share': `${(share * 100).toFixed(1)}%` }} role="img" aria-label={`Evaluation ${label}`}>
      <div className="evalbar-white" />
      <span className={share >= 0.5 ? 'w' : 'b'}>{String(label).replace(/^[+-]/, '')}</span>
    </div>
  )
}
