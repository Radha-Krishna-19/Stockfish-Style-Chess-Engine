// Opening a page at a certain place: aim() before going there, take() once when it opens.
let want = null
export const aim = (x) => { want = x }
export const take = (page) => { if (want?.page !== page) return null; const w = want; want = null; return w }
