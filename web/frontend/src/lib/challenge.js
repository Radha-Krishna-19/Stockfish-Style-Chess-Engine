// What you may use during a game. Three ready choices, and every switch can also be set on its own.
export const HELPS = [
  ['undo', 'Take-backs', 'Undo your last move'],
  ['hints', 'Hints', 'Ask for the best move, or for a trap'],
  ['bar', 'Evaluation bar', 'Shows who is better'],
  ['lines', 'Engine lines', 'The best moves, as you play'],
  ['signs', 'Move signs', 'The coach marks each move'],
]
export const LEVELS = [
  { id: 'real', name: 'Real game', text: 'No help at all', help: { undo: false, hints: false, bar: false, lines: false, signs: false } },
  { id: 'practice', name: 'Practice', text: 'Hints and take-backs', help: { undo: true, hints: true, bar: false, lines: false, signs: false } },
  { id: 'guided', name: 'Guided', text: 'The coach sits beside you', help: { undo: true, hints: true, bar: true, lines: false, signs: true } },
]
export const FREE = LEVELS[1].help                       // games saved before these choices, and opening lessons
/** The ready choice these switches add up to, or null for a mix of your own. */
export const levelOf = (help) => LEVELS.find((l) => HELPS.every(([k]) => Boolean(help[k]) === l.help[k])) || null
/** Was anything on that tells you about the position? Such a game says little about your own strength. */
export const assisted = (help) => Boolean(help && (help.bar || help.lines || help.signs))
