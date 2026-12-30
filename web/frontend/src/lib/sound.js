// Recorded wood knocks by Kenney (CC0). Several takes of each, so it never sounds like a machine.
const TAKES = { move: 5, capture: 5, check: 1, end: 1 }
let ctx = null, last = -1
const loaded = {}
let on = true
try { on = localStorage.getItem('chess.sound') !== 'off' } catch { /* storage blocked */ }
export const soundOn = () => on
export const setSound = (v) => { on = v; try { localStorage.setItem('chess.sound', v ? 'on' : 'off') } catch { /* ignore */ } }
const load = (name) => (loaded[name] ||= fetch(`/sound/wood/${name}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)))

export async function sound(kind = 'move') {
  if (!on) return
  try {
    if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); for (const [k, n] of Object.entries(TAKES)) for (let i = 0; i < n; i++) load(n > 1 ? k + i : k).catch(() => {}) }
    if (ctx.state === 'suspended') ctx.resume()
    let i = Math.floor(Math.random() * TAKES[kind])
    if (TAKES[kind] > 1 && i === last) i = (i + 1) % TAKES[kind]
    last = i
    const src = ctx.createBufferSource()
    src.buffer = await load(TAKES[kind] > 1 ? kind + i : kind)
    src.connect(ctx.destination); src.start()
  } catch { /* audio unavailable */ }
}
export const soundFor = (san, over) => sound(over ? 'end' : san.includes('+') ? 'check' : san.includes('x') ? 'capture' : 'move')
