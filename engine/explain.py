"""
Why a move got its label: a sentence or two, the moves that prove it, and the pattern to
remember. Used in Game Review, for the moves of either side, so it speaks of White and Black.

Like the coach, it states only what can be read off the board or off the lines Stockfish
found. A pattern is named only when it is really there.
"""
from engine.board import WHITE, square_to_uci
from engine.coach import MATE_THRESHOLD, _given, _join, _name, offer, pass_turn, reasons, threat_words, win_chance
from engine.movegen import generate_legal_moves, in_check
from engine.notation import to_san
from engine.rules import CHECKMATE, game_result
from engine import openings
from engine.tactics import (VALUE, attackers, attacks_from, best_capture, capture_gain, captured_value, exchange,
                            other, side_of)

MATE = 100000
LONGEST = 12               # half-moves shown, only when they end in mate; otherwise SHOWN
SHOWN = 8

PATTERNS = {
    "smothered": ("Smothered mate", "A king boxed in by its own pieces can be mated by a lone knight."),
    "back_rank": ("Back-rank mate", "A king behind its own pawns needs an escape square. Look along the last rank."),
    "mate": ("Checkmate", "Look at every check first. Forced moves are the easiest to calculate."),
    "double": ("Double check", "Two pieces give check at once, so only a king move helps. Very hard to defend."),
    "discovered_check": ("Discovered check", "One piece steps aside and the one behind it gives check. The piece that moved is free to do damage."),
    "fork": ("Fork", "One piece attacks two things at once. Look for two targets a single move can hit."),
    "skewer": ("Skewer", "The valuable piece must step aside, and the one behind it falls. Look for pieces on one line."),
    "pin": ("Pin", "The pinned piece shields something worth more, so it can hardly move. Attack it again."),
    "discovered": ("Discovered attack", "Moving one piece opens a line for another. Look at what stands behind your pieces."),
    "remover": ("Removing the defender", "If something is guarded only once, take the guard."),
    "hanging": ("Hanging piece", "Before every move, count attackers and defenders of each piece, theirs and yours."),
    "greek": ("Greek gift", "A bishop gives itself up on h7 or h2 to pull the king out, and knight and queen follow."),
    "decoy": ("Luring the king out", "Give material to drag the king into the open, then keep checking."),
    "promotion": ("Promotion", "A pawn near the end is worth more than it looks. Ask what stops it."),
}


EMPTY = type("Empty", (), {"grid": []})


def _colour(side):
    return "White" if side == WHITE else "Black"


def _play(board, move):
    b = board.copy()
    b.make_move(move)
    return b


def _count(grid):
    out = {}
    for row in grid:
        for p in row:
            if p != '.':
                out[p] = out.get(p, 0) + 1
    return out


def material(start, end, side):
    """What `side` won and lost between two positions: ({'N': 1}, {'P': 1})."""
    a, b, won, lost = _count(start.grid), _count(end.grid), {}, {}
    for k in "QRBNP":
        mine, theirs = (k, k.lower()) if side == WHITE else (k.lower(), k)
        d = (a.get(theirs, 0) - b.get(theirs, 0)) - (a.get(mine, 0) - b.get(mine, 0))
        if d:
            (won if d > 0 else lost)[k] = abs(d)
    for x, y in (("B", "N"), ("N", "B")):          # a bishop for a knight is an even trade
        n = min(won.get(x, 0), lost.get(y, 0))
        for d, k in ((won, x), (lost, y)):
            if n:
                d[k] -= n
                if not d[k]:
                    del d[k]
    return won, lost


def _pieces(found):
    words = {"Q": "queen", "R": "rook", "B": "bishop", "N": "knight", "P": "pawn"}
    num = {2: "two", 3: "three", 4: "four", 5: "five", 6: "six"}
    return _join([f"a {words[k]}" if n == 1 else f"{num.get(n, n)} {words[k]}s" for k, n in found.items()])


def _worth(found):
    return sum(VALUE[k] * n for k, n in found.items())


