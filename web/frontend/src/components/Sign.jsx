// The mark on a move, drawn here: !! ! star thumb tick book ?! ? cross ??
const Bang = ({ x }) => <g transform={`translate(${x} 0)`}><path d="M-1.750 5.400h3.500l-.55 8.300h-2.400z" strokeWidth="1" stroke="currentColor" strokeLinejoin="round" /><circle cy="17.500" r="1.850" /></g>
const Ask = ({ x }) => <g transform={`translate(${x} 0)`}><path d="M-2.900 8.300a2.950 2.950 0 1 1 4.500 2.500C.5 11.500 0 12.200 0 13.500" fill="none" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" /><circle cy="17.500" r="1.700" /></g>
const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round', strokeLinejoin: 'round' }
const DRAWN = {
  brilliant: <><Bang x={8.700} /><Bang x={15.300} /></>,
  great: <Bang x={12} />,
  tricky: <path d="M12 4.200c.9 3.900 3 6 6.900 6.900-3.900.9-6 3-6.900 6.900-.9-3.900-3-6-6.900-6.900 3.900-.9 6-3 6.900-6.900zM18.200 15.400c.35 1.500 1.100 2.250 2.600 2.600-1.500.35-2.250 1.100-2.600 2.600-.35-1.500-1.100-2.250-2.600-2.600 1.500-.35 2.250-1.100 2.600-2.600z" />,
  brave: <><Bang x={7.800} /><Ask x={15.200} /></>,
  best: <path d="M12 4.600l2.250 4.700 5.150.7-3.750 3.600.9 5.100L12 16.250 7.450 18.700l.9-5.100L4.600 10l5.150-.7z" />,
  excellent: <path d="M5 11h2.600v7.500H5zM8.800 11l3-6.100c1.500 0 2.300 1.100 2 2.500l-.5 2.500h4.300c1.100 0 1.800 1 1.500 2l-1.500 5.200c-.25.85-.95 1.400-1.800 1.400h-5.200c-.7 0-1.300-.3-1.800-.7z" />,
  good: <path d="M6.500 12.400l3.700 3.700 7.300-7.900" {...line} />,
  book: <path d="M11.300 7.700C9.600 6.500 7.300 6.200 4.900 6.500v10.300c2.400-.3 4.700 0 6.400 1.200zM12.700 7.700c1.700-1.200 4-1.500 6.400-1.200v10.300c-2.400-.3-4.700 0-6.400 1.200z" />,
  forced: <path d="M6 12h11M13 7.500l4.500 4.500-4.500 4.500" {...line} />,
  inaccuracy: <><Ask x={8.300} /><Bang x={16} /></>,
  mistake: <Ask x={12} />,
  miss: <path d="M7.700 7.700l8.600 8.600M16.300 7.700l-8.600 8.600" {...line} />,
  blunder: <><Ask x={8} /><Ask x={16} /></>,
}
export default function Sign({ label }) { return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{DRAWN[label]}</svg> }
