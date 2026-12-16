import type { GameDef } from '../../shared/gameDef';

/** Train Simulator — the hub reads this; the game owns its route (/train, /game/*) and config. */
export const trainManifest: GameDef = {
  id: 'train',
  name: 'Train Simulator',
  tagline: 'Indian Railways',
  short: 'Drive through stunning Indian rail routes',
  about: 'Become a train driver and explore the vast Indian railway network. Follow signals, manage speed, stop at the right platform and deliver passengers safely across beautiful landscapes — from short hops to long express runs.',
  description: 'Experience the thrill of driving a train! Navigate through real Indian rail corridors, follow signals and reach your destination on time.',
  status: 'AVAILABLE',
  route: '/train',
  // Train Simulator is deployed as its own app; the hub launches the live Vercel URL and falls back to Netlify if it is unreachable.
  externalUrl: (import.meta.env.VITE_TRAIN_URL as string | undefined) || 'https://indian-train-simulator.vercel.app',
  fallbackUrl: (import.meta.env.VITE_TRAIN_FALLBACK_URL as string | undefined) || 'https://indian-train-simulator-kps1.netlify.app/',
  art: 'image',
  cover: '/images/career-wap7.jpg',
  accent: '#2d8cff',
  features: [
    { icon: 'gamepad', label: 'Realistic Controls' },
    { icon: 'map', label: 'Real Indian Routes' },
    { icon: 'award', label: '50 Career Missions' },
  ],
};
