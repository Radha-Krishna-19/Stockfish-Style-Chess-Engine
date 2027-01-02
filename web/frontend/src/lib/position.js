import { positionOf, sanToUci } from './api'
import { fromPgn, splitPgn } from './importer'
import { START_FEN } from './game'

export const isFen = (text) => /^([1-8pnbrqk]+\/){7}[1-8pnbrqk]+(\s|$)/i.test(text.trim())
/** {root, moves, names}. Throws an Error with words for the reader. */
export async function readPaste(text) {
  const t = text.trim()
  if (isFen(t)) {
    const fen = [...t.split(/\s+/), ...['w', '-', '-', '0', '1'].slice(t.split(/\s+/).length - 1)].join(' ')
    try { await positionOf({ fen }) } catch { throw new Error('That position is not possible. Check the FEN.') }
    return { root: fen, moves: [], names: null }
  }
  const pgn = splitPgn(t)[0]
  if (!pgn) throw new Error('There is no game or position in that text.')
  const g = fromPgn(pgn), root = pgn.match(/\[FEN "([^"]+)"\]/)?.[1] || START_FEN
  let r
  try { r = await sanToUci(g.sans, root) } catch (e) { throw /^Move 1\. /.test(e.message) ? new Error('There is no game or position in that text.') : e }      // otherwise it says which move is wrong
  return { root, moves: r.moves, names: /\[White "/.test(pgn) ? `${g.white} – ${g.black}` : null }
}
