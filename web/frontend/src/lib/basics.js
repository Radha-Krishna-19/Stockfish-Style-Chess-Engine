// The first minutes of chess: one piece at a time, then check and checkmate. [position, the move, title, words]
export const BASICS = [
  ['7k/8/8/3p4/8/8/8/K2R4', 'd1d5', 'The rook', 'It goes straight, as far as you like. Take the pawn.'],
  ['7k/8/6p1/8/8/3B4/8/K7', 'd3g6', 'The bishop', 'It goes along the diagonals and never leaves its colour. Take the pawn.'],
  ['7k/8/1p6/8/8/4Q3/8/K7', 'e3b6', 'The queen', 'She moves like a rook and a bishop together. Take the pawn.'],
  ['7k/8/8/4p3/8/5N2/8/K7', 'f3e5', 'The knight', 'Two squares straight, then one to the side. It jumps over everything. Take the pawn.'],
  ['7k/8/8/3p4/4P3/8/8/K7', 'e4d5', 'The pawn', 'It walks forward one square, but it takes to the side. Take the other pawn.'],
  ['7k/8/8/8/8/2p5/1K6/8', 'b2c3', 'The king', 'One step in any direction. That pawn is attacking him. Take it.'],
  ['6k1/5p2/8/8/8/8/8/K3R3', 'e1e8', 'Check', 'A check attacks the king, and he has to answer. Give check with the rook.'],
  ['6k1/5ppp/8/8/8/8/8/K3R3', 'e1e8', 'Checkmate', 'The same check, but now the king has nowhere to go. That wins the game. Play it.'],
].map(([fen, move, title, words]) => ({ fen: `${fen} w - - 0 1`, move, title, words }))
