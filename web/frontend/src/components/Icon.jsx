// One consistent stroke icon set for the controls.
const P = {
  first: 'M6 5v14M18 6l-8 6 8 6V6z', prev: 'M15 6l-6 6 6 6', next: 'M9 6l6 6-6 6', last: 'M18 5v14M6 6l8 6-8 6V6z',
  flip: 'M7 4v16M7 4L4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3', sound: 'M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 010 6', mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6',
}
export default function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>
}
