// What the app may show while you play. Each part can be switched on by itself.
export const PARTS = [['bar', 'Evaluation bar'], ['lines', 'Best lines'], ['best', 'Best move arrow'], ['threats', 'Threat arrows'], ['signs', 'Move signs and comments']]
export const ASSIST = { bar: true, lines: true, best: true, threats: true, signs: true }
const COACH = { bar: true, signs: true }
/** Older games and lessons only say whether the coach is on. */
export const helpOf = (g) => g.help || (g.coach && g.coach !== 'off' ? COACH : {})
export const anyHelp = (h) => PARTS.some(([k]) => h[k])
