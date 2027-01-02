import { read, write } from './store'

// Boards are drawn in CSS, in soft colours that are easy to look at for a long game.
export const BOARDS = {
  green: { name: 'Green', light: '#ecedd3', dark: '#73964f' },
  court: { name: 'Court', light: '#eef0dc', dark: '#4f9479' },
  walnut: { name: 'Walnut', light: '#e8dac3', dark: '#ae8a69' },
  blue: { name: 'Blue', light: '#dfe4e8', dark: '#8098ae' },
  grey: { name: 'Grey', light: '#d9d8cf', dark: '#8f9192' },
  plum: { name: 'Plum', light: '#efe6ee', dark: '#9a6ea6' },
  clay: { name: 'Clay', light: '#f3e6dc', dark: '#c07f63' },
  sea: { name: 'Sea', light: '#e2eef0', dark: '#4f93a6' },
}
export const LOOK = { board: 'green' }
// Three free sets from Lichess. The chosen one is also a mark on <html>, for the styles of the big board.
export const PIECES = { staunty: 'Staunty', maestro: 'Maestro', cburnett: 'Cburnett' }
const chosen = () => (PIECES[read('pieces', 'staunty')] ? read('pieces', 'staunty') : 'staunty')
export const pieceSrc = (p) => `/pieces/${chosen()}/${p}.svg`
export const setPieces = (k) => { write('pieces', k); document.documentElement.dataset.pieces = k }
if (typeof document !== 'undefined') document.documentElement.dataset.pieces = chosen()

// The page around the board. Every choice is a mark on <html>; the styles are in outplay.css.
export const THEMES = { green: 'Green', court: 'Court', graphite: 'Graphite', midnight: 'Midnight', paper: 'Light' }
export const LAYOUT = { theme: 'green', panel: 'right', width: 'medium', board: 'large', coords: true, signs: true }
export const layoutNow = () => ({ ...LAYOUT, ...read('layout', {}) })
const wear = (l) => Object.assign(document.documentElement.dataset, { theme: THEMES[l.theme] ? l.theme : 'green', panel: l.panel, width: l.width, board: l.board, coords: l.coords ? 'on' : 'off', signs: l.signs ? 'on' : 'off' })
export const setLayout = (patch) => { const l = { ...layoutNow(), ...patch }; write('layout', l); wear(l) }
if (typeof document !== 'undefined') wear(layoutNow())
