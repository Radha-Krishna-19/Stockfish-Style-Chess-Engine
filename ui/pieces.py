"""
Vector-drawn pieces: real silhouettes (pawn, rook, knight, bishop, queen, king),
no image files. Each piece is described on a 100x100 grid, drawn 4x larger and
scaled down once per size, so edges are smooth, then cached. The shapes are
simple on purpose: they stay readable at 80px squares and render identically on
every platform.
"""
import pygame
from ui import config as cfg

_SS = 4          # supersampling factor
_cache = {}

_BASE = [("poly", [(24, 92), (76, 92), (72, 82), (28, 82)])]

_SHAPES = {
    'P': _BASE + [
        ("poly", [(38, 80), (44, 52), (56, 52), (62, 80)]),
        ("poly", [(40, 56), (60, 56), (57, 48), (43, 48)]),
        ("circle", (50, 36), 13),
    ],
    'R': _BASE + [
        ("poly", [(32, 82), (35, 40), (65, 40), (68, 82)]),
        ("poly", [(28, 40), (28, 18), (38, 18), (38, 26), (44, 26), (44, 18), (56, 18),
                  (56, 26), (62, 26), (62, 18), (72, 18), (72, 40)]),
    ],
    'N': _BASE + [
        ("poly", [(28, 82), (33, 58), (44, 44), (38, 34), (46, 24), (50, 14), (58, 22), (72, 30),
                  (80, 48), (72, 52), (64, 46), (58, 52), (68, 66), (72, 82)]),
        ("eye", (56, 31), 2.6),
    ],
    'B': _BASE + [
        ("poly", [(36, 82), (42, 56), (58, 56), (64, 82)]),
        ("poly", [(44, 58), (56, 58), (59, 52), (41, 52)]),
        ("ellipse", (38, 24, 24, 30)),
        ("circle", (50, 15), 5),
        ("slit", (50, 24), (56, 32)),
    ],
    'Q': _BASE + [
        ("poly", [(30, 82), (38, 50), (62, 50), (70, 82)]),
        ("poly", [(30, 52), (22, 24), (36, 38), (42, 18), (50, 36), (58, 18), (64, 38), (78, 24), (70, 52)]),
        ("circle", (22, 21), 4), ("circle", (42, 15), 4), ("circle", (58, 15), 4), ("circle", (78, 21), 4),
    ],
    'K': _BASE + [
        ("poly", [(30, 82), (38, 50), (62, 50), (70, 82)]),
        ("poly", [(34, 52), (30, 34), (70, 34), (66, 52)]),
        ("poly", [(46, 34), (46, 24), (40, 24), (40, 18), (46, 18), (46, 10), (54, 10), (54, 18),
                  (60, 18), (60, 24), (54, 24), (54, 34)]),
    ],
}


def _colors(is_white):
    if is_white:
        return cfg.COLOR_WHITE_PIECE, cfg.COLOR_WHITE_PIECE_EDGE, (20, 20, 20)
    return cfg.COLOR_BLACK_PIECE, cfg.COLOR_BLACK_PIECE_EDGE, (235, 235, 235)


def _render(kind, is_white, size):
    fill, edge, detail = _colors(is_white)
    big = size * _SS
    k = big / 100.0
    surf = pygame.Surface((big, big), pygame.SRCALPHA)
    lw = max(2, int(2.2 * k))
    for shape in _SHAPES[kind]:
        t = shape[0]
        if t == "poly":
            pts = [(x * k, y * k) for x, y in shape[1]]
            pygame.draw.polygon(surf, fill, pts)
            pygame.draw.polygon(surf, edge, pts, lw)
        elif t == "circle":
            (x, y), r = shape[1], shape[2]
            pygame.draw.circle(surf, fill, (x * k, y * k), r * k)
            pygame.draw.circle(surf, edge, (x * k, y * k), r * k, lw)
        elif t == "ellipse":
            x, y, w, h = shape[1]
            rect = pygame.Rect(x * k, y * k, w * k, h * k)
            pygame.draw.ellipse(surf, fill, rect)
            pygame.draw.ellipse(surf, edge, rect, lw)
        elif t == "slit":
            (x1, y1), (x2, y2) = shape[1], shape[2]
            pygame.draw.line(surf, edge, (x1 * k, y1 * k), (x2 * k, y2 * k), lw)
        elif t == "eye":
            (x, y), r = shape[1], shape[2]
            pygame.draw.circle(surf, edge, (x * k, y * k), r * k)
    return pygame.transform.smoothscale(surf, (size, size))


def draw_piece(surface, piece_char, center_x, center_y, square_size, font=None):
    """`font` is kept so existing callers keep working; the silhouettes need no text."""
    is_white = piece_char.isupper()
    kind = piece_char.upper()
    size = int(square_size * 1.0)
    key = (kind, is_white, size)
    img = _cache.get(key)
    if img is None:
        img = _cache[key] = _render(kind, is_white, size)
    # soft shadow under the piece
    shadow = pygame.Surface((int(size * 0.7), int(size * 0.14)), pygame.SRCALPHA)
    pygame.draw.ellipse(shadow, (0, 0, 0, 70), shadow.get_rect())
    surface.blit(shadow, (center_x - shadow.get_width() // 2, center_y + int(size * 0.36)))
    surface.blit(img, (center_x - size // 2, center_y - size // 2))
