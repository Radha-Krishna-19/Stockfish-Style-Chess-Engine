// Boards are drawn in CSS. The pieces are open-licensed sets from Lichess (see README).
export const BOARDS = {
  green: { name: 'Green', light: '#ebecd3', dark: '#6f9455' },
  walnut: { name: 'Walnut', light: '#efdcbb', dark: '#b28762' },
  blue: { name: 'Blue', light: '#e6ebef', dark: '#7795b2' },
  grey: { name: 'Grey', light: '#dcdcda', dark: '#8a8d90' },
}
export const PIECES = { merida: { name: 'Merida' }, cburnett: { name: 'Cburnett' }, mpchess: { name: 'Modern' } }
export const LOOK = { board: 'green', pieces: 'merida' }
export const pieceSrc = (set, p) => `/pieces/${PIECES[set] ? set : LOOK.pieces}/${p}.svg`
