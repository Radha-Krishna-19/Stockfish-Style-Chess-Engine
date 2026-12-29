"""
Opponents with a character. They all use the same search; what differs is how deep they
look, how much they lose on purpose, and which openings they like.

A weak bot that simply searches for less time still never misses a two-move tactic, which
is not how a beginner plays. So weaker bots score every move, then choose with a
probability that falls as the move gets worse: small slips are common, disasters rare.
"""
import math
import random

from engine import openings
from engine.coach import Analysis, offer
from engine.movegen import in_check
from engine.search import MATE_THRESHOLD
from engine.tactics import king_attack


class Bot:
    def __init__(self, id, name, blurb, movetime, depth, spread, cap, taste, attack=0, sees_mate=True):
        self.id, self.name, self.blurb = id, name, blurb
        self.movetime, self.depth = movetime, depth
        self.spread = spread          # centipawns; how freely it picks worse moves (0 = never)
        self.cap = cap                # it never gives away more than this in one move, knowingly
        self.taste = taste            # opening tags it likes
        self.attack = attack          # centipawns of bonus per extra attacker near the king
        self.sees_mate = sees_mate


BOTS = [
    Bot("pip", "Pip", "Just learned the rules. Leaves pieces around.", 0.35, 3, 95, 400, {"solid": 2}, sees_mate=False),
    Bot("otto", "Otto", "Coffeehouse player. Loves a gambit, forgets the end.", 0.8, 6, 38, 170, {"gambit": 6, "sharp": 2}),
    Bot("nadia", "Nadia", "Solid as a wall. Waits for you to overreach.", 1.6, 10, 12, 60, {"solid": 5}),
    Bot("vera", "Vera", "Attacks the king from move one. Will sacrifice.", 1.8, 10, 10, 70, {"gambit": 6, "sharp": 4}, attack=16),
    Bot("professor", "The Professor", "The engine at full strength.", 4.5, 24, 0, 12, {}),
]
BY_ID = {b.id: b for b in BOTS}


# The opponent in an opening lesson once theory ends: it varies, but plays properly. A bot
# that blunders on purpose would teach you to expect blunders.
SPARRING = Bot("sparring", "Sparring", "", 2.2, 14, 8, 30, {})


def choose(board, bot, recent=(), counts=None, movetime=None, rng=random):
    """Pick this bot's move. Returns (move, analysis or None, from_book)."""
    legal_uci = None if bot is SPARRING else openings.pick(board, bot.taste, recent, rng)
    if not legal_uci and bot.id not in ("pip", "sparring") and board.fullmove_number <= 12:
        # past the hand-picked lines, but still known theory: play like someone who knows it
        known = [(u, c) for u, c in openings.sensible(board) if c <= min(60, bot.cap + 15)]
        if known:
            legal_uci = rng.choices([u for u, _ in known], [math.exp(-c / 25) for _, c in known])[0]
    if legal_uci:
        move = next(m for m in _legal(board) if m.uci() == legal_uci)
        return move, None, True
    limit = min(bot.movetime, movetime) if movetime else bot.movetime
    an = Analysis(board, limit * 0.65, bot.depth, seen=counts)
    if an.best is None or an.info.get("forced"):
        return an.best, an, False
    if an.score >= MATE_THRESHOLD and bot.sees_mate:
        return an.best, an, False
    margin = max(bot.cap, 12)
    found = an.search.candidates(board, an.score, margin, min(an.depth, 5), limit * 0.35)
    if not any(m == an.best for m, _ in found):
        found.append((an.best, an.score))
    found = [(m, s) for m, s in found if s > -MATE_THRESHOLD] or [(an.best, an.score)]
    if counts and an.score > 100:            # winning: do not shuffle into a repetition
        fresh = [(m, s) for m, s in found if not _repeats(board, m, counts)]
        found = fresh or found
    top = max(s for _, s in found)
    weights = []
    for m, s in found:
        lost = top - s
        if bot.attack:
            lost -= _attack_bonus(board, m, bot.attack)
        # even the strongest bot varies between moves that are practically equal
        weights.append(math.exp(-max(-40, lost) / max(bot.spread, 4)))
    return rng.choices([m for m, _ in found], weights)[0], an, False


def sound_moves(board, counts=None, seconds=1.2, margin=45):
    """{uci: score} of the moves the engine finds playable: within `margin` of its best."""
    an = Analysis(board, seconds * 0.7, 14, seen=counts)
    if an.best is None:
        return {}
    found = an.search.candidates(board, an.score, margin, min(an.depth, 6), seconds * 0.3)
    return {an.best.uci(): an.score, **{m.uci(): s for m, s in found}}


def _legal(board):
    from engine.movegen import generate_legal_moves
    return generate_legal_moves(board)


def _repeats(board, move, counts):
    b = board.copy()
    b.make_move(move)
    return counts.get(b.hash, 0) >= 1


def _attack_bonus(board, move, per):
    side = board.side_to_move
    b = board.copy()
    b.make_move(move)
    a = king_attack(b, side)
    bonus = per * len(a["attackers"]) - per * 0.5 * a["shield"] + (per if in_check(b) else 0)
    if offer(board, move)[0]:
        bonus += per
    return bonus
