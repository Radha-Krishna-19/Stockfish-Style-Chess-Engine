import { useState } from 'react'
import { analyse } from '../lib/api'

const PERFT = [
  ['Start position', [[1, 20], [2, 400], [3, 8902], [4, 197281]]],
  ['Kiwipete', [[1, 48], [2, 2039], [3, 97862]]],
  ['Position 3', [[1, 14], [2, 191], [3, 2812], [4, 43238]]],
  ['Position 4', [[1, 6], [2, 264], [3, 9467]]],
  ['Position 5', [[1, 44], [2, 1486], [3, 62379]]],
  ['Position 6', [[1, 46], [2, 2079], [3, 89890]]],
]
const PARTS = [
  ['Move generation', 'Every rule written by hand: castling through check, en passant, promotion, pins. Checked against the published perft counts below.'],
  ['Search', 'Iterative deepening negamax with alpha-beta and principal-variation search, aspiration windows, and quiescence search so it does not stop in the middle of a capture sequence.'],
  ['Pruning', 'Null-move pruning (turned off in king-and-pawn endings, where it is unsound) and late move reductions for moves that ordering says are unlikely to matter.'],
  ['Memory', 'A Zobrist-hashed transposition table, so a position reached by a different move order is not searched twice. Killer moves and a history table order the rest.'],
  ['Evaluation', 'Material, piece-square tables that change in the endgame, pawn structure (doubled and isolated pawns), a pawn shield for king safety, and mobility.'],
  ['Opening book', 'Named lines looked up by position, so transpositions are recognised. Bots pick among them by taste and avoid the ones they played recently.'],
  ['The coach', 'Stockfish, running in your browser, says how good each move is. The words are this project\'s own: every sentence is built from something measured on the board: a capture, a fork, a piece aimed at the king.'],
  ['Maia', 'Neural networks from the University of Toronto and Microsoft Research, trained on millions of human games to predict the move a person of a given rating would play. This project runs them with its own numpy code. The coach also uses them to say how many people would have found a move.'],
  ['Zero', 'A separate player: a small neural network and Monte Carlo tree search, trained only by playing itself. Written first in Python, then in C, which looks at about 50,000 positions a second inside your browser.'],
]

export default function Engine() {
  const [bench, setBench] = useState(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try { const a = await analyse({ moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'], movetime_ms: 2000 }); setBench(a) } finally { setBusy(false) }
  }
  return (
    <section className="page mid">
      <header><h1>About</h1><p className="lead">A chess engine in Python, with Maia for human play and Stockfish for analysis.</p></header>
      <div className="folds">
        {PARTS.map(([t, d]) => <details key={t}><summary>{t}</summary><p>{d}</p></details>)}
        <details><summary>Are the rules right?</summary>
          <p>These are published counts of every legal line from six test positions. The tests check that the engine gets each one exactly.</p>
          <table className="perft"><thead><tr><th>Position</th><th>Depth</th><th>Positions</th></tr></thead>
            <tbody>{PERFT.flatMap(([n, rows]) => rows.map(([d, c], i) => <tr key={n + d}><td>{i ? '' : n}</td><td>{d}</td><td>{c.toLocaleString('en-IN')}</td></tr>))}</tbody></table></details>
        <details><summary>How fast is it?</summary>
          <p>The Python engine searches thousands of positions a second. Stockfish, in C++, searches millions.</p>
          <button className="go" onClick={run} disabled={busy}>{busy ? 'Searching…' : 'Measure it'}</button>
          {bench && (
            <dl className="bench">
              <div><dt>Positions</dt><dd>{bench.nodes.toLocaleString('en-IN')}</dd></div>
              <div><dt>Per second</dt><dd>{Math.round(bench.nodes / Math.max(0.001, bench.ms / 1000)).toLocaleString('en-IN')}</dd></div>
              <div><dt>Depth</dt><dd>{bench.depth}</dd></div>
              <div><dt>Best move</dt><dd>{bench.best_san}</dd></div>
            </dl>)}</details>
      </div>
    </section>
  )
}