def mate_in(score):
    return max(1, (MATE - abs(score) + 1) // 2)


def standing(score, side):
    """A score for `side`, in words that name the colour that is better."""
    if score < 0:
        score, side = -score, other(side)
    who = _colour(side)
    if score >= MATE_THRESHOLD:
        return f"{who} mates in {mate_in(score)}"
    if score >= 500:
        return f"{who} is winning"
    if score >= 180:
        return f"{who} is clearly better"
    if score >= 70:
        return f"{who} is a little better"
    return "the game is about level"


# ------------------------------------------------------------------ patterns
def _line_targets(grid, sq):
    """For a bishop, rook or queen on `sq`: pairs (first piece hit, the piece behind it)."""
    for (r, c) in attacks_from(grid, *sq):
        if grid[r][c] == '.':
            continue
        dr, dc = (r > sq[0]) - (r < sq[0]), (c > sq[1]) - (c < sq[1])
        nr, nc = r + dr, c + dc
        while 0 <= nr < 8 and 0 <= nc < 8:
            if grid[nr][nc] != '.':
                yield (r, c), (nr, nc)
                break
            nr, nc = nr + dr, nc + dc


def pattern(board, move):
    """(key, what exactly happens) for the tactic this move plays, or None."""
    side, foe = board.side_to_move, other(board.side_to_move)
    after = _play(board, move)
    grid, to = after.grid, move.to_sq
    at = lambda sq: f"{_name(after, sq)} on {square_to_uci(sq)}"
    king, checked = after.find_king(foe), in_check(after)
    if game_result(after) == CHECKMATE:
        around = [(king[0] + r, king[1] + c) for r in (-1, 0, 1) for c in (-1, 0, 1) if (r or c) and 0 <= king[0] + r < 8 and 0 <= king[1] + c < 8]
        kind = grid[to[0]][to[1]].upper()
        if kind == 'N' and all(side_of(grid[r][c]) == foe for r, c in around):
            return "smothered", None
        home = 0 if foe != WHITE else 7
        if king[0] == home and kind in "QR" and to[0] == home and any(r != home and side_of(grid[r][c]) == foe for r, c in around):
            return "back_rank", None
        return "mate", None
    if checked:
        givers = attackers(grid, king, side)
        if len(givers) > 1:
            return "double", f"The {at(givers[0])} and the {at(givers[1])} both give check."
        if givers and givers[0] != to:
            return "discovered_check", f"The {_name(after, to)} moves away and the {at(givers[0])} gives check."
    lose, _ = best_capture(after)
    own = VALUE[grid[to[0]][to[1]].upper()]
    if checked and grid[to[0]][to[1]].upper() == 'B' and captured_value(board, move) and to in ((1, 7), (6, 7)) and max(abs(king[0] - to[0]), abs(king[1] - to[1])) == 1 and king[0] in (0, 7):
        return "greek", None
    if move.promotion and lose < 300:
        return "promotion", None
    if lose < 100 and not (checked and attackers(grid, to, foe) and capture_gain(board, move) < -80):
        hit = [s for s in attacks_from(grid, *to) if side_of(grid[s[0]][s[1]]) == foe and grid[s[0]][s[1]].upper() != 'P'
               and (grid[s[0]][s[1]].upper() == 'K' or VALUE[grid[s[0]][s[1]].upper()] > own + 50 or not attackers(grid, s, foe))]
        hit.sort(key=lambda s: -VALUE[grid[s[0]][s[1]].upper()])
        if len(hit) > 1:
            return "fork", f"The {at(to)} hits the {at(hit[0])} and the {at(hit[1])}."
        if grid[to[0]][to[1]].upper() in "BRQ":
            for a, b in _line_targets(grid, to):
                pa, pb = grid[a[0]][a[1]], grid[b[0]][b[1]]
                if side_of(pa) != foe or side_of(pb) != foe or pa.upper() == 'P' or pb.upper() == 'P':
                    continue
                va, vb = VALUE[pa.upper()], VALUE[pb.upper()]
                if va > vb and va > own and (vb > own + 50 or not attackers(grid, b, foe)):
                    return "skewer", f"The {at(a)} must move, and the {at(b)} behind it falls."
                if vb > va and (vb >= 10000 or vb > own + 50) and a not in attackers(grid, to, foe):
                    return "pin", f"The {at(a)} is pinned to the {_name(after, b)}."
    if captured_value(board, move):
        for r in range(8):
            for c in range(8):
                if (r, c) != to and side_of(grid[r][c]) == foe and grid[r][c].upper() not in "PK" and to in attackers(board.grid, (r, c), foe) \
                        and exchange(grid, (r, c), side) >= 200 > exchange(board.grid, (r, c), side):
                    return "remover", f"The {_name(board, to)} was guarding the {at((r, c))}."
        if capture_gain(board, move) >= 280 and not attackers(grid, to, foe):
            return "hanging", f"Nothing guarded the {_name(board, to) if board.piece_at(to) != '.' else 'pawn'} on {square_to_uci(to)}."
    for r in range(8):                     # a line opened behind the piece that moved
        for c in range(8):
            if (r, c) == to or side_of(grid[r][c]) != side or grid[r][c].upper() not in "BRQ" or board.grid[r][c] != grid[r][c]:
                continue
            was = set(attacks_from(board.grid, r, c))
            for s in attacks_from(grid, r, c):
                p = grid[s[0]][s[1]]
                if s not in was and side_of(p) == foe and p.upper() in "RQ" and VALUE[p.upper()] > VALUE[grid[r][c].upper()] and lose < 100:
                    return "discovered", f"The {_name(after, to)} moves away and the {at((r, c))} now hits the {at(s)}."
    return None


def _card(found):
    if not found:
        return None
    key, detail = found
    name, tip = PATTERNS[key]
    return {"key": key, "name": name, "detail": detail, "tip": tip}


# ------------------------------------------------------------------ lines
def _balance(board, side):
    """Who has more on the board: "Black has an extra knight. " or "White has a rook for a knight. " """
    won, lost = material(EMPTY, board, side)
    if _worth(won) < _worth(lost):
        side, won, lost = other(side), lost, won
    if not won or _worth(won) - _worth(lost) < 90:
        return ""
    if lost:
        return f"{_colour(side)} has {_pieces(won)} for {_pieces(lost)}. "
    text = _pieces(won)
    return f"{_colour(side)} has {'an extra ' + text[2:] if sum(won.values()) == 1 else text + ' more'}. "


def line(board, ucis, key, title, back, score, side):
    """A variation with a short note on each move. It stops once the material has settled."""
    b, steps, states = board.copy(), [], [board.copy()]
    for u in ucis[:LONGEST]:
        legal = generate_legal_moves(b)
        m = next((x for x in legal if x.uci() == u), None)
        if m is None:
            break
        why = reasons(b, m, "the")
        found = pattern(b, m)
        if found and found[0] in ("fork", "skewer", "pin", "discovered", "discovered_check", "double", "remover"):
            why = [found[1][0].lower() + found[1][1:-1]] if found[0] != "fork" else why
        note = _join(why[:2]) if why else ""
        steps.append({"uci": u, "san": to_san(b, m, legal), "white": b.side_to_move == WHITE, "note": (note[0].upper() + note[1:] + ".") if note else ""})
        b.make_move(m)
        states.append(b.copy())
    if not steps:
        return None
    mate = game_result(b) == CHECKMATE
    if not mate:
        swing = lambda s: (lambda w, x: _worth(w) - _worth(x))(*material(board, s, side))
        quiet = [i for i in range(1, min(len(steps), SHOWN) + 1) if not in_check(states[i]) and best_capture(states[i])[0] < 100] or [min(len(steps), SHOWN)]
        end = quiet[-1]
        while len(quiet) > 1 and quiet[-2] >= 3 and swing(states[quiet[-2]]) == swing(states[end]):
            quiet.pop()
            end = quiet[-1]
        steps, b = steps[:end], states[end]
    gained = (lambda w, x: _worth(w) - _worth(x))(*material(board, b, side))
    verdict = standing(score, side)
    what = "Checkmate." if mate else f"{_balance(b, side)}{verdict[0].upper() + verdict[1:]}."
    return {"key": key, "title": title, "back": back, "moves": steps, "end": what, "mate": mate, "swing": gained, "score": score if side == WHITE else -score}


# ------------------------------------------------------------------ why it went wrong
def _cause(board, move, reply, mate):
    """(sentence, pattern) for what the best answer to a bad move takes advantage of."""
    side, foe = board.side_to_move, other(board.side_to_move)
    after = _play(board, move)
    san = to_san(after, reply, generate_legal_moves(after))
    if mate:
        return f"It lets {_colour(foe)} mate by force, starting with {san}.", "mate"
    sq, found = reply.to_sq, pattern(after, reply)
    if captured_value(after, reply) and capture_gain(after, reply) >= 90 and after.piece_at(sq) != '.':
        what = f"{_name(after, sq)} on {square_to_uci(sq)}"
        if sq == move.to_sq:
            return f"The {_name(after, sq)} is not safe on {square_to_uci(sq)}: {san} takes it.", "hanging"
        if exchange(board.grid, sq, foe) >= 90:
            return f"The {what} was already under attack, and this does nothing about it. {san} takes it.", "hanging"
        if move.from_sq in attackers(board.grid, sq, side):
            return f"The {_name(board, move.from_sq)} was guarding the {what}. Now {san} takes it.", "hanging"
        return f"It leaves the {what} open to {san}.", "hanging"
    if found and found[1]:
        return f"It allows {san}. {found[1]}", found[0]
    r = [x for x in reasons(after, reply, "the") if "out of danger" not in x]
    sharp = mate or in_check(_play(after, reply)) or captured_value(after, reply)
    return (f"It allows {san}, which {_join(r[:2])}." if r and sharp else f"{_colour(foe)} simply answers {san}."), None


def explain(board, move, row, before, after=None, taken=None, threat=None, back=False):
    """board: before the move. row: its review. before/after: coach.Given for the positions
    before and after it. taken: a Given for the position where the offered piece was taken.
    threat: (uci, score), the mover's best move if the other side did nothing.
    back: the move before was a capture on the same square, so this takes back."""
    side, foe = board.side_to_move, other(board.side_to_move)
    me, them, label, san = _colour(side), _colour(foe), row["label"], row["san"]
    sign = 1 if side == WHITE else -1
    best, played = sign * row["score_before"], sign * row["score_after"]
    now = _play(board, move)
    offered, taker = offer(board, move) if row["sacrifice"] else (0, None)
    if not offered and label not in ("book", "forced", "inaccuracy", "mistake", "miss", "blunder"):
        # it can be taken at a profit, so show what happens if it is
        grabs = [(capture_gain(now, m), -VALUE[now.piece_at(m.from_sq).upper()], i, m) for i, m in enumerate(generate_legal_moves(now)) if m.to_sq == move.to_sq]
        if grabs and max(grabs)[0] - captured_value(board, move) >= 110:
            taker = max(grabs)[3]
    points, lines, card = [], [], None
    own = [m for m in reasons(board, move, "the")]
    if back and own and own[0].startswith(("takes the", "trades")):
        own[0] = f"takes back on {square_to_uci(move.to_sq)}"
    does = f"It {_join(own[:2])}." if own else ""
    reply = after.best if after else None
    mine = lambda a: -a.score                       # a score in the position after the move, for the mover
    path = lambda a: [m.uci() for m, _ in a.pv]
    tail = lambda: line(now, path(after), "next", "What follows", 0, mine(after), side) if after else None
    good = lambda title: line(board, path(before), "best", title, 1, before.score, side) if before else None
    others = [(u, s) for u, s in (before.scores.items() if before else ()) if u != move.uci()]
    if game_result(now) == CHECKMATE:
        return {"points": ["Checkmate. Nothing beats that."], "pattern": _card(pattern(board, move)), "lines": [], "want": None}


    def if_taken():
        legal = generate_legal_moves(now)
        took = line(now, [taker.uci()] + path(taken), "taken", f"If {them} takes", 0, taken.score, side)
        lines.append(took)
        answer = took["moves"][1]["san"] if len(took["moves"]) > 1 else None
        if answer:
            points.append(f"If {to_san(now, taker, legal)}, then {answer}" + (" is checkmate." if answer.endswith("#") else f" and {standing(taken.score, side)}." if abs(taken.score) >= 70 else " keeps the balance."))
        found = pattern(_play(now, taker), taken.best) if taken.best else None
        if found and found[0] != "pin":
            return _card(found)
        return _card(("decoy", None)) if now.piece_at(taker.from_sq).upper() == 'K' else None

    if offered and label in ("brilliant", "brave"):
        points.append(f"{me} gives {_given(board, move)} on purpose.")
        if taken:
            card = if_taken() or card
        if after and reply != taker:
            t = tail()
            t["title"] = f"If {them} declines"
            lines.append(t)
            if taken and taken.score - mine(after) >= 100:            # a quick search can be off by half a pawn
                points.append(f"{them} does better not to take.")
        if label == "brave":
            points.append(f"With perfect defence it costs {(best - played) / 100:.1f} pawns, but the defender has to find it.")
    elif label in ("inaccuracy", "mistake", "miss", "blunder"):
        change = (standing(best, side), standing(played, side))
        cause, kind = _cause(board, move, reply, played <= -MATE_THRESHOLD) if reply else ("", None)
        if label == "miss" or (best >= MATE_THRESHOLD and played > -180):
            points.append(f"{row['best_san']} was the chance: {change[0]}.")
            lines += [good("What was there"), tail()]
            card = _card(pattern(board, before.best)) if before else None
        else:
            points.append(cause)
            lines += [line(now, path(after), "bad", "What it allows", 0, mine(after), side) if after else None, good(f"Better: {row['best_san']}")]
            if kind and PATTERNS.get(kind):
                found = pattern(now, reply)
                card = _card(found if found and found[0] == kind else (kind, None))
            r = reasons(board, before.best, "the") if before and before.best else None
            points.append(f"{row['best_san']} was better: it {_join(r[:2])}." if r else f"{row['best_san']} was better.")
        if change[0] != change[1]:
            points.append(f"Before it, {change[0]}. Now {change[1]}.")
    else:
        if label == "book":
            text = row["text"]
            points.append(text.split(" is a book move: ")[1].join(["Known theory: ", ""]) if " is a book move: " in text else "Known opening theory.")
            note = next((n for k, n in openings.NOTES.items() if text.rstrip(".").endswith(k.split(": ")[-1])), None)
            if note:
                points.append(note)
        if label == "tricky":
            points.append(row["text"])
            does = ""
        if in_check(board):
            if len(generate_legal_moves(board)) <= 3:
                points.append(f"{me} is in check and has {_few(len(generate_legal_moves(board)))}.")
            does = "" if own[:1] == ["moves the king out of danger"] else does
        if does:
            points.append(does)
        if threat and label != "book":
            passed = pass_turn(now)
            m = next((x for x in generate_legal_moves(passed) if x.uci() == threat[0]), None) if passed else None
            t = threat_words(passed, m, threat[1]) if m else None
            if t and (t["mate"] or capture_gain(passed, m) >= 90 and captured_value(passed, m)):
                r = [x for x in reasons(passed, m, "the") if "out of danger" not in x]
                points.append(f"It threatens mate, starting with {t['san']}." if t["mate"] and r[:1] != ["is checkmate"] else f"It threatens {t['san']}" + (f", which {r[0]}." if r else "."))
        if taken and taker:
            card = if_taken()
        # the next best move shows what this one avoids
        if others and label not in ("book", "forced"):
            u, s = max(others, key=lambda x: x[1])
            if win_chance(best) - win_chance(s) >= 8 and u in before.replies:
                alt = line(board, [m.uci() for m, _ in before.replies[u]], "why", f"Why not {before.replies[u][0][1]}?", 1, s, side)
                lines.append(alt)
                if standing(s, side) != standing(best, side):
                    points.append(f"The next best move, {before.replies[u][0][1]}, is worse: {standing(s, side)}.")
        t = tail()
        if t:
            lines.insert(0, t)
        found = pattern(board, move) if label != "book" else None
        card = (_card(found) if found and not (back and found[0] == "hanging") else None) or card
        if label in ("good", "tricky") and row["best_san"] and row["best"] != row["uci"]:
            lines.append(good(f"A little better: {row['best_san']}"))
        if len(points) < 2 and label not in ("book", "forced"):
            points.append(f"After it, {standing(played, side)}.")
    want = taker.uci() if taker and not taken and not (offered and label not in ("brilliant", "brave")) else None
    return {"points": [p for p in points if p][:4], "pattern": card, "lines": [x for x in lines if x][:3], "want": want}


def bait_line(board, ucis, score, side, san):
    """What happens when a tricky move works: the natural answer, and the punishment."""
    return line(board, ucis, "bait", f"If they fall for it: {san}", 0, score, side)


def _few(n):
    return "only one legal move" if n == 1 else f"only {({2: 'two', 3: 'three', 4: 'four'}).get(n, n)} legal moves" if n <= 4 else f"{n} legal moves"
