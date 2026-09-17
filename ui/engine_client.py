"""
Talks to an engine subprocess over the UCI-lite protocol (engine/protocol.py).
The UI never imports the search code directly for the "AI" side -- it only
knows how to speak this protocol, over stdin/stdout, exactly like a real
chess GUI talking to Stockfish or any other UCI engine.
"""
import queue
import subprocess
import threading


class EngineClient:
    def __init__(self, cmd):
        self.proc = subprocess.Popen(
            cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, text=True, bufsize=1,
        )
        self.out_queue = queue.Queue()
        self._reader = threading.Thread(target=self._read_loop, daemon=True)
        self._reader.start()
        self._send("uci")

    def _read_loop(self):
        for line in self.proc.stdout:
            self.out_queue.put(line.strip())

    def _send(self, line):
        try:
            self.proc.stdin.write(line + "\n")
            self.proc.stdin.flush()
        except (BrokenPipeError, ValueError):
            pass

    def new_game(self):
        self._send("ucinewgame")

    def set_position(self, uci_moves):
        moves_str = (" moves " + " ".join(uci_moves)) if uci_moves else ""
        self._send(f"position startpos{moves_str}")

    def go(self, movetime_s):
        self._send(f"go movetime {int(movetime_s * 1000)}")

    def stop(self):
        self._send("stop")

    def poll_events(self):
        """Non-blocking: yields every ('info', dict) or ('bestmove', uci_str)
        event currently queued from the engine's stdout."""
        events = []
        while True:
            try:
                line = self.out_queue.get_nowait()
            except queue.Empty:
                break
            if line.startswith("bestmove"):
                events.append(("bestmove", line.split()[1]))
            elif line.startswith("info"):
                events.append(("info", _parse_info(line)))
        return events

    def quit(self):
        try:
            self._send("quit")
            self.proc.terminate()
        except Exception:
            pass


def _parse_info(line):
    tokens = line.split()
    info = {}
    i = 1
    while i < len(tokens):
        key = tokens[i]
        if key == 'pv':
            info['pv'] = tokens[i + 1] if i + 1 < len(tokens) else ""
            break
        if i + 1 < len(tokens):
            info[key] = tokens[i + 1]
            i += 2
        else:
            i += 1
    return info
