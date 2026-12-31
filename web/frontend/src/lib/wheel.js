import { useEffect, useLayoutEffect, useRef } from 'react'

const NOTCH = 40, REST = 45          // wheel travel that counts as one move; shortest time between moves, in ms

/** Turn wheel travel into single steps: a mouse notch is one move, a trackpad swipe a few. */
export function wheelSteps(state, dy, now) {
  if (now - state.at > 250 || Math.sign(dy) !== Math.sign(state.sum)) state.sum = 0
  state.sum += dy
  const ready = Math.abs(state.sum) >= NOTCH && now - state.stepped >= REST
  state.at = now
  if (!ready) return 0
  state.sum = 0; state.stepped = now
  return Math.sign(dy)
}

/** Scrolling over the board or the move list goes through the moves. Put the ref on the whole stage. */
export function useWheel(step) {
  const ref = useRef(null), go = useRef(step)
  go.current = step
  useEffect(() => {
    const el = ref.current, state = { sum: 0, at: 0, stepped: 0 }
    if (!el) return
    const turn = (e) => {
      // on a phone-width window the page itself must scroll
      if (e.ctrlKey || !e.deltaY || innerWidth <= 900 || e.target.closest('.finish') || !e.target.closest('.board-col, .evalbar, .moves, .steps')) return
      e.preventDefault()
      const d = wheelSteps(state, e.deltaMode ? e.deltaY * 40 : e.deltaY, e.timeStamp)
      if (d) go.current(d)
    }
    el.addEventListener('wheel', turn, { passive: false })
    return () => el.removeEventListener('wheel', turn)
  }, [])
  return ref
}

/** Text above the move list may get longer but never shorter, so the list under it stays still. */
export function useSteady() {
  const ref = useRef(null), most = useRef(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || innerWidth <= 900) return
    el.style.minHeight = ''; most.current = Math.max(most.current, el.offsetHeight); el.style.minHeight = `${most.current}px`
  })
  return ref
}
