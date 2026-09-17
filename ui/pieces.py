"""
Vector-drawn pieces -- no image assets, so the project stays a few small
.py files. Every piece is a disc (sized by importance: king/queen largest,
pawn smallest) with a small topper glyph that reads clearly even at modest
board sizes, plus a bold letter for the pieces where that's the fastest way
to recognize them. Flat, consistent, and renders identically on every
platform, which real piece-set images from random fonts don't guarantee.
"""
import pygame
import math
from ui import config as cfg

_RADIUS_SCALE = {'K': 0.40, 'Q': 0.40, 'R': 0.36, 'B': 0.36, 'N': 0.36, 'P': 0.30}


def _piece_colors(is_white):
    if is_white:
        return cfg.COLOR_WHITE_PIECE, cfg.COLOR_WHITE_PIECE_EDGE, (20, 20, 20)
    return cfg.COLOR_BLACK_PIECE, cfg.COLOR_BLACK_PIECE_EDGE, (235, 235, 235)


def draw_piece(surface, piece_char, center_x, center_y, square_size, font):
    is_white = piece_char.isupper()
    kind = piece_char.upper()
    fill, edge, text_color = _piece_colors(is_white)
    radius = int(square_size * _RADIUS_SCALE.get(kind, 0.34))

    # soft shadow
    shadow = pygame.Surface((radius * 2 + 8, radius * 2 + 8), pygame.SRCALPHA)
    pygame.draw.ellipse(shadow, (0, 0, 0, 70), shadow.get_rect())
    surface.blit(shadow, (center_x - radius - 4, center_y - radius + 3))

    pygame.draw.circle(surface, fill, (center_x, center_y), radius)
    pygame.draw.circle(surface, edge, (center_x, center_y), radius, 2)
    # inner rim highlight for a bit of depth
    pygame.draw.circle(surface, edge, (center_x, center_y), int(radius * 0.72), 1)

    if kind == 'K':
        _draw_cross(surface, center_x, center_y - radius - 6, edge)
    elif kind == 'Q':
        _draw_crown_dots(surface, center_x, center_y - radius, edge)
    elif kind == 'R':
        _draw_battlements(surface, center_x, center_y, radius, edge)
    elif kind == 'B':
        _draw_mitre_slit(surface, center_x, center_y, radius, edge)
    elif kind == 'N':
        pass  # letter is enough, keeps the set visually calm
    elif kind == 'P':
        pygame.draw.circle(surface, edge, (center_x, center_y), int(radius * 0.35), 1)

    letter = cfg.PIECE_LETTERS.get(kind, '')
    if letter:
        text_surf = font.render(letter, True, text_color)
        rect = text_surf.get_rect(center=(center_x, center_y + 1))
        surface.blit(text_surf, rect)


def _draw_cross(surface, x, y, color):
    pygame.draw.line(surface, color, (x, y - 6), (x, y + 4), 3)
    pygame.draw.line(surface, color, (x - 5, y - 1), (x + 5, y - 1), 3)


def _draw_crown_dots(surface, x, y, color):
    for dx in (-8, 0, 8):
        pygame.draw.circle(surface, color, (x + dx, y), 3)


def _draw_battlements(surface, cx, cy, radius, color):
    y = cy - radius + 4
    for dx in (-radius * 0.5, 0, radius * 0.5):
        pygame.draw.rect(surface, color, (cx + dx - 3, y - 6, 6, 6), 1)


def _draw_mitre_slit(surface, cx, cy, radius, color):
    pygame.draw.line(surface, color, (cx, cy - radius * 0.5), (cx, cy + radius * 0.2), 2)
    pygame.draw.circle(surface, color, (cx, cy - radius - 5), 3, 1)
