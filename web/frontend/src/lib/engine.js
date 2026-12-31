// Stockfish 19 (lite, single thread), compiled to WebAssembly and running in this browser.
// It talks UCI, a text protocol. Positions queue up; a newer request may cut an older one short.
const FILE = '/stockfish/stockfish-19-lite-single.js'
const MATE = 100000

// "info depth 12 multipv 1 score cp 31 ... pv e2e4 e7e5" -> {k, depth, nodes, uci, score, pv}, or null; wdl is win, draw and loss per thousand
export function parseInfo(text) {
  if (!text.startsWith('info ') || !text.includes(' pv ') || /(upper|lower)bound/.test(text)) return null
  const num = (key) => Number(text.match(new RegExp(` ${key} (-?\\d+)`))?.[1] ?? 0)
  const pv = text.slice(text.indexOf(' pv ') + 4).trim().split(' ')
  const mate = text.match(/score mate (-?\d+)/)
  const score = mate ? (Number(mate[1]) > 0 ? MATE - 2 * Number(mate[1]) : -MATE - 2 * Number(mate[1])) : num('score cp')
  const wdl = text.match(/ wdl (\d+) (\d+) (\d+)/)
  return { ...(wdl ? { wdl: wdl.slice(1).map(Number) } : {}), k: num('multipv') || 1, depth: num('depth'), nodes: num('nodes'), uci: pv[0], score, pv }
}

export class Missing extends Error {}
const aborted = () => new DOMException('Stopped', 'AbortError')

export class Stockfish {
  options = {}
  queue = Promise.resolve()
  hear = null

  boot() {
    this.ready ||= new Promise((ok, no) => {
      const fail = () => no(new Missing('Stockfish could not start in this browser.'))
      try {
        this.worker = new Worker(FILE)
        this.worker.onerror = fail
        this.worker.onmessage = (e) => {
          const text = typeof e.data === 'string' ? e.data : ''
          if (text === 'uciok') this.say('isready')
          else if (text === 'readyok') ok()
          else this.hear?.(text)
        }
        this.say('uci')
        setTimeout(fail, 20000)
      } catch { fail() }
    })
    return this.ready
  }

  say(text) { this.worker.postMessage(text) }
  set(name, value) { if (this.options[name] !== value) { this.options[name] = value; this.say(`setoption name ${name} value ${value}`) } }

  /** Best lines for one position: {lines: [{uci, score, pv}], depth, nodes, ms, best}. Scores are for the side to move. */
  search(job) {
    const mine = this.queue.then(() => this.run(job))
    this.queue = mine.catch(() => {})
    return mine
  }

  async run({ fen, moves = [], ms = 300, lines = 1, options = {}, nodes: limit, only, signal, onInfo, onCut }) {
    await this.boot()
    if (signal?.aborted) throw aborted()
    return new Promise((ok, no) => {
      const found = [], began = performance.now()
      let depth = 0, nodes = 0
      const stop = () => this.say('stop')
      signal?.addEventListener('abort', stop, { once: true })
      this.hear = (text) => {
        const i = parseInfo(text)
        if (i) {
          found[i.k - 1] = { uci: i.uci, score: i.score, pv: i.pv, wdl: i.wdl }
          depth = i.depth; nodes = i.nodes
          if (i.k === 1) onInfo?.({ lines: found.filter(Boolean), depth, nodes })
        } else if (text.startsWith('bestmove')) {
          this.hear = null
          signal?.removeEventListener('abort', stop)
          const out = { lines: found.filter(Boolean), depth, nodes, ms: performance.now() - began, best: text.split(' ')[1] }
          if (signal?.aborted) { onCut?.(out); no(aborted()) } else ok(out)
        }
      }
      this.set('UCI_ShowWDL', true)
      this.set('MultiPV', lines)
      for (const [k, v] of Object.entries(options)) this.set(k, v)
      this.say(`position ${fen ? `fen ${fen}` : 'startpos'}${moves.length ? ` moves ${moves.join(' ')}` : ''}`)
      this.say(`go ${limit ? `nodes ${limit}` : `movetime ${Math.round(ms)}`}${only ? ` searchmoves ${only.join(' ')}` : ''}`)
    })
  }
}
