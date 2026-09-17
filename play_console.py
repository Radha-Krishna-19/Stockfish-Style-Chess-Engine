#!/usr/bin/env python3
"""Play against the engine in the terminal, in-process (no subprocess/UCI
round trip -- useful for quick manual testing). For the real UI, run ui/app.py."""
from engine.board import Board
from engine.movegen import generate_legal_moves, in_check
from engine.notation import parse_san, to_san
from engine.search import Search

FILES = "abcdefgh"


def print_board(board):
    print("\n  +------------------------+")
    for r, row in enumerate(board.grid):
        print(f"{8 - r} | " + '  '.join(row).replace('.', '.') + " |")
    print("  +------------------------+")
    print("    a  b  c  d  e  f  g  h\n")


def main():
    board = Board()
    search = Search()

    while True:
        side = input("Play as white or black? ").strip().lower()
        if side in ('white', 'black'):
            break
        print("Type 'white' or 'black'.")

    think_time = 3.0
    try:
        t = input(f"Engine think time per move in seconds [{think_time}]: ").strip()
        if t:
            think_time = float(t)
    except ValueError:
        pass

    while True:
        print_board(board)
        legal = generate_legal_moves(board)
        if not legal:
            print("Checkmate!" if in_check(board) else "Stalemate.")
            break
        if board.side_to_move == side:
            if in_check(board):
                print("(check)")
            text = input("Your move (SAN or e2e4 style): ").strip()
            if text.lower() in ('quit', 'exit'):
                break
            try:
                move = parse_san(board, text)
            except ValueError as e:
                print(e)
                continue
            board.make_move(move)
        else:
            print("Engine is thinking...")

            def on_info(d, score, mv, nodes, elapsed):
                print(f"  depth {d}  score {score:+d}cp  nodes {nodes}  {elapsed:.1f}s")

            move, info = search.find_best_move(board, time_limit_s=think_time, on_info=on_info)
            if move is None:
                print("Checkmate!" if in_check(board) else "Stalemate.")
                break
            san = to_san(board, move)
            board.make_move(move)
            print(f"Engine plays: {san}")


if __name__ == '__main__':
    main()
