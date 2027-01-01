"""
Rook endgames, the handful that decide most of them: one idea each, a demonstration, then you play it out.

Every position and every demonstrated move is checked against the exact tables (tests/test_rookpawn.py).
A demonstration is a list of (move, what it does); moves of the other side carry no words.
"""

LESSONS = [
    {"id": "third", "name": "The safe rank", "side": "black", "goal": "draw",
     "fen": "4k3/R7/8/3KP3/8/8/8/1r6 b - - 0 1",
     "idea": "Your rook guards your third rank, so his king cannot come forward. He must push the pawn, and then your rook goes behind it and checks.",
     "marks": ["a6", "b6", "c6", "d6", "e6", "f6", "g6", "h6"],
     "demo": [("Rb6", "The rook takes the rank in front of his king."), ("Rh7", ""), ("Rg6", "Just wait along the rank. He has nothing."), ("e6", ""),
              ("Rg1", "The pawn has moved, so his king has no shelter. Now go far behind."), ("Kd6", ""), ("Rd1+", "Check."), ("Ke5", ""), ("Re1+", "And check again. He never escapes, so it is a draw."), ("Kf6", ""), ("Rf1+", "")]},
    {"id": "bridge", "name": "Build a bridge", "side": "white", "goal": "win",
     "fen": "6K1/4k1P1/8/8/8/8/7r/5R2 w - - 0 1",
     "idea": "Your pawn is one step away, but your king stands in front of it and his checks chase you. Bring the rook to the fourth rank first. It will block the last check.",
     "marks": ["a4", "b4", "c4", "d4", "e4", "f4", "g4", "h4"],
     "demo": [("Rf4", "The fourth rank. This is the bridge."), ("Rh1", ""), ("Re4+", "Push his king one file further away."), ("Kd7", ""), ("Kf7", "Now your king comes out."), ("Rf1+", ""), ("Kg6", ""), ("Rg1+", ""),
              ("Kf6", "Walk towards your rook."), ("Rf1+", ""), ("Kg5", ""), ("Rg1+", ""), ("Rg4", "The bridge. No more checks, and the pawn queens.")]},
    {"id": "passive", "name": "Punish a passive rook", "side": "white", "goal": "win",
     "fen": "1r4k1/R7/5PK1/8/8/8/8/8 w - - 0 1",
     "idea": "His rook only sits on the back rank. Then your king, rook and pawn together are too strong: check, and push with check.",
     "marks": ["g7", "h7", "f7"],
     "demo": [("Rg7+", "Check first, so that he must choose a side."), ("Kh8", ""), ("Rh7+", ""), ("Kg8", ""), ("f7+", "The pawn goes forward with check."), ("Kf8", ""), ("Rh8+", "And his king has to leave the rook."), ("Ke7", ""), ("Rxb8", "")]},
    {"id": "cut", "name": "Cut off his king", "side": "white", "goal": "win",
     "fen": "3r4/8/6k1/8/3P4/3K4/8/5R2 w - - 0 1",
     "idea": "Your rook is a wall: his king cannot cross the f-file. While he is shut out, your own king walks up beside the pawn.",
     "marks": ["f2", "f3", "f4", "f5", "f6", "f7", "f8"],
     "demo": [("Kc4", "The king goes first, on the side away from his king."), ("Rc8+", ""), ("Kb5", "Walk towards his rook and the checks run out."), ("Rd8", ""), ("Kc5", ""), ("Rc8+", ""), ("Kb6", ""), ("Rd8", ""),
              ("Rd1", "Your king is far enough. Now the rook pushes from behind."), ("Kf6", ""), ("Kc7", "His rook is chased away."), ("Rd5", ""), ("Kc6", ""), ("Rd8", ""), ("d5", "")]},
    {"id": "short", "name": "The short side", "side": "black", "goal": "draw",
     "fen": "5k2/R7/5K2/5P2/8/8/8/5r2 b - - 0 1",
     "idea": "You have to step aside. Go to the short side of the pawn, here the h-file side. The long side stays free for your rook, which needs the distance to check.",
     "marks": ["g8", "h7"],
     "demo": [("Kg8", "The only move. Towards the edge, not the middle."), ("Ra8+", ""), ("Kh7", ""), ("Rf8", ""), ("Ra1", "The rook has a long way to check from the side."), ("Re8", ""), ("Rf1", "And back behind the pawn. He cannot make progress.")]},
    {"id": "side", "name": "Attack from the side", "side": "black", "goal": "draw",
     "fen": "R7/6k1/P7/8/8/4K3/8/r7 b - - 0 1",
     "idea": "Against an a- or h-pawn, attack it from the side, not from behind. His rook is stuck guarding it. Your king waits on g7 and h7, out of reach of checks.",
     "marks": ["f6", "g7", "h7"],
     "demo": [("Rf1", "Leave the a-file."), ("Kd4", ""), ("Rf6", "From here the rook attacks the pawn, and his rook may not move."), ("Kc5", ""), ("Rf5+", "When his king comes to help, check it from the side."), ("Kb6", ""), ("Rf6+", ""), ("Kb7", ""), ("Rf7+", "He can never hide. A draw.")]},
]
