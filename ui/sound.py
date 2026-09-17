"""
Small procedurally-generated sound effects (move/capture/check/game-over) --
no asset files needed, so the project stays self-contained. If numpy or the
mixer isn't available (headless environments, some Linux setups without
audio), this degrades to silent no-ops rather than crashing the app.
"""
import math

_ENABLED = True
_SOUNDS = {}

try:
    import numpy as np
    import pygame

    def _tone(freq, duration=0.09, volume=0.35, fade=True):
        sample_rate = 44100
        n = int(sample_rate * duration)
        t = np.linspace(0, duration, n, False)
        wave = np.sin(freq * 2 * math.pi * t)
        if fade:
            envelope = np.linspace(1, 0, n) ** 0.5
            wave = wave * envelope
        audio = np.int16(wave * 32767 * volume)
        stereo = np.column_stack([audio, audio])
        return pygame.sndarray.make_sound(np.ascontiguousarray(stereo))

    def init():
        global _ENABLED
        try:
            pygame.mixer.init()
            _SOUNDS['move'] = _tone(440, 0.07, 0.3)
            _SOUNDS['capture'] = _tone(300, 0.10, 0.35)
            _SOUNDS['check'] = _tone(660, 0.12, 0.4)
            _SOUNDS['gameover'] = _tone(220, 0.35, 0.4)
            _SOUNDS['click'] = _tone(880, 0.04, 0.2)
            _ENABLED = True
        except Exception:
            _ENABLED = False

    def play(name):
        if _ENABLED and name in _SOUNDS:
            try:
                _SOUNDS[name].play()
            except Exception:
                pass

except ImportError:
    def init():
        global _ENABLED
        _ENABLED = False

    def play(name):
        pass
