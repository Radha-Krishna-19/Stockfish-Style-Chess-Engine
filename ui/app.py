#!/usr/bin/env python3
"""
Pygame front end. This file owns all chess RULES via the engine.* package
directly (board state, legal moves, check/checkmate/draw detection, SAN)
so it can highlight legal moves, validate clicks, and know the game is
over without asking anyone. The only thing it asks an external process for
is "what move should the engine play from this position", via
ui/engine_client.py speaking the UCI-lite protocol in engine/protocol.py.

That split is deliberate: it keeps the GUI honest about not knowing or
depending on the engine's internals, the same way a real chess GUI treats
Stockfish or any other UCI engine -- see ui/config.py's ENGINE_CMD.
"""
import os
import sys
import time
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pygame

from engine.board import Board
from engine.movegen import generate_legal_moves, in_check, is_capture
from engine.notation import to_san
from engine import rules
from ui import config as cfg
from ui import sound
from ui.pieces import draw_piece
from ui.widgets import Button, Toggle, MoveListPanel, EvalBar
from ui.engine_client import EngineClient
from ui.pgn import build_pgn, save_pgn

MENU, GAME = "menu", "game"


def square_to_screen(r, c, flipped):
    if flipped:
        r, c = 7 - r, 7 - c
    x = cfg.BOARD_MARGIN + c * cfg.SQUARE
    y = cfg.BOARD_MARGIN + r * cfg.SQUARE
    return x, y


def screen_to_square(pos, flipped):
    x, y = pos
    c = (x - cfg.BOARD_MARGIN) // cfg.SQUARE
    r = (y - cfg.BOARD_MARGIN) // cfg.SQUARE
    if not (0 <= r < 8 and 0 <= c < 8):
        return None
    r, c = int(r), int(c)
    if flipped:
        r, c = 7 - r, 7 - c
    return (r, c)


class Game:
    """Everything about the game currently in progress."""
    def __init__(self, white_is_human, black_is_human, engine_time, clock_seconds, engine_side_label):
        self.board = Board()
        self.white_is_human = white_is_human
        self.black_is_human = black_is_human
        self.engine_time = engine_time
        self.engine_side_label = engine_side_label
        self.san_history = []
        self.uci_history = []
        self.hash_counts = Counter({self.board.hash: 1})
        self.last_move = None
        self.selected_sq = None
        self.legal_targets = []
        self.pending_promotion = None  # (from_sq, to_sq) awaiting piece choice
        self.result = None
        self.resigned_by = None
        self.engine = None
        self.engine_thinking = False
        self.engine_move_deadline = 0
        self._engine_search_side = 'white'
        self.captured_white = []  # pieces WHITE has captured (black pieces)
        self.captured_black = []
        self.clock = {'white': clock_seconds, 'black': clock_seconds} if clock_seconds else None
        self.clock_last_tick = time.time()
        if not white_is_human or not black_is_human:
            self.engine = EngineClient(cfg.ENGINE_CMD)
            self.engine.new_game()

    def is_human_turn(self):
        return self.white_is_human if self.board.side_to_move == 'white' else self.black_is_human

    def current_engine_time(self):
        return self.engine_time

    def legal_moves_from(self, sq):
        return [m for m in generate_legal_moves(self.board) if m.from_sq == sq]

    def make_move(self, move):
        capture = is_capture(self.board, move)
        if capture:
            captured_piece = self.board.piece_at(move.to_sq)
            if captured_piece == '.':  # en passant
                captured_piece = 'p' if self.board.side_to_move == 'white' else 'P'
            (self.captured_white if self.board.side_to_move == 'white' else self.captured_black).append(captured_piece)
        san = to_san(self.board, move)
        self.board.make_move(move)
        self.san_history.append(san)
        self.uci_history.append(move.uci())
        self.hash_counts[self.board.hash] += 1
        self.last_move = move
        self.selected_sq = None
        self.legal_targets = []
        self.result = rules.game_result(self.board, self.hash_counts)
        if self.result:
            sound.play('gameover')
        elif in_check(self.board):
            sound.play('check')
        elif capture:
            sound.play('capture')
        else:
            sound.play('move')

    def result_key(self):
        if self.resigned_by:
            return 'black_win' if self.resigned_by == 'white' else 'white_win'
        if self.result == rules.CHECKMATE:
            winner = rules.winner_side(self.board, self.result)
            return 'white_win' if winner == 'white' else 'black_win'
        if self.result:
            return 'draw'
        return 'unfinished'

    def result_text(self):
        if self.resigned_by:
            winner = 'Black' if self.resigned_by == 'white' else 'White'
            return f"{winner} wins by resignation"
        if self.result == rules.CHECKMATE:
            winner = rules.winner_side(self.board, self.result)
            return f"Checkmate — {winner.capitalize()} wins"
        if self.result == rules.STALEMATE:
            return "Draw by stalemate"
        if self.result == rules.DRAW_FIFTY_MOVE:
            return "Draw (50-move rule)"
        if self.result == rules.DRAW_INSUFFICIENT_MATERIAL:
            return "Draw (insufficient material)"
        if self.result == rules.DRAW_REPETITION:
            return "Draw by repetition"
        if self.clock:
            for side in ('white', 'black'):
                if self.clock[side] is not None and self.clock[side] <= 0:
                    winner = 'Black' if side == 'white' else 'White'
                    return f"{winner} wins on time"
        return ""

    def is_over(self):
        return bool(self.result) or bool(self.resigned_by) or self._flag_fallen()

    def _flag_fallen(self):
        return bool(self.clock) and any(v is not None and v <= 0 for v in self.clock.values())

    def tick_clock(self):
        if not self.clock or self.is_over():
            self.clock_last_tick = time.time()
            return
        now = time.time()
        dt = now - self.clock_last_tick
        self.clock_last_tick = now
        side = self.board.side_to_move
        if self.clock[side] is not None:
            self.clock[side] = max(0.0, self.clock[side] - dt)


