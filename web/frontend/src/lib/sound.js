// Recorded wood knocks by Kenney (CC0). Several takes of each, so it never sounds like a machine.
const TAKES = { move: 5, capture: 5, check: 1, end: 1 }
let ctx = null, last = -1
const loaded = {}
let on = true
try { on = localStorage.getItem('chess.sound') !== 'off' } catch { /* storage blocked */ }
export const soundOn = () => on
export const setSound = (v) => { on = v; try { localStorage.setItem('chess.sound', v ? 'on' : 'off') } catch { /* ignore */ } }
const load = (name) => (loaded[name] ||= fetch(`/sound/wood/${name}.mp3`).then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer() }).then((b) => ctx.decodeAudioData(b)).catch((e) => { delete loaded[name]; throw e }))

/** Open the sound card and fetch every take, so the first move is not lost while the speakers wake up. */
let out = null
function ready() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    // the recordings are short and soft: lift them, and let the limiter catch the peaks
    const gain = ctx.createGain(), limit = ctx.createDynamicsCompressor()
    gain.gain.value = 2.2; limit.threshold.value = -6; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.08
    gain.connect(limit).connect(ctx.destination); out = gain
    for (const [k, n] of Object.entries(TAKES)) for (let i = 0; i < n; i++) load(n > 1 ? k + i : k).catch(() => {})
  }
  return ctx.state === 'running' ? null : ctx.resume()
}
// browsers only allow sound after a click or a key
const first = () => { if (on) try { ready()?.catch(() => {}) } catch { /* audio unavailable */ } }
if (typeof window !== 'undefined') for (const e of ['pointerdown', 'keydown']) window.addEventListener?.(e, first, { capture: true, passive: true })

export async function sound(kind = 'move', level = 1) {
  if (!on) return
  try {
    ready()
    let i = Math.floor(Math.random() * TAKES[kind])
    if (TAKES[kind] > 1 && i === last) i = (i + 1) % TAKES[kind]
    last = i
    const src = ctx.createBufferSource()
    src.buffer = await load(TAKES[kind] > 1 ? kind + i : kind)
    const quiet = ctx.createGain(); quiet.gain.value = level
    src.connect(quiet).connect(out); src.start()
  } catch { /* audio unavailable */ }
}
export const soundFor = (san, over) => sound(over ? 'end' : san.includes('+') ? 'check' : san.includes('x') ? 'capture' : 'move')
