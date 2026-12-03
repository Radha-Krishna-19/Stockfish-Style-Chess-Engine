"""
All the tunable knobs for the UI in one place, including ENGINE_CMD: the
command used to launch the engine as a subprocess. The UI talks to
whatever this points at purely over the UCI-lite protocol
(engine/protocol.py), so the GUI never reaches into the engine's internals
-- the same separation real chess GUIs keep from real engines.
"""
import sys
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ENGINE_CMD = [sys.executable, os.path.join(ROOT, "engine_main.py")]

WINDOW_WIDTH = 1040
WINDOW_HEIGHT = 760
BOARD_MARGIN = 40
BOARD_SIZE = 640
SQUARE = BOARD_SIZE // 8
SIDEBAR_X = BOARD_MARGIN * 2 + BOARD_SIZE
SIDEBAR_WIDTH = WINDOW_WIDTH - SIDEBAR_X - BOARD_MARGIN

FPS = 60

# ---- palette -----------------------------------------------------------
COLOR_BG = (26, 24, 22)
COLOR_PANEL = (38, 35, 32)
COLOR_PANEL_LIGHT = (56, 52, 47)
COLOR_LIGHT_SQ = (238, 226, 200)
COLOR_DARK_SQ = (166, 124, 88)
COLOR_LIGHT_SQ_HI = (247, 232, 150)
COLOR_DARK_SQ_HI = (205, 178, 80)
COLOR_LAST_MOVE = (246, 209, 96)
COLOR_CHECK = (215, 90, 80)
COLOR_MOVE_DOT = (30, 30, 30, 110)
COLOR_TEXT = (232, 233, 235)
COLOR_TEXT_DIM = (168, 160, 150)
COLOR_ACCENT = (222, 178, 96)
COLOR_ACCENT_DARK = (178, 136, 66)
COLOR_WHITE_PIECE = (250, 250, 248)
COLOR_WHITE_PIECE_EDGE = (60, 60, 60)
COLOR_BLACK_PIECE = (35, 35, 40)
COLOR_BLACK_PIECE_EDGE = (10, 10, 10)
COLOR_EVAL_WHITE = (235, 235, 232)
COLOR_EVAL_BLACK = (35, 35, 40)
COLOR_GOOD = (110, 200, 120)
COLOR_BAD = (215, 90, 80)

FONT_NAME = None  # let pygame pick a default system font
PIECE_LETTERS = {'K': 'K', 'Q': 'Q', 'R': 'R', 'B': 'B', 'N': 'N', 'P': ''}

DIFFICULTIES = [
    ("Beginner", 0.4, 6),
    ("Casual", 1.2, 10),
    ("Club", 3.0, 16),
    ("Strong", 6.0, 24),
]

CLOCK_PRESETS = [
    ("No clock", None),
    ("5 min", 5 * 60),
    ("10 min", 10 * 60),
    ("15 min", 15 * 60),
]
