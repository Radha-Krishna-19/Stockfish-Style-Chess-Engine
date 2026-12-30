// Lichess's "sfx" sound set by Enigmahack (AGPL-3.0-or-later).
const FILES = ['move', 'capture', 'check', 'victory', 'defeat', 'draw']
let ctx = null
const loaded = {}
let on = true
try { on = localStorage.getItem('chess.sound') !== 'off' } catch { /* storage blocked */ }
export const soundOn = () => on
export const setSound = (v) => { on = v; try { localStorage.setItem('chess.sound', v ? 'on' : 'off') } catch { /* ignore */ } }

const load = (kind) => (loaded[kind] ||= fetch(`/sound/${kind}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)))

export async function sound(kind = 'move') {
  if (!on) return
  try {
    if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); for (const f of FILES) load(f).catch(() => {}) }
    const buffer = await load(kind)
    const src = ctx.createBufferSource()
    src.buffer = buffer; src.connect(ctx.destination); src.start()
  } catch { /* audio unavailable */ }
}
