// The rated opponent's mouth. It talks only when something happened on the board, never tells you
// what is best before you have moved, and never says the same line twice in a game.
// It laughs at moves, not at people.
import { captured } from './game'
import { dead } from './opponents'

const LINES = {
  hello: ['Good luck. One of us needs it.', 'I cleared my evening for this. Shouldn’t have.', 'Take White’s side, take Black’s side. Same result.', 'Oh, it’s you. I’ll warm up during the game.', 'I already saved this one under “wins”.', 'Shall I use both hands, or make it fair?'],
  queen: ['For me? You shouldn’t have.', 'A whole queen. And it’s not even my birthday.', 'I’ll keep her next to the others.', 'She looked happier on my side anyway.', 'Queen’s gone. Do you want a minute alone?'],
  rare: ['I looked it up. {p} of {r}-rated players do that. The rest have standards.', '{p} of {r}-rated players choose that. You’re one of a kind.'],
  blunder: ['I had a plan. Yours is better for me.', 'Did your mouse slip? Say yes. Please say yes.', 'I need a second. I’m framing that one.', 'Bold. Wrong, but bold.', 'You looked at the whole board and picked that?', 'I’ve seen pawns with better judgement.', 'That move just asked me to apologise to chess.', 'Somewhere, your opening book just closed itself.', 'Keep going. I’m writing a “what not to do” chapter.'],
  mistake: ['Interesting. Not good. Interesting.', 'I’ll allow it.', 'Is that the plan, or did the plan leave?', 'Thank you. I was running out of ideas.', 'Your pieces are holding a meeting about you.'],
  missed: ['I left the door open. You admired the door.', 'You had me there. Don’t check now, it’s gone.', 'Phew. I almost had to try.'],
  caught: ['That was a test. You passed. Don’t get used to it.', 'Fine. You found it. I’ll say it was on purpose.', 'I let you have that one. Prove I didn’t.'],
  brilliant: ['Who told you that?', 'I don’t like that move. I respect it. I don’t like it.', 'Okay. Who are you and where is my usual opponent?'],
  check: ['Your king should jog more.', 'Knock knock.', 'Excuse me, Your Majesty.', 'Run. It’s good for the heart.'],
  knight: ['A queen would have been too easy.', 'I already know how to win with a queen.'],
  pawn: ['I’ll take that too. No, I don’t need it.', 'Leave nothing on the plate, my mother said.', 'One more for the collection.'],
  walk: ['My king wants to see this up close.', 'Don’t mind him. He’s only here to watch.'],
  ahead: ['You can resign. I won’t tell anyone. I’ll tell everyone.', 'Should I play the rest with my eyes closed?', 'This is the part where I pretend to think.'],
  undo: ['Take your time. I’ll beat this version too.', 'Again? We both saw it.', 'Sure. Let’s pretend.', 'At this rate I’m playing three of you.', 'Undo fixes the move. Not the player who chose it.'],
  hint: ['Even your helper sighed.', 'Ask a friend. I’ll wait.', 'So now it’s two against one. Still fine.', 'Two brains. Good. You were one short.'],
  slow: ['Still there? The pieces are gathering dust.', 'Thinking won’t help. But I admire the effort.'],
  won: ['Same time tomorrow? I enjoy easy evenings.', 'Good game. Mostly for me.', 'Don’t be sad. Your king had a lovely walk.', 'That goes in my highlights. You’re in it. Briefly.'],
  resigned: ['Smartest move you made today.', 'Resigning. Your most accurate move.', 'And I still had jokes left.'],
  lost: ['I was going easy on you. We both know I wasn’t.', 'Well played. I’ll deny saying that.', 'Enjoy it. I’m already setting up the pieces.', 'My mouse slipped. For forty moves.'],
  drew: ['A draw. I’ll tell people I won.', 'Half a point each. You got the bigger half.'],
}
// how sure it is to speak; the big moments always get a line, small ones would soon be noise
const CHANCE = { mistake: 0.45, check: 0.3, pawn: 0.7, blunder: 0.9 }
const BIG = new Set(['hello', 'queen', 'brilliant', 'knight', 'won', 'lost', 'drew', 'resigned'])
const ONCE = new Set(['hello', 'ahead', 'slow'])
const GAP = 4                    // half-moves of silence after an ordinary line

/** Does this opponent talk? Only the one set by rating, and only in a normal game. */
export const talks = (g) => g.mode === 'play' && g.talk !== false && /^(elo|maia|sf)-/.test(g.bot)

