import type { ReactNode } from 'react';

export type IconName =
  | 'throttle' | 'brake' | 'rev' | 'neutral' | 'fwd' | 'doorClosed' | 'doorOpen' | 'doors' | 'horn' | 'light'
  | 'ebrake' | 'camera' | 'map' | 'volume' | 'mute' | 'pause' | 'play' | 'speed' | 'reset' | 'flag'
  | 'alert' | 'check' | 'info' | 'station' | 'signal' | 'rotate' | 'wiper' | 'cabLight'
  | 'close' | 'settings' | 'plus' | 'minus' | 'chevUp' | 'chevDown' | 'chevDblLeft' | 'chevDblRight' | 'chevronRight'
  | 'train' | 'clock' | 'eye' | 'eyeOff' | 'pin' | 'gamepad' | 'gauge' | 'users'
  | 'power' | 'swap' | 'search' | 'sun' | 'cloudRain'
  | 'star' | 'crown' | 'gift' | 'award' | 'lock' | 'user'
  | 'move' | 'zoomIn' | 'zoomOut' | 'compass' | 'maximize' | 'minimize' | 'route';

const P: Record<IconName, ReactNode> = {
  throttle: (<><path d="M9 19v-7" /><rect x="6" y="5" width="12" height="5" rx="2" /><path d="M5 19h8" /></>),
  brake: (<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="2.8" /><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" /></>),
  rev: (<><path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" /></>),
  neutral: (<><circle cx="12" cy="12" r="7.5" /><path d="M9 12h6" /></>),
  fwd: (<><path d="M6 17l5-5-5-5M13 17l5-5-5-5" /></>),
  doorClosed: (<><rect x="5" y="4" width="14" height="16" rx="1.5" /><path d="M12 4v16M9.5 12h.5M14 12h.5" /></>),
  doorOpen: (<><path d="M4 4h4v16H4zM16 4h4v16h-4z" /><path d="M8 12h8" /><path d="M10 10l-2 2 2 2M14 10l2 2-2 2" /></>),
  doors: (<><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M12 4v16M9 11.5v1M15 11.5v1" /></>),
  horn: (<><path d="M4 10v4h3.5l5.5 4.5v-13L7.5 10H4z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19.2 6a8.5 8.5 0 0 1 0 12" /></>),
  light: (<><path d="M9 7v10a5 5 0 0 1 0-10z" /><path d="M13 8h6M13 12h7M13 16h6" /></>),
  ebrake: (<><path d="M7.86 2.5h8.28L21.5 7.86v8.28L16.14 21.5H7.86L2.5 16.14V7.86z" /><path d="M12 7.5v5.5" /><circle cx="12" cy="16.2" r="0.6" fill="currentColor" /></>),
  camera: (<><path d="M22 8l-6 4 6 4V8z" /><rect x="2" y="6" width="14" height="12" rx="2" /></>),
  map: (<><path d="M2 6l6-3 8 3 6-3v15l-6 3-8-3-6 3V6z" /><path d="M8 3v15M16 6v15" /></>),
  volume: (<><path d="M4 10v4h4l5 4V6L8 10H4z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" /></>),
  mute: (<><path d="M4 10v4h4l5 4V6L8 10H4z" /><path d="M17 9l5 6M22 9l-5 6" /></>),
  pause: (<><path d="M7 5h3v14H7zM14 5h3v14h-3z" /></>),
  play: (<><path d="M6 4l13 8-13 8V4z" /></>),
  speed: (<><path d="M13 18l8-6-8-6v12zM3 18l8-6-8-6v12z" /></>),
  reset: (<><path d="M3 4v6h6" /><path d="M3.5 15a9 9 0 1 0 2.1-9.4L3 10" /></>),
  flag: (<><path d="M5 15s1-1 3.5-1 4.5 2 7 2 3.5-1 3.5-1V4s-1 1-3.5 1-4.5-2-7-2S5 4 5 4z" /><path d="M5 21v-6" /></>),
  alert: (<><path d="M10.3 4.2L2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4" /><circle cx="12" cy="16.8" r="0.6" fill="currentColor" /></>),
  check: (<><circle cx="12" cy="12" r="9.5" /><path d="M8.5 12.5l2.5 2.5 4.8-5.5" /></>),
  info: (<><circle cx="12" cy="12" r="9.5" /><path d="M12 11v5" /><circle cx="12" cy="7.8" r="0.6" fill="currentColor" /></>),
  station: (<><path d="M3 20h18M5 20V9l7-4.5L19 9v11" /><path d="M10 20v-5h4v5" /></>),
  signal: (<><rect x="8.5" y="2.5" width="7" height="14" rx="2.5" /><circle cx="12" cy="6.5" r="1.2" /><circle cx="12" cy="12.5" r="1.2" /><path d="M12 16.5v5" /></>),
  close: (<><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></>),
  settings: (<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  plus: (<><path d="M12 5.5v13M5.5 12h13" /></>),
  minus: (<><path d="M5.5 12h13" /></>),
  chevUp: (<><path d="M6.5 14.5l5.5-5.5 5.5 5.5" /></>),
  chevDown: (<><path d="M6.5 9.5l5.5 5.5 5.5-5.5" /></>),
  chevDblLeft: (<><path d="M11 17l-5-5 5-5M17.5 17l-5-5 5-5" /></>),
  chevDblRight: (<><path d="M6.5 17l5-5-5-5M13 17l5-5-5-5" /></>),
  chevronRight: (<><path d="M9.5 6.5l5.5 5.5-5.5 5.5" /></>),
  power: (<><path d="M12 3v8" /><path d="M18.36 6.64a9 9 0 1 1-12.73 0" /></>),
  swap: (<><path d="M7 7h12l-3.5-3.5M17 17H5l3.5 3.5" /></>),
  search: (<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>),
  sun: (<><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" /></>),
  cloudRain: (<><path d="M6.5 15.5h10.2a3.8 3.8 0 0 0 .5-7.6A5.2 5.2 0 0 0 7 6.8a4 4 0 0 0-.5 8.7z" /><path d="M9 18.5l-1 2.5M13 18.5l-1 2.5M17 18.5l-1 2.5" /></>),
  train: (<><rect x="5" y="3.5" width="14" height="13.5" rx="3" /><path d="M5 11h14" /><circle cx="9" cy="14" r="0.8" fill="currentColor" /><circle cx="15" cy="14" r="0.8" fill="currentColor" /><path d="M8 20.5l2-3.5M16 20.5l-2-3.5" /></>),
  clock: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 1.8" /></>),
  eye: (<><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="2.8" /></>),
  eyeOff: (<><path d="M17.9 17.9A10.9 10.9 0 0 1 12 18.5C5.8 18.5 2 12 2 12a17 17 0 0 1 4.8-5.4M9.9 5.7A10.7 10.7 0 0 1 12 5.5c6.2 0 10 6.5 10 6.5a17 17 0 0 1-2.2 3.1" /><path d="M3 3l18 18" /></>),
  pin: (<><path d="M12 20.5s6.5-5.8 6.5-11a6.5 6.5 0 0 0-13 0c0 5.2 6.5 11 6.5 11z" /><circle cx="12" cy="9.5" r="2.3" /></>),
  gamepad: (<><rect x="2.5" y="7" width="19" height="10.5" rx="5" /><path d="M7.5 10.2v4.4M5.3 12.4h4.4" /><circle cx="15.8" cy="11.3" r="0.8" fill="currentColor" /><circle cx="18" cy="13.5" r="0.8" fill="currentColor" /></>),
  gauge: (<><path d="M4.5 17.5a8.5 8.5 0 1 1 15 0" /><path d="M12 13.5l3.5-4.5" /></>),
  users: (<><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="16.8" cy="9.5" r="2.3" /><path d="M16.5 14a4.3 4.3 0 0 1 4 4.5" /></>),
  rotate: (<><path d="M20.5 12a8.5 8.5 0 1 1-2.8-6.3" /><path d="M20.5 3.5v5.5h-5.5" /></>),
  wiper: (<><path d="M4 18a10 10 0 0 1 16 0" /><path d="M12 18l5-8" /><circle cx="12" cy="18" r="1.2" /></>),
  cabLight: (<><circle cx="12" cy="12" r="3.8" /><path d="M12 2.5v2.8M12 18.7v2.8M2.5 12h2.8M18.7 12h2.8M5.3 5.3l2 2M16.7 16.7l2 2M5.3 18.7l2-2M16.7 7.3l2-2" /></>),
  star: (<><polygon points="12 2.5 14.9 8.4 21.4 9.3 16.7 13.9 17.8 20.4 12 17.3 6.2 20.4 7.3 13.9 2.6 9.3 9.1 8.4 12 2.5" /></>),
  crown: (<><path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4z" /><path d="M4 20.5h16" /></>),
  gift: (<><rect x="3.5" y="9" width="17" height="4" rx="1" /><rect x="5" y="13" width="14" height="8" rx="1" /><path d="M12 9v12M12 9c-1.5-2.5-4.5-2.8-4.5-1s2.5 1 4.5 1c2 0 4.5.8 4.5-1S13.5 6.5 12 9z" /></>),
  award: (<><circle cx="12" cy="8.5" r="5.5" /><path d="M8.5 13.5L7 21.5l5-2.5 5 2.5-1.5-8" /></>),
  lock: (<><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>),
  user: (<><circle cx="12" cy="8" r="4" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></>),
  move: (<><path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" /></>),
  zoomIn: (<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2M11 8v6M8 11h6" /></>),
  zoomOut: (<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2M8 11h6" /></>),
  compass: (<><circle cx="12" cy="12" r="9" /><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" /></>),
  maximize: (<><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" /></>),
  minimize: (<><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" /></>),
  route: (<><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H13a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3" /></>),
};

export function IndianRailwayCrest({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="18.5" fill="#b91c1c" stroke="#fde047" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="14.5" fill="none" stroke="rgba(254,240,138,0.55)" strokeWidth="1" strokeDasharray="2.5 2.5" />
      <rect x="13" y="10" width="14" height="16" rx="3" fill="#f8fafc" />
      <rect x="13" y="18.5" width="14" height="3.2" fill="#dc2626" />
      <rect x="14.8" y="12.2" width="4.4" height="4.2" rx="0.8" fill="#1e293b" />
      <rect x="20.8" y="12.2" width="4.4" height="4.2" rx="0.8" fill="#1e293b" />
      <circle cx="20" cy="17.2" r="1.3" fill="#facc15" />
      <path d="M12 28.5h16M14.5 31.5h11" stroke="#fde047" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {P[name]}
    </svg>
  );
}
