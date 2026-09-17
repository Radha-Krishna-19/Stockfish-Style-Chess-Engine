"""Tiny reusable widgets: buttons and a scrollable move-list panel. Kept
dependency-free (just pygame) and deliberately simple -- this is a hobby
project's UI toolkit, not a framework."""
import pygame
from ui import config as cfg


class Button:
    def __init__(self, rect, label, font, on_click=None, style="solid"):
        self.rect = pygame.Rect(rect)
        self.label = label
        self.font = font
        self.on_click = on_click
        self.style = style
        self.hovered = False
        self.enabled = True

    def handle_event(self, event):
        if not self.enabled:
            return False
        if event.type == pygame.MOUSEMOTION:
            self.hovered = self.rect.collidepoint(event.pos)
        elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            if self.rect.collidepoint(event.pos):
                if self.on_click:
                    self.on_click()
                return True
        return False

    def draw(self, surface):
        if not self.enabled:
            bg = cfg.COLOR_PANEL_LIGHT
            fg = cfg.COLOR_TEXT_DIM
        elif self.style == "solid":
            bg = cfg.COLOR_ACCENT if self.hovered else cfg.COLOR_ACCENT_DARK
            fg = (15, 20, 30)
        else:
            bg = cfg.COLOR_PANEL_LIGHT if self.hovered else cfg.COLOR_PANEL
            fg = cfg.COLOR_TEXT
        pygame.draw.rect(surface, bg, self.rect, border_radius=8)
        if self.style != "solid":
            pygame.draw.rect(surface, cfg.COLOR_ACCENT_DARK, self.rect, 1, border_radius=8)
        text = self.font.render(self.label, True, fg)
        surface.blit(text, text.get_rect(center=self.rect.center))


class Toggle:
    """A row of mutually-exclusive pill buttons (used for side/difficulty/clock pickers)."""
    def __init__(self, rect, options, font, selected=0):
        self.rect = pygame.Rect(rect)
        self.options = options
        self.font = font
        self.selected = selected
        n = len(options)
        w = self.rect.width / n
        self._boxes = [pygame.Rect(int(self.rect.x + i * w), self.rect.y, int(w) - 6, self.rect.height)
                       for i in range(n)]

    def handle_event(self, event):
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            for i, box in enumerate(self._boxes):
                if box.collidepoint(event.pos):
                    self.selected = i
                    return True
        return False

    def draw(self, surface):
        for i, box in enumerate(self._boxes):
            active = i == self.selected
            bg = cfg.COLOR_ACCENT if active else cfg.COLOR_PANEL_LIGHT
            fg = (15, 20, 30) if active else cfg.COLOR_TEXT
            pygame.draw.rect(surface, bg, box, border_radius=8)
            text = self.font.render(str(self.options[i]), True, fg)
            surface.blit(text, text.get_rect(center=box.center))

    @property
    def value(self):
        return self.options[self.selected]


class MoveListPanel:
    """Two-column (white/black) scrollable SAN move list."""
    def __init__(self, rect, font):
        self.rect = pygame.Rect(rect)
        self.font = font
        self.scroll = 0
        self.row_h = 22

    def handle_event(self, event):
        if event.type == pygame.MOUSEWHEEL and self.rect.collidepoint(pygame.mouse.get_pos()):
            self.scroll = max(0, self.scroll - event.y * self.row_h * 2)

    def draw(self, surface, san_moves):
        pygame.draw.rect(surface, cfg.COLOR_PANEL, self.rect, border_radius=8)
        clip = surface.get_clip()
        surface.set_clip(self.rect)
        pairs = [(san_moves[i], san_moves[i + 1] if i + 1 < len(san_moves) else "")
                 for i in range(0, len(san_moves), 2)]
        max_scroll = max(0, len(pairs) * self.row_h - self.rect.height + 10)
        self.scroll = min(self.scroll, max_scroll)
        y = self.rect.y + 8 - self.scroll
        for i, (w, b) in enumerate(pairs):
            if self.rect.y - self.row_h <= y <= self.rect.bottom:
                num = self.font.render(f"{i + 1}.", True, cfg.COLOR_TEXT_DIM)
                surface.blit(num, (self.rect.x + 8, y))
                wt = self.font.render(w, True, cfg.COLOR_TEXT)
                surface.blit(wt, (self.rect.x + 40, y))
                if b:
                    bt = self.font.render(b, True, cfg.COLOR_TEXT)
                    surface.blit(bt, (self.rect.x + 130, y))
            y += self.row_h
        surface.set_clip(clip)


class EvalBar:
    """A vertical bar showing whose position is better, from White's POV."""
    def __init__(self, rect):
        self.rect = pygame.Rect(rect)
        self.display_frac = 0.5  # smoothed toward target for a subtle animation

    def set_score_cp(self, score_cp):
        # squash centipawns to a 0..1 fraction (White share of the bar)
        import math
        frac = 1 / (1 + math.exp(-score_cp / 400.0))
        self._target = frac

    def update(self):
        target = getattr(self, "_target", 0.5)
        self.display_frac += (target - self.display_frac) * 0.15

    def draw(self, surface):
        pygame.draw.rect(surface, cfg.COLOR_EVAL_BLACK, self.rect, border_radius=6)
        white_h = int(self.rect.height * self.display_frac)
        white_rect = pygame.Rect(self.rect.x, self.rect.bottom - white_h, self.rect.width, white_h)
        pygame.draw.rect(surface, cfg.COLOR_EVAL_WHITE, white_rect,
                          border_bottom_left_radius=6, border_bottom_right_radius=6)
        pygame.draw.rect(surface, cfg.COLOR_ACCENT_DARK, self.rect, 1, border_radius=6)
