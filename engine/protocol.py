"""
A tiny UCI-like text protocol so any front end (this project's pygame UI,
or a terminal, typing commands by hand) can drive the engine identically
over stdin/stdout.

Supported commands:
    uci                     -> "id name ...", "uciok"
    isready                 -> "readyok"
    ucinewgame              -> reset to the starting position
    position startpos [moves e2e4 e7e5 ...]
    position fen <fen> [moves ...]
    go [movetime N] [wtime N btime N] [depth N]
    stop                    -> abort the search in progress, still prints bestmove
    quit
Output during search:
    info depth D score cp S nodes N time T pv <uci moves...>
    bestmove <uci>
"""
import sys
import threading

from engine.board import Board, uci_to_square
from engine.movegen import generate_legal_moves
from engine.search import Search

ENGINE_NAME = "RadhaEngine"
DEFAULT_MOVETIME = 3.0


class EngineProtocol:
    def __init__(self, inp=None, out=None):
        self.inp = inp or sys.stdin
        self.out = out or sys.stdout
        self.board = Board()
        self.search = Search()
        self._search_thread = None

    def _send(self, line):
        self.out.write(line + "\n")
        self.out.flush()

    def _apply_uci_moves(self, tokens):
        for tok in tokens:
            from_sq = uci_to_square(tok[:2])
            to_sq = uci_to_square(tok[2:4])
            promo = tok[4].upper() if len(tok) == 5 else None
            if self.board.side_to_move == 'black' and promo:
                promo = promo.lower()
            match = None
            for m in generate_legal_moves(self.board):
                if m.from_sq == from_sq and m.to_sq == to_sq and (
                        promo is None or (m.promotion and m.promotion.upper() == promo.upper())):
                    match = m
                    break
            if match:
                self.board.make_move(match)

    def _handle_position(self, args):
        if not args:
            return
        if args[0] == 'startpos':
            self.board = Board()
            rest = args[1:]
        elif args[0] == 'fen':
            fen_tokens = []
            i = 1
            while i < len(args) and args[i] != 'moves':
                fen_tokens.append(args[i])
                i += 1
            self.board = Board.from_fen(' '.join(fen_tokens))
            rest = args[i:]
        else:
            rest = []
        if rest and rest[0] == 'moves':
            self._apply_uci_moves(rest[1:])

    def _handle_go(self, args):
        movetime = None
        depth = None
        wtime = btime = winc = binc = None
        i = 0
        while i < len(args):
            key = args[i]
            if key == 'movetime' and i + 1 < len(args):
                movetime = int(args[i + 1]) / 1000.0
                i += 2
            elif key == 'depth' and i + 1 < len(args):
                depth = int(args[i + 1])
                i += 2
            elif key == 'wtime' and i + 1 < len(args):
                wtime = int(args[i + 1]) / 1000.0
                i += 2
            elif key == 'btime' and i + 1 < len(args):
                btime = int(args[i + 1]) / 1000.0
                i += 2
            elif key == 'winc' and i + 1 < len(args):
                winc = int(args[i + 1]) / 1000.0
                i += 2
            elif key == 'binc' and i + 1 < len(args):
                binc = int(args[i + 1]) / 1000.0
                i += 2
            else:
                i += 1

        if movetime is None:
            if wtime is not None and btime is not None:
                my_time = wtime if self.board.side_to_move == 'white' else btime
                my_inc = (winc or 0) if self.board.side_to_move == 'white' else (binc or 0)
                movetime = max(0.1, my_time / 25.0 + my_inc * 0.8)
            else:
                movetime = DEFAULT_MOVETIME

        def on_info(d, score, move, nodes, elapsed):
            pv = move.uci() if move else ""
            ms = int(elapsed * 1000)
            self._send(f"info depth {d} score cp {score} nodes {nodes} time {ms} pv {pv}")

        def run():
            move, info = self.search.find_best_move(
                self.board, time_limit_s=movetime,
                max_depth=depth or 64, on_info=on_info)
            self._send("bestmove " + (move.uci() if move else "0000"))

        self._search_thread = threading.Thread(target=run, daemon=True)
        self._search_thread.start()
        if not self._async:
            self._search_thread.join()

    def loop(self, async_search=False):
        """async_search=True lets 'stop' interrupt a running search when this
        loop is itself driven from another thread reading stdin concurrently
        (used by the UI, which talks to the engine as a subprocess)."""
        self._async = async_search
        self._send(f"id name {ENGINE_NAME}")
        self._send("uciok")
        for raw in self.inp:
            line = raw.strip()
            if not line:
                continue
            parts = line.split()
            cmd, args = parts[0], parts[1:]
            if cmd == 'uci':
                self._send(f"id name {ENGINE_NAME}")
                self._send("id author Radha Krishna")
                self._send("uciok")
            elif cmd == 'isready':
                self._send("readyok")
            elif cmd == 'ucinewgame':
                self.board = Board()
                self.search = Search()
            elif cmd == 'position':
                self._handle_position(args)
            elif cmd == 'go':
                self._handle_go(args)
            elif cmd == 'stop':
                self.search.stop_requested = True
                if self._search_thread:
                    self._search_thread.join()
            elif cmd in ('quit', 'exit'):
                self.search.stop_requested = True
                break
            # unknown commands are silently ignored, per UCI convention


def main():
    EngineProtocol().loop(async_search=True)


if __name__ == '__main__':
    main()
