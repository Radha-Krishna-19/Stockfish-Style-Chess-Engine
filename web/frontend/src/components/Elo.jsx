import { MAX, MIN, STEP } from '../lib/opponents'
/** Slide to set how strong the opponent is. */
export default function Elo({ value, onChange, label = 'Opponent rating' }) {
  const v = Math.min(MAX, Math.max(MIN, value))
  return <input className="elo" type="range" min={MIN} max={MAX} step={STEP} value={v} aria-label={label} aria-valuetext={v === MAX ? 'Maximum' : String(v)} style={{ '--at': (v - MIN) / (MAX - MIN) }} onChange={(e) => onChange(Number(e.target.value))} />
}
