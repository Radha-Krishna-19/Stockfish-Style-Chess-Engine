// One consistent stroke icon set for the controls.
const P = {
  flame: 'M12 3c1 4 5 5.5 5 10.5a5 5 0 01-10 0c0-2 1-3 2-4 .3 1.500 1 2 1.500 2C11 9 10 6 12 3z', book: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v13c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v13', stop: 'M12 3a9 9 0 100 18 9 9 0 000-18M6 6l12 12',
  board: 'M4 4h16v16H4zM4 12h16M12 4v16', target: 'M12 3a9 9 0 100 18 9 9 0 000-18M12 8a4 4 0 100 8 4 4 0 000-8', check: 'M4 6h9M4 12h6M4 18h6M13 16l3 3 5-7', scope: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13M15.5 15.5L21 21', list: 'M4 6h16M4 12h16M4 18h10', spark: 'M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3', chip: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18M12 7v5l3 2',
  first: 'M6 5v14M18 6l-8 6 8 6V6z', prev: 'M15 6l-6 6 6 6', next: 'M9 6l6 6-6 6', last: 'M18 5v14M6 6l8 6-8 6V6z',
  flip: 'M7 4v16M7 4L4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3', sound: 'M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 010 6', undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-2', flag: 'M6 21V4M6 5c4-2 7 2 12 0v9c-5 2-8-2-12 0', hint: 'M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0012 3z',
  save: 'M12 4v11M7 11l5 5 5-5M5 20h14', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 104 0 2 2 0 10-4 0M6 17a2 2 0 104 0 2 2 0 10-4 0', plus: 'M12 5v14M5 12h14', play: 'M7 5l12 7-12 7z', pause: 'M8 5v14M16 5v14', close: 'M6 6l12 12M18 6L6 18', tick: 'M5 12.500l4.500 4.500L19 7.500', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', rise: 'M4 18l5-6 4 3 7-9M15 6h5v5',
  mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6',
}
export default function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>
}