/** What there is to say about the last move, or null. `rows` are the reviews so far. */
export function moment({ moves, fens, sans, rows, human, showed }) {
  const n = moves.length, uci = moves[n - 1]
  if (!n) return null
  const byYou = (n % 2 === 1) === (human === 'white'), row = rows[n - 1], prev = rows[n - 2]
  if (byYou) {
    if (!row) return null
    const slipped = ['mistake', 'blunder', 'miss'].includes(prev?.label)      // it went wrong just before
    if (row.label === 'brilliant') return 'brilliant'
    if (slipped) return row.uci === row.best ? 'caught' : ['miss', 'mistake', 'blunder', 'inaccuracy'].includes(row.label) ? 'missed' : null
    if (row.label === 'miss') return 'missed'
    if (row.label === 'blunder') return row.people?.played > 0 && row.people.played < 0.04 && n > 8 ? 'rare' : 'blunder'
    return row.label === 'mistake' ? 'mistake' : null
  }
  if (showed) return showed
  const lead = (fen) => captured(fen).lead * (human === 'white' ? -1 : 1)     // its material minus yours
  const gone = (fen) => fen.split(' ')[0].split(human === 'white' ? 'Q' : 'q').length - 1
  if (gone(fens[n]) < gone(fens[n - 1]) && lead(fens[n]) >= 4 && uci) return 'queen'
  if (lead(fens[n]) >= 9 && n > 30) return 'ahead'
  return /\+$/.test(sans[n - 1] || '') ? 'check' : null
}

const share = (p) => (p < 0.01 ? 'fewer than 1%' : `${Math.round(p * 100)}%`)
/** Pick a line that has not been used, and rather not one `heard` in recent games. said: {used: [ids], at: ply it last spoke}. */
export function speak(kind, { said = {}, ply = 0, row, heard = [] } = {}, rnd = Math.random) {
  const used = said.used || []
  if (ONCE.has(kind) && used.some((u) => u.replace(/\d/g, '') === kind)) return null
  if (!LINES[kind] || (!BIG.has(kind) && ((ply - (said.at ?? -GAP) < GAP && !['undo', 'hint'].includes(kind)) || rnd() > (CHANCE[kind] ?? 1)))) return null
  const left = LINES[kind].map((text, i) => ({ id: `${kind}${i}`, text })).filter((l) => !used.includes(l.id))
  const fresh = left.filter((l) => !heard.includes(l.id)), free = fresh.length ? fresh : left       // not one from the last few games
  if (!free.length) return null
  const l = free[Math.floor(rnd() * free.length)]
  const text = l.text.replace('{p}', share(row?.people?.played ?? 0)).replace('{r}', row?.people?.rating ?? '')
  return { text: text[0].toUpperCase() + text.slice(1), said: { used: [...used, l.id], at: ply } }
}

// ---- winning with bad manners. Only when it is completely won, and Stockfish has to agree
// that the rude move still wins, so it never costs the game.
export const WON = 900, SHOWS = 6          // centipawns; at most this many times a game
const at = (fen, sq) => {
  const row = fen.split(' ')[0].split('/')[8 - sq[1]].replace(/\d/g, (d) => ' '.repeat(d))
  return row[sq.charCodeAt(0) - 97].trim()
}
/** The rude moves worth checking: [{uci, kind}]. */
export function rude({ fen, legal, best }) {
  const mine = fen.split(' ')[1], lead = captured(fen).lead * (mine === 'w' ? 1 : -1)
  if (lead < 7) return []
  const out = []
  if (/q$/.test(best) && legal.includes(best.slice(0, 4) + 'n')) out.push({ uci: best.slice(0, 4) + 'n', kind: 'knight' })
  for (const uci of legal) if (at(fen, uci.slice(2, 4)).toLowerCase() === 'p' && uci.length === 4) out.push({ uci, kind: 'pawn' })
  // the king strolls over only when there is nothing left that could hurt it
  const theirs = fen.split(' ')[0].replace(mine === 'w' ? /[^a-z]/g : /[^A-Z]/g, '').toLowerCase()
  if (!/[qrbn]/.test(theirs)) {
    const find = (k) => { for (const f of 'abcdefgh') for (const r of '12345678') if (at(fen, f + r) === k) return f + r; return 'a1' }
    const foe = find(mine === 'w' ? 'k' : 'K'), far = (s) => Math.max(Math.abs(s.charCodeAt(0) - foe.charCodeAt(0)), Math.abs(s[1] - foe[1]))
    for (const uci of legal) if (at(fen, uci.slice(0, 2)).toLowerCase() === 'k' && at(fen, uci.slice(2, 4)) === '' && far(uci.slice(2, 4)) < far(uci.slice(0, 2)) && far(uci.slice(0, 2)) > 3) out.push({ uci, kind: 'walk' })
  }
  return out.slice(0, 8)
}
/** The rudest checked move that still wins easily, or null. */
export function rudest(tries, lines) {
  const ok = tries.filter((t) => { const l = lines.find((x) => x.uci === t.uci); return l && !dead(l) && l.score >= WON })
  return ok.find((t) => t.kind === 'knight') || ok.find((t) => t.kind === 'pawn') || ok[0] || null
}
