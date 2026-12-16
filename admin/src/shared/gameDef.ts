/** Shared shape of a game entry. Every game folder exports a `manifest.ts` with one GameDef. */
export type GameStatus = 'AVAILABLE' | 'COMING_SOON';
export type GameArt = 'image' | 'car' | 'bus' | 'truck' | 'plane';

export interface GameDef {
  id: string;
  name: string;
  tagline: string;
  /** One-line blurb for the list card. */
  short: string;
  description: string;
  /** Longer "About this game" text. */
  about: string;
  status: GameStatus;
  /** Existing route that launches the game (only for AVAILABLE games). */
  route: string;
  /** Independent game deployed as its own app: the hub launches this URL instead of an in-app route. */
  externalUrl?: string;
  /** Used instead of `externalUrl` when the primary URL is unreachable. */
  fallbackUrl?: string;
  art: GameArt;
  cover?: string; // image path for `art: 'image'`
  /** Photo credit shown under the preview (required by CC BY licences). */
  credit?: string;
  accent: string; // css colour
  features: Array<{ icon: 'gamepad' | 'map' | 'award' | 'signal' | 'gauge' | 'train'; label: string }>;
}
