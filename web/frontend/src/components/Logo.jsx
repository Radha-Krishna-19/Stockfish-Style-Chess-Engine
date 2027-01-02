/** The mark: "!!", the sign for a brilliant move. The short one is them, the tall one is you. */
export default function Logo({ size = 26 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <g className="logo-path"><path d="M6 12h8L10.600 22H6z" /><path d="M4.600 25h5.400l-1.600 5H3z" /></g>
      <g className="logo-goal"><path d="M19.500 2H30l-7.200 20h-6z" /><path d="M16 25h6l-1.800 5h-6z" /></g>
    </svg>)
}
