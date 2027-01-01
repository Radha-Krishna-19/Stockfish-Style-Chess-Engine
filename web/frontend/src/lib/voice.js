import { read, write } from './store'
import { spoken } from './vision'

// The computer's own voice reads moves aloud. Nothing is sent anywhere.
const can = typeof window !== 'undefined' && 'speechSynthesis' in window
let on = read('voice', true)
export const voiceOn = () => can && on
export const hasVoice = can
export const setVoice = (v) => { on = v; write('voice', v); if (!v && can) speechSynthesis.cancel() }
export function say(text, { now = true } = {}) {
  if (!can || !on) return
  try {
    if (now) speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'en-GB'; u.rate = 0.95
    speechSynthesis.speak(u)
  } catch { /* no voice installed */ }
}
export const hush = () => { if (can) speechSynthesis.cancel() }
export const sayMove = (san, options) => say(spoken(san), options)
