/**
 * Game registry — composes each game's own manifest (games/<id>/manifest.ts). To add a game: create its folder + manifest and
 * list it here (later: load the rest from the DB). The hub never imports game internals.
 */
import type { GameDef } from '../shared/gameDef';
export type { GameArt, GameDef, GameStatus } from '../shared/gameDef';
import { flightManifest } from '../games/flight/manifest';
import { trainManifest } from '../games/train/manifest';

export const GAMES: GameDef[] = [
  trainManifest,
  flightManifest,


  {
    id: 'racing',
    name: 'Racing Simulator',
    tagline: 'Speed & precision',
    short: 'Feel the speed & beat your opponents',
    about: 'Tear through iconic circuits with tuned supercars, realistic handling and head-to-head championships. Master the racing line, manage tyres and fight for the podium.',
    description: 'Tear through iconic circuits with tuned supercars, realistic handling and head-to-head championships.',
    status: 'COMING_SOON', route: '/racing', art: 'image', cover: '/images/games/racing.jpg', credit: 'Photo: 35mmMan · CC BY 2.0 · Wikimedia Commons', accent: '#ef4444',
    features: [{ icon: 'gauge', label: 'Real Physics' }, { icon: 'map', label: 'Iconic Circuits' }, { icon: 'award', label: 'Championships' }],
  },
  {
    id: 'bus',
    name: 'Bus Simulator',
    tagline: 'City & highway routes',
    short: 'Drive public transport across cities',
    about: 'Drive city and intercity buses on busy routes, pick up passengers at every stop and keep to the timetable through traffic and weather.',
    description: 'Drive city and intercity buses on busy routes, pick up passengers and keep to the timetable.',
    status: 'COMING_SOON', route: '/bus', art: 'image', cover: '/images/games/bus.jpg', credit: 'Photo: Akashpbrahmavar · CC BY 4.0 · Wikimedia Commons', accent: '#f59e0b',
    features: [{ icon: 'map', label: 'City Routes' }, { icon: 'gamepad', label: 'Passenger Service' }, { icon: 'award', label: 'Timetable Missions' }],
  },
  {
    id: 'truck',
    name: 'Truck Simulator',
    tagline: 'Long-haul freight',
    short: 'Take on long haul challenges',
    about: 'Haul cargo across the country, manage fuel and rest, and deliver on time through every kind of weather on long highways.',
    description: 'Haul cargo across the country, manage fuel and rest, and deliver on time through every kind of weather.',
    status: 'COMING_SOON', route: '/truck', art: 'image', cover: '/images/games/truck.jpg', credit: 'Photo: Trucksindiawiki · CC0 · Wikimedia Commons', accent: '#22c55e',
    features: [{ icon: 'map', label: 'Cross-country' }, { icon: 'gauge', label: 'Heavy Handling' }, { icon: 'award', label: 'Delivery Contracts' }],
  },
  // TODO: move this list to the DB later; the hub only needs the same GameDef shape.
];

/** Coming Soon games are only playable (as a dev preview) when the app runs on the localhost domain. */
export const isLocalhost = (): boolean =>
  typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(window.location.hostname);

export const canPlay = (g: GameDef): boolean => g.status === 'AVAILABLE' || isLocalhost();

export const getGame = (id: string): GameDef => GAMES.find((g) => g.id === id) ?? GAMES[0];
