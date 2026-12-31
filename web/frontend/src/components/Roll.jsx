/** A number whose digits roll to their new value, like a counter. */
export default function Roll({ value }) {
  const s = String(value)
  return (
    <span className="roll" role="text" aria-label={s}>{[...s].map((c, i) => (/\d/.test(c)
      ? <span key={s.length - i} className="reel" aria-hidden="true"><span style={{ transform: `translateY(${-Number(c) * 10}%)` }}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <i key={d}>{d}</i>)}</span></span>
      : <span key={c + i} className="word" aria-hidden="true">{c}</span>))}</span>
  )
}
