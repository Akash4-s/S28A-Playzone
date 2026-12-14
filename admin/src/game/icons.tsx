import type { ReactNode } from 'react';

export type IconName =
  | 'throttle' | 'brake' | 'rev' | 'neutral' | 'fwd' | 'doorClosed' | 'doorOpen' | 'horn' | 'light'
  | 'ebrake' | 'camera' | 'map' | 'volume' | 'mute' | 'pause' | 'play' | 'speed' | 'reset' | 'flag'
  | 'alert' | 'check' | 'info' | 'station' | 'signal' | 'rotate' | 'wiper' | 'cabLight'
  | 'close' | 'settings' | 'plus' | 'minus' | 'chevUp' | 'chevDown' | 'train' | 'clock' | 'eye' | 'eyeOff' | 'pin' | 'gamepad' | 'gauge';

const P: Record<IconName, ReactNode> = {
  throttle: (<><path d="M4 18a9 9 0 1 1 16 0" /><path d="M12 14l4-5" /><circle cx="12" cy="15" r="1.2" /></>),
  brake: (<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></>),
  rev: (<><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>),
  neutral: (<><circle cx="12" cy="12" r="7" /><path d="M9 12h6" /></>),
  fwd: (<><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>),
  doorClosed: (<><path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17" /><path d="M3 21h18" /><circle cx="15.5" cy="12.5" r="0.9" /></>),
  doorOpen: (<><path d="M3 21h18" /><path d="M6 21V4l9-1.5V19.5" /><path d="M15 6h3v15" /><circle cx="12" cy="12.5" r="0.9" /></>),
  horn: (<><path d="M3 10v4h4l6 5V5L7 10H3z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19.5 5.5a9 9 0 0 1 0 13" /></>),
  light: (<><path d="M9 18h6M10 22h4" /><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V18h6v-1.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z" /></>),
  ebrake: (<><path d="M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86z" /><path d="M12 7v6" /><path d="M12 16.5h.01" /></>),
  camera: (<><path d="M23 7l-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" /></>),
  map: (<><path d="M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4z" /><path d="M8 2v16M16 6v16" /></>),
  volume: (<><path d="M3 10v4h4l6 5V5L7 10H3z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" /></>),
  mute: (<><path d="M3 10v4h4l6 5V5L7 10H3z" /><path d="M17 9l5 6M22 9l-5 6" /></>),
  pause: (<><path d="M7 4h3v16H7zM14 4h3v16h-3z" /></>),
  play: (<><path d="M6 4l14 8-14 8V4z" /></>),
  speed: (<><path d="M13 19l9-7-9-7v14z" /><path d="M2 19l9-7-9-7v14z" /></>),
  reset: (<><path d="M3 4v6h6" /><path d="M3.5 15a9 9 0 1 0 2.1-9.4L3 10" /></>),
  flag: (<><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><path d="M4 22v-7" /></>),
  alert: (<><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4" /><path d="M12 17h.01" /></>),
  check: (<><circle cx="12" cy="12" r="10" /><path d="M8 12.5l3 3 5-6" /></>),
  info: (<><circle cx="12" cy="12" r="10" /><path d="M12 11v5" /><path d="M12 7.5h.01" /></>),
  station: (<><path d="M3 21h18" /><path d="M5 21V9l7-5 7 5v12" /><path d="M10 21v-6h4v6" /></>),
  signal: (<><rect x="8" y="2" width="8" height="14" rx="2" /><circle cx="12" cy="6" r="1.3" /><circle cx="12" cy="12" r="1.3" /><path d="M12 16v6" /></>),
  close: (<><path d="M6 6l12 12M18 6L6 18" /></>),
  settings: (<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  plus: (<><path d="M12 5v14M5 12h14" /></>),
  minus: (<><path d="M5 12h14" /></>),
  chevUp: (<><path d="M6 15l6-6 6 6" /></>),
  chevDown: (<><path d="M6 9l6 6 6-6" /></>),
  train: (<><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 11h14" /><circle cx="9" cy="14" r="0.9" /><circle cx="15" cy="14" r="0.9" /><path d="M8 21l2-4M16 21l-2-4" /></>),
  clock: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  eye: (<><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" /></>),
  eyeOff: (<><path d="M17.9 17.9A10.9 10.9 0 0 1 12 19C5 19 1 12 1 12a18 18 0 0 1 5.1-5.9M9.9 4.2A10.7 10.7 0 0 1 12 5c7 0 11 7 11 7a18 18 0 0 1-2.2 3.2" /><path d="M1 1l22 22" /></>),
  pin: (<><path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>),
  gamepad: (<><rect x="2" y="7" width="20" height="11" rx="5" /><path d="M7 10v5M4.5 12.5h5" /><circle cx="16" cy="11.5" r="0.9" /><circle cx="18.5" cy="14" r="0.9" /></>),
  gauge: (<><path d="M4 18a9 9 0 1 1 16 0" /><path d="M12 14l4-5" /></>),
  rotate: (<><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></>),
  wiper: (<><path d="M4 18a10 10 0 0 1 16 0" /><path d="M12 18l5-8" /><circle cx="12" cy="18" r="1.4" /></>),
  cabLight: (<><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>),
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {P[name]}
    </svg>
  );
}
