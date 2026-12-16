// A small set of line icons, drawn on a 24 x 24 grid with rounded ends so they sit comfortably beside the
// hand-drawn illustrations. They inherit the text colour. Decorative by default; pass `title` when an icon
// is the only thing that tells a person what a button does.

const PATHS = {
  heart: 'M12 20.3C5.6 15.5 3 12.2 3 8.9 3 6.3 5 4.5 7.3 4.5c1.9 0 3.5 1.1 4.7 3 1.2-1.9 2.8-3 4.7-3C19 4.5 21 6.3 21 8.9c0 3.3-2.6 6.6-9 11.4z',
  envelope: 'M4 5.5h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z M3.5 7l8.5 6.2L20.5 7',
  image: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M8.6 9.2a1.5 1.5 0 1 0 0 .01 M3.5 17.5l5.3-5 3.8 3.4 3-2.6 5 4.4',
  text: 'M5 6.5V5h14v1.5 M12 5v14 M9 19h6',
  shapes: 'M9.5 4.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M12 12h7.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H13a1 1 0 0 1-1-1z',
  brush: 'M4.5 19.5c2.6.4 4.4-.6 4.9-2.6.3-1.2-.4-2.1-1.4-2.1-1.7 0-2.1 1.6-2.4 3-.2.8-.7 1.3-1.1 1.7z M9 15l8.6-8.6a1.9 1.9 0 0 1 2.7 2.7L11.8 17.6',
  sparkle: 'M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5 9.3 11.7 4.5 10l4.8-1.7z M18 15l.8 2.2 2.2.8-2.2.8L18 21l-.8-2.2-2.2-.8 2.2-.8z',
  layers: 'M12 4l9 4.8-9 4.8-9-4.8z M3 12.2l9 4.8 9-4.8 M3 15.6l9 4.8 9-4.8',
  pages: 'M7 3.5h8l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z M15 3.5v4h4',
  undo: 'M9 14.5L4 9.5l5-5 M4 9.5h10.2a5.3 5.3 0 0 1 0 10.6H10',
  redo: 'M15 14.5l5-5-5-5 M20 9.5H9.8a5.3 5.3 0 0 0 0 10.6H14',
  trash: 'M4.5 7h15 M9.5 7V4.5h5V7 M6.5 7l.9 12.5h9.2L17.5 7 M10 10.8v5.4 M14 10.8v5.4',
  copy: 'M9 8h9.5a1.5 1.5 0 0 1 1.5 1.5V19a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 19V9.5A1.5 1.5 0 0 1 9 8z M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5V15a1.5 1.5 0 0 0 1.5 1.5H7.5',
  lock: 'M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z M8.5 11V8a3.5 3.5 0 0 1 7 0v3 M12 14.5v2.5',
  unlock: 'M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z M8.5 11V8a3.5 3.5 0 0 1 6.8-1.2 M12 14.5v2.5',
  eye: 'M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  'eye-off': 'M2.5 12S6 5.8 12 5.8c1.3 0 2.5.3 3.6.8 M21.5 12S18 18.2 12 18.2c-1.3 0-2.5-.3-3.6-.8 M9.9 9.9a3 3 0 0 0 4.2 4.2 M4 4l16 16',
  left: 'M14.5 5L7.5 12l7 7',
  right: 'M9.5 5l7 7-7 7',
  down: 'M5 9.5l7 7 7-7',
  up: 'M5 14.5l7-7 7 7',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12 M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7',
  search: 'M10.8 4.5a6.3 6.3 0 1 0 0 12.6 6.3 6.3 0 0 0 0-12.6z M15.5 15.5l4.5 4.5',
  share: 'M12 15.5V4 M8 8l4-4 4 4 M5 12.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5.5',
  download: 'M12 4v11 M7.5 11L12 15.5 16.5 11 M5 20h14',
  upload: 'M12 16V5 M8 9l4-4 4 4 M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4',
  link: 'M10.2 13.8a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1 M13.8 10.2a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1',
  qr: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2.5v2.5H14z M19 14h1v1 M14 19h1 M17.5 17.5H20V20h-2.5z',
  play: 'M8 4.8v14.4a.6.6 0 0 0 .9.5l11.4-7.2a.6.6 0 0 0 0-1L8.9 4.3a.6.6 0 0 0-.9.5z',
  pause: 'M8.5 5v14 M15.5 5v14',
  skip: 'M5 5.5v13l10-6.5z M18.5 5.5v13',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4.5 20c.8-4 4-6.2 7.5-6.2s6.7 2.2 7.5 6.2',
  bag: 'M5.5 8.5h13l-1 11.5h-11z M9 8.5V7a3 3 0 0 1 6 0v1.5',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  sliders: 'M4 7h8 M16 7h4 M14 5v4 M4 17h4 M12 17h8 M10 15v4',
  sprig: 'M12 21V8.5 M12 15c-3.5 0-5.5-2.2-5.5-5.5 3.5 0 5.5 2.2 5.5 5.5z M12 11.5c3.5 0 5.5-2.2 5.5-5.5-3.5 0-5.5 2.2-5.5 5.5z',
  front: 'M9 9h11v11H9z M5 15V5h10',
  back: 'M4 4h11v11H4z M9 20h11V9',
  'align-left': 'M4 6h16 M4 10.5h10 M4 15h16 M4 19.5h10',
  'align-center': 'M4 6h16 M7 10.5h10 M4 15h16 M7 19.5h10',
  'align-right': 'M4 6h16 M10 10.5h10 M4 15h16 M10 19.5h10',
  bold: 'M7 4.8h6a3.4 3.4 0 0 1 0 6.8H7z M7 11.6h7a3.7 3.7 0 0 1 0 7.4H7z',
  italic: 'M10 5h8 M6 19h8 M14.5 5l-5 14',
  rotate: 'M19.5 12a7.5 7.5 0 1 1-2.4-5.5 M19.5 4.5v4h-4',
  crop: 'M7 3v14h14 M3 7h14v14',
  flip: 'M12 3.5v17 M8.5 7L3.5 12l5 5z M15.5 7l5 5-5 5z',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M12 11v5 M12 8h.01',
  warning: 'M12 4l9 16H3z M12 10v4.5 M12 17.2h.01',
  calendar: 'M5.5 5h13a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5z M4 10h16 M8 3v4 M16 3v4',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M12 7.5V12l3 2',
  grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  film: 'M4.5 6.5h9a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 16V8a1.5 1.5 0 0 1 1.5-1.5z M15 10.5l6-3.5v10l-6-3.5',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M3.5 12h17 M12 3.5c3.2 3.2 3.2 13.8 0 17 M12 3.5c-3.2 3.2-3.2 13.8 0 17',
  star: 'M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7L12 17l-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  gift: 'M4.5 10h15v9.5h-15z M3.5 7h17v3h-17z M12 7v12.5 M12 7C9.5 7 8 5.8 8.6 4.6S11.8 4.2 12 7z M12 7c2.5 0 4-1.2 3.4-2.4S12.2 4.2 12 7z',
  refresh: 'M19.5 11a7.5 7.5 0 0 0-13.7-3.2 M5 4v4h4 M4.5 13a7.5 7.5 0 0 0 13.7 3.2 M19 20v-4h-4',
  logout: 'M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10 M15 8l4 4-4 4 M19 12H9.5',
  shield: 'M12 3.5l7 3v5c0 4.7-3 8-7 9.5-4-1.5-7-4.8-7-9.5v-5z M9 12l2.2 2.2L15.2 10',
  edit: 'M4.5 19.5l.9-3.9L16.8 4.2a2 2 0 0 1 2.8 2.8L8.2 18.4z M14.8 6.2l3 3',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  drag: 'M9 6h.01 M15 6h.01 M9 12h.01 M15 12h.01 M9 18h.01 M15 18h.01',
  move: 'M12 3.5v17 M3.5 12h17 M9 6.5l3-3 3 3 M9 17.5l3 3 3-3 M6.5 9l-3 3 3 3 M17.5 9l3 3-3 3',
  paper: 'M5 4.5h14v15H5z M8.5 9h7 M8.5 12.5h7 M8.5 16h4',
  camera: 'M4.5 7.5h3l1.5-2h6l1.5 2h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z M12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z',
  receipt: 'M6 3.5h12v17l-2.4-1.6-1.8 1.6-1.8-1.6-1.8 1.6-1.8-1.6L6 20.5z M9 8.5h6 M9 12h6',
  key: 'M8.5 14.5a4 4 0 1 1 3.2-6.4L20 8l-.5 4.5-2.5.2-.3 2.4-2.6.2-1.6 1.6a4 4 0 0 1-4-1.9z',
  'obj-left': 'M4.5 4v16 M8 7h11v4H8z M8 13h6v4H8z',
  'obj-center': 'M12 4v16 M6 7h12v4H6z M8.5 13h7v4h-7z',
  'obj-right': 'M19.5 4v16 M5 7h11v4H5z M10 13h6v4h-6z',
  'obj-top': 'M4 4.5h16 M7 8h4v11H7z M13 8h4v6h-4z',
  'obj-middle': 'M4 12h16 M7 5h4v14H7z M13 8h4v8h-4z',
  'obj-bottom': 'M4 19.5h16 M7 5h4v11H7z M13 10h4v6h-4z',
  keyboard: 'M3.5 7h17a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z M6.5 10h.01 M9.5 10h.01 M12.5 10h.01 M15.5 10h.01 M18 10h.01 M7 14h10',
  fit: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
  timeline: 'M4 6h9 M4 12h14 M4 18h6 M15 4v4 M20 10v4 M12 16v4',
  stop: 'M7 7h10v10H7z',
  drop: 'M12 3.8c3.4 4 5.5 6.9 5.5 9.6a5.5 5.5 0 0 1-11 0c0-2.7 2.1-5.6 5.5-9.6z',
  music: 'M9 18V6l11-2v12 M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z M20 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  mute: 'M11 5L6 9H3v6h3l5 4V5z M16 9l5 6 M21 9l-5 6',
  message: 'M4.5 6.5h15a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H9l-4.5 3v-3a1.5 1.5 0 0 1 0-3V8a1.5 1.5 0 0 1 1.5-1.5z',
} as const;

export type IconName = keyof typeof PATHS;

export interface IconProps {
  name: IconName;
  size?: number;
  /** read out by screen readers; leave out when the icon sits beside a text label */
  title?: string;
  className?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 20, title, className, strokeWidth = 1.6 }: IconProps) {
  const d = PATHS[name];
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : 'true'}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      <path d={d} />
    </svg>
  );
}

/** The LOVELIT mark: an envelope sealed with a heart. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect x="3" y="7" width="26" height="19" rx="3" fill="#F4DCE3" stroke="#8B4F63" strokeWidth="1.7" />
      <path d="M3.8 9L16 18.2 28.2 9" fill="none" stroke="#8B4F63" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 24.2c-4.2-2.9-5.9-4.7-5.9-6.6 0-1.3 1-2.2 2.2-2.2.8 0 1.4.4 1.7 1.1.3-.7.9-1.1 1.7-1.1 1.2 0 2.2.9 2.2 2.2 0 1.9-1.7 3.7-5.9 6.6z" fill="#C98799" stroke="#8B4F63" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  );
}
