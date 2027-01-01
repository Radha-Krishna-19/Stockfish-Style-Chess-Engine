import { read, write } from './store'

// Boards are drawn in CSS, in soft colours that are easy to look at for a long game.
export const BOARDS = {
  green: { name: 'Green', light: '#e6e4d2', dark: '#7f9a72' },
  walnut: { name: 'Walnut', light: '#e8dac3', dark: '#ae8a69' },
  blue: { name: 'Blue', light: '#dfe4e8', dark: '#8098ae' },
  grey: { name: 'Grey', light: '#d9d8cf', dark: '#8f9192' },
}
export const LOOK = { board: 'green' }
// Three free sets from Lichess. The chosen one is also a mark on <html>, for the styles of the big board.
export const PIECES = { staunty: 'Staunty', maestro: 'Maestro', cburnett: 'Cburnett' }
const chosen = () => (PIECES[read('pieces', 'staunty')] ? read('pieces', 'staunty') : 'staunty')
export const pieceSrc = (p) => `/pieces/${chosen()}/${p}.svg`
export const setPieces = (k) => { write('pieces', k); document.documentElement.dataset.pieces = k }
if (typeof document !== 'undefined') document.documentElement.dataset.pieces = chosen()