class App:
    def __init__(self):
        pygame.init()
        sound.init()
        self.screen = pygame.display.set_mode((cfg.WINDOW_WIDTH, cfg.WINDOW_HEIGHT))
        pygame.display.set_caption("Radha's Chess Engine")
        self.clock = pygame.time.Clock()
        self.font_small = pygame.font.SysFont(cfg.FONT_NAME, 16)
        self.font_med = pygame.font.SysFont(cfg.FONT_NAME, 20, bold=True)
        self.font_large = pygame.font.SysFont(cfg.FONT_NAME, 34, bold=True)
        self.piece_font = pygame.font.SysFont(cfg.FONT_NAME, 26, bold=True)
        self.state = MENU
        self.game = None
        self.flipped = False
        self.eval_bar = EvalBar((cfg.SIDEBAR_X, cfg.BOARD_MARGIN, 22, cfg.BOARD_SIZE))
        self.last_score_cp = 0
        self._build_menu()
        self.move_list_panel = MoveListPanel(
            (cfg.SIDEBAR_X + 34, cfg.BOARD_MARGIN, cfg.SIDEBAR_WIDTH - 34, 260),
            self.font_small)
        self._build_game_buttons()
        self.status_message = ""
        self.drag_from = None
        self.drag_start_pos = None

    # ------------------------------------------------------------ menu ui
    def _build_menu(self):
        cx = cfg.WINDOW_WIDTH // 2
        self.mode_toggle = Toggle((cx - 300, 220, 600, 46),
                                   ["Vs Engine", "Two Player", "Engine vs Engine"], self.font_med)
        self.side_toggle = Toggle((cx - 300, 300, 600, 46), ["White", "Black", "Random"], self.font_med)
        self.diff_toggle = Toggle((cx - 300, 380, 600, 46), [d[0] for d in cfg.DIFFICULTIES], self.font_med)
        self.clock_toggle = Toggle((cx - 300, 460, 600, 46), [c[0] for c in cfg.CLOCK_PRESETS], self.font_med)
        self.start_button = Button((cx - 120, 560, 240, 56), "Start Game", self.font_med,
                                    on_click=self._start_game_from_menu)

    def _start_game_from_menu(self):
        mode = self.mode_toggle.value
        import random
        side_choice = self.side_toggle.value
        if side_choice == "Random":
            human_is_white = random.choice([True, False])
        else:
            human_is_white = side_choice == "White"

        if mode == "Vs Engine":
            white_is_human, black_is_human = (human_is_white, not human_is_white)
        elif mode == "Two Player":
            white_is_human, black_is_human = True, True
        else:
            white_is_human, black_is_human = False, False

        diff_name = self.diff_toggle.value
        engine_time = next(t for (name, t, _d) in cfg.DIFFICULTIES if name == diff_name)
        clock_name = self.clock_toggle.value
        clock_seconds = next(s for (name, s) in cfg.CLOCK_PRESETS if name == clock_name)

        self.game = Game(white_is_human, black_is_human, engine_time, clock_seconds, None)
        self.flipped = (mode == "Vs Engine" and not human_is_white)
        self.state = GAME
        self.status_message = ""
        sound.play('click')

    # ------------------------------------------------------------ game ui
    def _build_game_buttons(self):
        x = cfg.SIDEBAR_X + 34
        w = cfg.SIDEBAR_WIDTH - 34
        y = 300
        bw = (w - 10) // 2
        self.btn_undo = Button((x, y, bw, 40), "Undo", self.font_small, on_click=self._undo)
        self.btn_flip = Button((x + bw + 10, y, bw, 40), "Flip board", self.font_small, on_click=self._flip)
        self.btn_resign = Button((x, y + 48, bw, 40), "Resign", self.font_small, on_click=self._resign, style="outline")
        self.btn_save = Button((x + bw + 10, y + 48, bw, 40), "Save PGN", self.font_small, on_click=self._save_pgn, style="outline")
        self.btn_menu = Button((x, y + 96, w, 40), "Main Menu", self.font_small, on_click=self._to_menu, style="outline")
        self.game_buttons = [self.btn_undo, self.btn_flip, self.btn_resign, self.btn_save, self.btn_menu]

        # game-over overlay buttons
        cx = cfg.WINDOW_WIDTH // 2
        self.btn_rematch = Button((cx - 170, 430, 150, 50), "Rematch", self.font_med, on_click=self._rematch)
        self.btn_overlay_menu = Button((cx + 20, 430, 150, 50), "Main Menu", self.font_med, on_click=self._to_menu, style="outline")

    def _undo(self):
        if not self.game or self.game.is_over():
            return
        if self.game.engine_thinking:
            self.game.engine.stop()
            self.game.engine_thinking = False
        plies = 1
        if self.game.engine is not None and self.game.white_is_human != self.game.black_is_human:
            plies = 2  # undo the human move AND the engine reply that followed it
        for _ in range(min(plies, len(self.game.uci_history))):
            self.game.board.unmake_move()
            self.game.uci_history.pop()
            self.game.san_history.pop()
        self.game.result = None
        self.game.selected_sq = None
        self.game.legal_targets = []
        self.game.last_move = None
        self.game.hash_counts = Counter()
        # recompute capture trays from scratch against the (short) history to stay correct
        self._recompute_captures()

    def _recompute_captures(self):
        replay = Board()
        cw, cb = [], []
        self.game.hash_counts = Counter({replay.hash: 1})
        for uci_move in self.game.uci_history:
            legal = generate_legal_moves(replay)
            mv = next((m for m in legal if m.uci() == uci_move), None)
            if mv is None:
                break
            if is_capture(replay, mv):
                cap = replay.piece_at(mv.to_sq)
                if cap == '.':
                    cap = 'p' if replay.side_to_move == 'white' else 'P'
                (cw if replay.side_to_move == 'white' else cb).append(cap)
            replay.make_move(mv)
            self.game.hash_counts[replay.hash] += 1
        self.game.captured_white, self.game.captured_black = cw, cb

    def _flip(self):
        self.flipped = not self.flipped
        sound.play('click')

    def _resign(self):
        if self.game and not self.game.is_over():
            self.game.resigned_by = self.game.board.side_to_move
            sound.play('gameover')

    def _save_pgn(self):
        if not self.game:
            return
        pgn = build_pgn(
            "Human" if self.game.white_is_human else "RadhaEngine",
            "Human" if self.game.black_is_human else "RadhaEngine",
            self.game.san_history, self.game.result_key())
        path = save_pgn(pgn)
        self.status_message = f"Saved to {os.path.relpath(path)}"

    def _to_menu(self):
        if self.game and self.game.engine:
            self.game.engine.quit()
        self.game = None
        self.state = MENU
        sound.play('click')

    def _rematch(self):
        if not self.game:
            return
        g = self.game
        new_game = Game(g.black_is_human, g.white_is_human, g.engine_time,
                         g.clock['white'] if g.clock else None, None)
        self.flipped = not self.flipped
        self.game = new_game
        sound.play('click')

    # --------------------------------------------------------------- loop
    def run(self):
        running = True
        while running:
            dt = self.clock.tick(cfg.FPS)
            for event in pygame.event.get():
                if event.type == pygame.QUIT:
                    running = False
                elif self.state == MENU:
                    self._handle_menu_event(event)
                elif self.state == GAME:
                    self._handle_game_event(event)

            if self.state == GAME and self.game:
                self._update_game()

            self._draw()
            pygame.display.flip()

        if self.game and self.game.engine:
            self.game.engine.quit()
        pygame.quit()

    def _handle_menu_event(self, event):
        for widget in (self.mode_toggle, self.side_toggle, self.diff_toggle, self.clock_toggle):
            widget.handle_event(event)
        self.start_button.handle_event(event)

    def _handle_game_event(self, event):
        self.move_list_panel.handle_event(event)
        for b in self.game_buttons:
            b.handle_event(event)

        g = self.game
        if not g or g.is_over():
            if event.type in (pygame.MOUSEMOTION, pygame.MOUSEBUTTONDOWN):
                self.btn_rematch.handle_event(event)
                self.btn_overlay_menu.handle_event(event)
            return

        if g.pending_promotion is not None:
            if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                self._handle_promotion_click(event.pos)
            return

        if not g.is_human_turn():
            return

        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            sq = screen_to_square(event.pos, self.flipped)
            if sq is None:
                return
            piece = g.board.piece_at(sq)
            if g.selected_sq is not None and sq in g.legal_targets:
                self._attempt_move(g.selected_sq, sq)
            elif piece != '.' and piece.isupper() == (g.board.side_to_move == 'white'):
                g.selected_sq = sq
                g.legal_targets = [m.to_sq for m in g.legal_moves_from(sq)]
                self.drag_from = sq
                self.drag_start_pos = event.pos
                sound.play('click')
            else:
                g.selected_sq = None
                g.legal_targets = []

        elif event.type == pygame.MOUSEBUTTONUP and event.button == 1 and self.drag_from:
            moved = (abs(event.pos[0] - self.drag_start_pos[0]) > 8 or
                     abs(event.pos[1] - self.drag_start_pos[1]) > 8)
            if moved:
                sq = screen_to_square(event.pos, self.flipped)
                if sq in g.legal_targets:
                    self._attempt_move(self.drag_from, sq)
            self.drag_from = None

    def _attempt_move(self, from_sq, to_sq):
        g = self.game
        candidates = [m for m in g.legal_moves_from(from_sq) if m.to_sq == to_sq]
        if len(candidates) > 1:  # promotion choice needed
            g.pending_promotion = (from_sq, to_sq)
            return
        if candidates:
            g.make_move(candidates[0])

    def _handle_promotion_click(self, pos):
        g = self.game
        from_sq, to_sq = g.pending_promotion
        choices = "QRBN" if g.board.side_to_move == 'white' else "qrbn"
        cx, cy = square_to_screen(*to_sq, self.flipped)
        # simple vertical stack of 4 choice boxes near the promoting square
        base_x = cx
        base_y = cy if g.board.side_to_move == 'white' else cy - 3 * cfg.SQUARE
        base_y = max(cfg.BOARD_MARGIN, min(base_y, cfg.BOARD_MARGIN + cfg.BOARD_SIZE - 4 * cfg.SQUARE))
        for i, letter in enumerate(choices):
            box = pygame.Rect(base_x, base_y + i * cfg.SQUARE, cfg.SQUARE, cfg.SQUARE)
            if box.collidepoint(pos):
                candidates = [m for m in g.legal_moves_from(from_sq)
                              if m.to_sq == to_sq and m.promotion and m.promotion.upper() == letter.upper()]
                if candidates:
                    g.make_move(candidates[0])
                g.pending_promotion = None
                return

    def _update_game(self):
        g = self.game
        if g.is_over():
            return
        g.tick_clock()
        if g._flag_fallen():
            return

        if not g.is_human_turn():
            if not g.engine_thinking:
                g.engine.set_position(g.uci_history)
                g._engine_search_side = g.board.side_to_move
                g.engine.go(g.current_engine_time())
                g.engine_thinking = True
            for kind, payload in g.engine.poll_events():
                if kind == 'info':
                    cp = payload.get('cp')
                    if cp is not None:
                        try:
                            raw = int(cp)
                            self.last_score_cp = raw if g._engine_search_side == 'white' else -raw
                        except ValueError:
                            pass
                elif kind == 'bestmove':
                    g.engine_thinking = False
                    if payload and payload != '0000':
                        legal = generate_legal_moves(g.board)
                        move = next((m for m in legal if m.uci() == payload), None)
                        if move:
                            g.make_move(move)
        self.eval_bar.set_score_cp(self.last_score_cp)
        self.eval_bar.update()

    # -------------------------------------------------------------- draw
    def _draw(self):
        self.screen.fill(cfg.COLOR_BG)
        if self.state == MENU:
            self._draw_menu()
        else:
            self._draw_game()

    def _draw_menu(self):
        title = self.font_large.render("Radha's Python Chess Engine", True, cfg.COLOR_TEXT)
        self.screen.blit(title, title.get_rect(center=(cfg.WINDOW_WIDTH // 2, 110)))
        subtitle = self.font_small.render(
            "Pick a mode, a side, and a difficulty, then click Start Game.",
            True, cfg.COLOR_TEXT_DIM)
        self.screen.blit(subtitle, subtitle.get_rect(center=(cfg.WINDOW_WIDTH // 2, 150)))

        for label, y, widget in [
            ("Mode", 195, self.mode_toggle), ("Your side", 275, self.side_toggle),
            ("Engine strength", 355, self.diff_toggle), ("Clock", 435, self.clock_toggle),
        ]:
            text = self.font_small.render(label, True, cfg.COLOR_TEXT_DIM)
            self.screen.blit(text, (cfg.WINDOW_WIDTH // 2 - 300, y))
            widget.draw(self.screen)
        self.start_button.draw(self.screen)

    def _draw_game(self):
        g = self.game
        self._draw_board()
        self._draw_pieces()
        self._draw_captures_and_clocks()
        self.eval_bar.draw(self.screen)
        self.move_list_panel.draw(self.screen, g.san_history)
        for b in self.game_buttons:
            b.draw(self.screen)
        if self.status_message:
            msg = self.font_small.render(self.status_message, True, cfg.COLOR_TEXT_DIM)
            self.screen.blit(msg, (cfg.SIDEBAR_X + 34, cfg.WINDOW_HEIGHT - 60))
        if g.pending_promotion:
            self._draw_promotion_picker()
        if not g.is_human_turn() and not g.is_over():
            thinking = self.font_small.render("Engine thinking…", True, cfg.COLOR_ACCENT)
            self.screen.blit(thinking, (cfg.BOARD_MARGIN, cfg.BOARD_MARGIN + cfg.BOARD_SIZE + 8))
        if g.is_over():
            self._draw_game_over_overlay()

    def _draw_board(self):
        g = self.game
        for r in range(8):
            for c in range(8):
                x, y = square_to_screen(r, c, self.flipped)
                light = (r + c) % 2 == 0
                color = cfg.COLOR_LIGHT_SQ if light else cfg.COLOR_DARK_SQ
                if g.last_move and (r, c) in (g.last_move.from_sq, g.last_move.to_sq):
                    color = cfg.COLOR_LAST_MOVE
                pygame.draw.rect(self.screen, color, (x, y, cfg.SQUARE, cfg.SQUARE))

        king_sq = g.board.find_king(g.board.side_to_move)
        if king_sq and in_check(g.board):
            x, y = square_to_screen(*king_sq, self.flipped)
            pygame.draw.rect(self.screen, cfg.COLOR_CHECK, (x, y, cfg.SQUARE, cfg.SQUARE), 4)

        if g.selected_sq:
            x, y = square_to_screen(*g.selected_sq, self.flipped)
            pygame.draw.rect(self.screen, cfg.COLOR_ACCENT, (x, y, cfg.SQUARE, cfg.SQUARE), 3)
        for tsq in g.legal_targets:
            x, y = square_to_screen(*tsq, self.flipped)
            dot_surf = pygame.Surface((cfg.SQUARE, cfg.SQUARE), pygame.SRCALPHA)
            is_cap = g.board.piece_at(tsq) != '.'
            if is_cap:
                pygame.draw.circle(dot_surf, (30, 30, 30, 140), (cfg.SQUARE // 2, cfg.SQUARE // 2), cfg.SQUARE // 2 - 4, 5)
            else:
                pygame.draw.circle(dot_surf, (30, 30, 30, 140), (cfg.SQUARE // 2, cfg.SQUARE // 2), cfg.SQUARE // 7)
            self.screen.blit(dot_surf, (x, y))

        # coordinates
        for i in range(8):
            file_letter = "abcdefgh"[7 - i if self.flipped else i]
            fx = cfg.BOARD_MARGIN + i * cfg.SQUARE + cfg.SQUARE - 14
            fy = cfg.BOARD_MARGIN + cfg.BOARD_SIZE - 16
            t = self.font_small.render(file_letter, True, cfg.COLOR_TEXT_DIM)
            self.screen.blit(t, (fx, fy))
            rank_num = str(i + 1 if self.flipped else 8 - i)
            t2 = self.font_small.render(rank_num, True, cfg.COLOR_TEXT_DIM)
            self.screen.blit(t2, (cfg.BOARD_MARGIN + 4, cfg.BOARD_MARGIN + i * cfg.SQUARE + 2))

        pygame.draw.rect(self.screen, cfg.COLOR_PANEL_LIGHT,
                          (cfg.BOARD_MARGIN - 2, cfg.BOARD_MARGIN - 2, cfg.BOARD_SIZE + 4, cfg.BOARD_SIZE + 4), 2)

    def _draw_pieces(self):
        g = self.game
        mouse_pos = pygame.mouse.get_pos()
        dragging_sq = self.drag_from if (self.drag_from and pygame.mouse.get_pressed()[0]) else None
        for r in range(8):
            for c in range(8):
                if dragging_sq == (r, c):
                    continue
                piece = g.board.piece_at((r, c))
                if piece == '.':
                    continue
                x, y = square_to_screen(r, c, self.flipped)
                draw_piece(self.screen, piece, x + cfg.SQUARE // 2, y + cfg.SQUARE // 2, cfg.SQUARE, self.piece_font)
        if dragging_sq:
            piece = g.board.piece_at(dragging_sq)
            if piece != '.':
                draw_piece(self.screen, piece, mouse_pos[0], mouse_pos[1], cfg.SQUARE, self.piece_font)

    def _draw_promotion_picker(self):
        g = self.game
        from_sq, to_sq = g.pending_promotion
        choices = "QRBN" if g.board.side_to_move == 'white' else "qrbn"
        cx, cy = square_to_screen(*to_sq, self.flipped)
        base_x = cx
        base_y = cy if g.board.side_to_move == 'white' else cy - 3 * cfg.SQUARE
        base_y = max(cfg.BOARD_MARGIN, min(base_y, cfg.BOARD_MARGIN + cfg.BOARD_SIZE - 4 * cfg.SQUARE))
        panel = pygame.Rect(base_x, base_y, cfg.SQUARE, 4 * cfg.SQUARE)
        pygame.draw.rect(self.screen, cfg.COLOR_PANEL, panel)
        pygame.draw.rect(self.screen, cfg.COLOR_ACCENT, panel, 2)
        for i, letter in enumerate(choices):
            box_y = base_y + i * cfg.SQUARE
            pygame.draw.rect(self.screen, cfg.COLOR_PANEL_LIGHT, (base_x, box_y, cfg.SQUARE, cfg.SQUARE))
            pygame.draw.rect(self.screen, cfg.COLOR_ACCENT_DARK, (base_x, box_y, cfg.SQUARE, cfg.SQUARE), 1)
            draw_piece(self.screen, letter, base_x + cfg.SQUARE // 2, box_y + cfg.SQUARE // 2, cfg.SQUARE, self.piece_font)

    def _draw_captures_and_clocks(self):
        g = self.game
        y_top = cfg.BOARD_MARGIN + cfg.BOARD_SIZE + 8
        y_bottom = cfg.BOARD_MARGIN - 26
        top_is_black = not self.flipped

        def render_row(y, pieces, side_label):
            txt = ''.join(pieces) if pieces else ''
            surf = self.font_small.render(txt, True, cfg.COLOR_TEXT_DIM)
            self.screen.blit(surf, (cfg.BOARD_MARGIN, y))

        render_row(y_top, g.captured_black if top_is_black else g.captured_white, "top")
        render_row(y_bottom, g.captured_white if top_is_black else g.captured_black, "bottom")

        if g.clock:
            def fmt(t):
                t = max(0, int(t))
                return f"{t // 60}:{t % 60:02d}"
            top_side = 'black' if top_is_black else 'white'
            bottom_side = 'white' if top_is_black else 'black'
            top_txt = self.font_med.render(fmt(g.clock[top_side]), True, cfg.COLOR_TEXT)
            bot_txt = self.font_med.render(fmt(g.clock[bottom_side]), True, cfg.COLOR_TEXT)
            self.screen.blit(top_txt, (cfg.BOARD_MARGIN + cfg.BOARD_SIZE - 60, y_top))
            self.screen.blit(bot_txt, (cfg.BOARD_MARGIN + cfg.BOARD_SIZE - 60, y_bottom))

    def _draw_game_over_overlay(self):
        overlay = pygame.Surface((cfg.WINDOW_WIDTH, cfg.WINDOW_HEIGHT), pygame.SRCALPHA)
        overlay.fill((0, 0, 0, 140))
        self.screen.blit(overlay, (0, 0))
        panel = pygame.Rect(cfg.WINDOW_WIDTH // 2 - 220, 300, 440, 220)
        pygame.draw.rect(self.screen, cfg.COLOR_PANEL, panel, border_radius=12)
        pygame.draw.rect(self.screen, cfg.COLOR_ACCENT, panel, 2, border_radius=12)
        text = self.font_large.render(self.game.result_text(), True, cfg.COLOR_TEXT)
        self.screen.blit(text, text.get_rect(center=(cfg.WINDOW_WIDTH // 2, 360)))
        self.btn_rematch.draw(self.screen)
        self.btn_overlay_menu.draw(self.screen)


def main():
    App().run()


if __name__ == '__main__':
    main()
