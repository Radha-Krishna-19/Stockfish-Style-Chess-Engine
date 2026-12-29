import { defaultPieces } from 'react-chessboard'

export const BOARDS = {
  walnut: { name: 'Walnut', light: '#efe4cc', dark: '#a47b55' },
  baize: { name: 'Baize', light: '#ece9d2', dark: '#5f7f56' },
  slate: { name: 'Slate', light: '#dfe3e6', dark: '#6f8494' },
  rosewood: { name: 'Rosewood', light: '#f0dcc6', dark: '#94504a' },
}

// The same shapes in different woods. `w`/`b` are the fills of the two armies.
export const PIECES = {
  classic: { name: 'Classic', w: '#ffffff', b: '#000000' },
  boxwood: { name: 'Boxwood', w: '#f7dfae', b: '#3a2417' },
  ember: { name: 'Ember', w: '#fff4e2', b: '#7a1f18' },
}

const made = {}
export function pieceSet(id) {
  const t = PIECES[id] || PIECES.classic
  if (id === 'classic' || !PIECES[id]) return defaultPieces
  made[id] ||= Object.fromEntries(Object.entries(defaultPieces).map(([k, draw]) => [k, (p) => draw({ ...p, fill: k[0] === 'w' ? t.w : t.b })]))
  return made[id]
}
