"""Minimal PGN export -- enough for lichess.org/chess.com import and to
give the "client" a record of games played, which any real chess app has."""
import os
import datetime

GAMES_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "games")

RESULT_TAGS = {
    'white_win': '1-0', 'black_win': '0-1',
    'draw': '1/2-1/2', 'unfinished': '*',
}


def build_pgn(white_name, black_name, san_moves, result_key, extra_tags=None):
    tags = {
        "Event": "Casual Game",
        "Site": "Local",
        "Date": datetime.date.today().strftime("%Y.%m.%d"),
        "Round": "-",
        "White": white_name,
        "Black": black_name,
        "Result": RESULT_TAGS.get(result_key, '*'),
    }
    if extra_tags:
        tags.update(extra_tags)

    lines = [f'[{k} "{v}"]' for k, v in tags.items()]
    lines.append("")

    move_text = []
    for i, san in enumerate(san_moves):
        if i % 2 == 0:
            move_text.append(f"{i // 2 + 1}.{san}")
        else:
            move_text.append(san)
    move_text.append(tags["Result"])
    lines.append(" ".join(move_text))
    return "\n".join(lines) + "\n"


def save_pgn(pgn_text):
    os.makedirs(GAMES_DIR, exist_ok=True)
    filename = datetime.datetime.now().strftime("game_%Y%m%d_%H%M%S.pgn")
    path = os.path.join(GAMES_DIR, filename)
    with open(path, "w", encoding="utf-8") as f:
        f.write(pgn_text)
    return path
