// Playing an ending out: has the result slipped, and is it over? Scores are for the player, in centipawns.
export const LAST = 12               // moves you must hold a draw
const WON = 1100

/** Did that move let the result go? before and after: how you stood. */
export const slipped = (goal, before, after) => (goal === 'win' ? after < 150 && before >= 200 : after < -150 && before > -100)
/** Is there nothing left to prove? */
export const proved = (goal, after, held) => (goal === 'win' ? after >= WON : held >= LAST)
/** The same position on the other wing. Only for positions without castling or en passant. */
export const mirror = (fen) => { const [men, ...rest] = fen.split(' '); return [men.split('/').map((r) => [...r].reverse().join('')).join('/'), ...rest].join(' ') }
export const mirrorSquare = (s) => 'hgfedcba'['abcdefgh'.indexOf(s[0])] + s[1]
/** What a draw is called when it ends the game. */
export const DRAWS = { stalemate: 'Stalemate', draw_repetition: 'The same position three times', draw_fifty_move: 'Fifty moves without progress', draw_insufficient_material: 'Nothing left to mate with' }
