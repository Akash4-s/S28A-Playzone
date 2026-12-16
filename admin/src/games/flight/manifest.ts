import type { GameDef } from '../../shared/gameDef';

/** Flight Simulator — an INDEPENDENT app (games/flight-simulator). The platform only keeps this launch link. */
export const flightManifest: GameDef = {
  id: 'flight',
  name: 'Flight Simulator',
  tagline: 'Take to the skies',
  short: 'Explore the skies with realism',
  about: 'Choose a verified Indian airport, pick an aircraft (Cessna 172, ATR 72, Boeing 737-800 or Airbus A320neo), plan your flight, take off, cruise and land. Earn XP, unlock aircraft and complete Indian missions — your progress is saved to your S28A PlayZone account.',
  description: 'Fly from take-off to touchdown across India! Real Indian airports, four different aircraft and career missions.',
  status: 'AVAILABLE', route: '/flight', externalUrl: (import.meta.env.VITE_FLIGHT_URL as string | undefined) || 'http://localhost:5190/', art: 'image', cover: '/images/games/flight.jpg', credit: 'Photo: Glenn Beltz · CC BY 4.0 · Wikimedia Commons', accent: '#38bdf8',
  features: [{ icon: 'gauge', label: 'Flight Instruments' }, { icon: 'map', label: '26 Indian Airports' }, { icon: 'award', label: 'Career Missions' }],
};
