// Wooden piece sounds, synthesised (no audio files): a short filtered noise knock.
let ctx = null
let on = true
try { on = localStorage.getItem('chess.sound') !== 'off' } catch { /* storage blocked */ }
export const soundOn = () => on
export const setSound = (v) => { on = v; try { localStorage.setItem('chess.sound', v ? 'on' : 'off') } catch { /* ignore */ } }

export function sound(kind = 'move') {
  if (!on) return
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)()
    const t = ctx.currentTime
    const knock = (at, freq, gain, len) => {
      const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate)
      const d = buf.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6)
      const src = ctx.createBufferSource(); src.buffer = buf
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 3
      const g = ctx.createGain(); g.gain.value = gain
      src.connect(f).connect(g).connect(ctx.destination); src.start(t + at)
    }
    if (kind === 'capture') { knock(0, 900, 1.4, 0.08); knock(0.05, 600, 1.1, 0.1) }
    else if (kind === 'check') { knock(0, 1200, 1.2, 0.07); knock(0.09, 1500, 0.9, 0.07) }
    else if (kind === 'end') { knock(0, 500, 1.2, 0.18); knock(0.16, 380, 1, 0.22) }
    else knock(0, 1000, 1.1, 0.07)
  } catch { /* audio unavailable */ }
}
