/** The mark: a knight's move. Everybody else goes straight; you land where they did not look. */
export default function Logo({ size = 26 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect className="logo-path" x="4" y="22" width="8" height="8" /><rect className="logo-path" x="4" y="12" width="8" height="8" /><rect className="logo-path" x="4" y="2" width="8" height="8" />
      <rect className="logo-goal" x="14" y="2" width="15" height="15" />
    </svg>)
}
