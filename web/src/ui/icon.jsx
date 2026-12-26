// The icons are drawn as lines in a square of 24 by 24. Each one takes the colour of the text around it.
const PATHS = {
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  talk: 'M5.5 5h13A1.5 1.5 0 0120 6.5v8a1.5 1.5 0 01-1.5 1.5H12l-4.5 4v-4h-2A1.5 1.5 0 014 14.5v-8A1.5 1.5 0 015.5 5z',
  up: 'M12 19V5M6 11l6-6 6 6',
  more: 'M4 12a1 1 0 102 0 1 1 0 10-2 0M11 12a1 1 0 102 0 1 1 0 10-2 0M18 12a1 1 0 102 0 1 1 0 10-2 0',
  panel: 'M4 5h16v14H4zM14.5 5v14',
  plan: 'M4 7h9M4 12h6M4 17h9M17 9v8M13.5 13.5L17 17l3.5-3.5',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M9 6v12M15 6v12',
  stop: 'M7 7h10v10H7z',
  repeat: 'M5 11a7 7 0 0112-4l2 2M19 5v4h-4M19 13a7 7 0 01-12 4l-2-2M5 19v-4h4',
  note: 'M6 4h9l4 4v12H6zM9 12h7M9 16h5',
  flag: 'M6 21V4h11l-2 4 2 4H6',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4.5 4.5',
  gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
  agent: 'M7 8h10a2 2 0 012 2v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7a2 2 0 012-2zM12 8V4M9.5 13v1M14.5 13v1',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  edit: 'M5 19l1-4L16.5 4.5l3 3L9 18z',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  filter: 'M4 6h16M7 12h10M10 18h4',
  calendar: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  habit: 'M12 3a9 9 0 109 9M8 12l3 3 9-10',
  focus: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z',
  chart: 'M5 20V11M12 20V4M19 20v-6',
  place: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11zM12 7.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  skip: 'M5 6l8 6-8 6zM17 6v12',
  clock: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z',
  board: 'M4 5h5v14H4zM10 5h5v9h-5zM16 5h4v11h-4z',
  phone: 'M8 3h8a1.5 1.5 0 011.5 1.5v15A1.5 1.5 0 0116 21H8a1.5 1.5 0 01-1.5-1.5v-15A1.5 1.5 0 018 3zM11 18h2',
  star: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z',
  leave: 'M13 5H6v14h7M10 12h10M16.5 8.5L20 12l-3.5 3.5',
  key: 'M8 11a4 4 0 100 8 4 4 0 000-8zM11 12.5L20 4M16.5 7l3 3',
  bell: 'M6 17V11a6 6 0 0112 0v6l1.5 2h-15zM10 21h4',
}
export const Icon = ({ name, size = 18 }) => (
  <svg
    aria-hidden="true"
    className="ic"
    fill="none"
    height={size}
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="1.7"
    viewBox="0 0 24 24"
    width={size}
  >
    <path d={PATHS[name]} />
  </svg>
)

export const Dot = ({ color }) => <i aria-hidden="true" className={`dot c-${color}`} />
