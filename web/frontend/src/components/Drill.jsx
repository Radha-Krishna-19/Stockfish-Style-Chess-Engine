import Icon from './Icon'

const Head = ({ title, onBack }) => <div className="panel-title"><button className="icon-btn" aria-label="Back" onClick={onBack}><Icon name="prev" /></button><h1>{title}</h1></div>
/** The layout of every drill: a board, and beside it a title, the question and one button. */
export const Frame = ({ board, children, foot, ...head }) => (
  <section className="stage"><span className="evalbar-gap" /><div className="board-col">{board}</div>
    <aside className="side setup"><Head {...head} /><div className="solve vision">{children}</div><div className="solve-foot">{foot}</div></aside></section>
)
