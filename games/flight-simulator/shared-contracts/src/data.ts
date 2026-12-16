import type { AircraftSpec, Airline, FlightMission, WeatherPreset, WeatherId, Airport, Runway } from './types';

/**
 * AIRCRAFT — first release: A320neo, 737-800, ATR 72-600, Cessna 172.
 * Figures are APPROXIMATE public manufacturer values rounded for gameplay; flight-model parameters (twr, lOverD, vR) are
 * GAME-SIMULATION values, not certified performance data. Add aircraft by appending to this list.
 */
export const AIRCRAFT: AircraftSpec[] = [
  { id: 'C172', manufacturer: 'Cessna', model: '172 Skyhawk', category: 'Training', kind: 'piston', mtowKg: 1111, mlwKg: 1111, cruiseKts: 122, maxKts: 163, ceilingFt: 14000, rangeKm: 1185, fuelKg: 150, burnKgPerHr: 32,
    pax: 3, cargoKg: 120, engines: 1, engineType: 'Piston', vRkt: 55, takeoffRunM: 290, landingRunM: 410, lOverD: 9, twr: 0.30, wingspanM: 11, lengthM: 8.3, difficulty: 'Easy', unlockLevel: 1, playable: true },
  { id: 'ATR72', manufacturer: 'ATR', model: '72-600', category: 'Regional', kind: 'turboprop', mtowKg: 23000, mlwKg: 22350, cruiseKts: 275, maxKts: 300, ceilingFt: 25000, rangeKm: 1528, fuelKg: 5000, burnKgPerHr: 650,
    pax: 70, cargoKg: 1800, engines: 2, engineType: 'Turboprop', vRkt: 105, takeoffRunM: 1330, landingRunM: 915, lOverD: 14, twr: 0.34, wingspanM: 27.05, lengthM: 27.17, difficulty: 'Medium', unlockLevel: 2, playable: true },
  { id: 'B738', manufacturer: 'Boeing', model: '737-800', category: 'Passenger', kind: 'jet', mtowKg: 79016, mlwKg: 66360, cruiseKts: 453, maxKts: 490, ceilingFt: 41000, rangeKm: 5436, fuelKg: 20800, burnKgPerHr: 2500,
    pax: 189, cargoKg: 4500, engines: 2, engineType: 'Turbofan', vRkt: 145, takeoffRunM: 2100, landingRunM: 1400, lOverD: 17, twr: 0.31, wingspanM: 35.8, lengthM: 39.5, difficulty: 'Medium', unlockLevel: 3, playable: true },
  { id: 'A20N', manufacturer: 'Airbus', model: 'A320neo', category: 'Passenger', kind: 'jet', mtowKg: 79000, mlwKg: 67400, cruiseKts: 450, maxKts: 470, ceilingFt: 39800, rangeKm: 6300, fuelKg: 18700, burnKgPerHr: 2300,
    pax: 180, cargoKg: 4000, engines: 2, engineType: 'Turbofan (LEAP-1A / PW1100G)', vRkt: 140, takeoffRunM: 2000, landingRunM: 1500, lOverD: 17.5, twr: 0.32, wingspanM: 35.8, lengthM: 37.6, difficulty: 'Medium', unlockLevel: 3, playable: true },
];
export const getAircraft = (id: string) => AIRCRAFT.find((a) => a.id === id) ?? AIRCRAFT[0];

/** Names/codes are factual; liveries are ORIGINAL colour schemes (not official branding or logos). */
export const AIRLINES: Airline[] = [
  { id: 'IGO', name: 'IndiGo', iata: '6E', icao: 'IGO', fleet: ['A20N', 'ATR72'], flightNo: (n) => `6E-${n}`, colors: ['#1d3a8a', '#ffffff', '#38bdf8'], note: 'Original livery inspired by modern Indian aviation design' },
  { id: 'AIC', name: 'Air India', iata: 'AI', icao: 'AIC', fleet: ['A20N', 'B738'], flightNo: (n) => `AI-${n}`, colors: ['#e2e8f0', '#b91c1c', '#7f1d1d'], note: 'Original livery inspired by modern Indian aviation design' },
  { id: 'AKJ', name: 'Akasa Air', iata: 'QP', icao: 'AKJ', fleet: ['B738'], flightNo: (n) => `QP-${n}`, colors: ['#f97316', '#ffffff', '#7c2d12'], note: 'Original livery inspired by modern Indian aviation design' },
  { id: 'LLR', name: 'Alliance Air', iata: '9I', icao: 'LLR', fleet: ['ATR72'], flightNo: (n) => `9I-${n}`, colors: ['#0f766e', '#ffffff', '#f59e0b'], note: 'Original livery inspired by modern Indian aviation design' },
  { id: 'PZA', name: 'PlayZone Air (fictional)', iata: 'PZ', icao: 'PZA', fleet: ['C172', 'ATR72', 'B738', 'A20N'], flightNo: (n) => `PZ-${n}`, colors: ['#1677ff', '#ffb800', '#050b1d'], note: 'Fictional airline' },
];

/** Simulated weather only — never live weather. */
export const WEATHER: WeatherPreset[] = [
  { id: 'CLEAR', label: 'Clear (simulated)', visibilityKm: 30, windKts: 6, windFromDeg: 'RUNWAY', gustKts: 0, turbulence: 0.05, cloud: 0.1, rain: 0, sky: '#7cc3ff' },
  { id: 'CLOUDY', label: 'Cloudy (simulated)', visibilityKm: 15, windKts: 10, windFromDeg: 'RUNWAY', gustKts: 4, turbulence: 0.15, cloud: 0.7, rain: 0, sky: '#9fb4c8' },
  { id: 'RAIN', label: 'Monsoon rain (simulated)', visibilityKm: 6, windKts: 14, windFromDeg: 'RUNWAY', gustKts: 8, turbulence: 0.3, cloud: 0.9, rain: 0.8, sky: '#7d8b99' },
  { id: 'STORM', label: 'Thunderstorm (simulated)', visibilityKm: 4, windKts: 20, windFromDeg: 'RUNWAY', gustKts: 14, turbulence: 0.6, cloud: 1, rain: 1, sky: '#4b5563' },
  { id: 'FOG', label: 'Northern-India fog (simulated)', visibilityKm: 1.2, windKts: 3, windFromDeg: 'RUNWAY', gustKts: 0, turbulence: 0.02, cloud: 0.5, rain: 0, sky: '#b6bcc4' },
  { id: 'CROSSWIND', label: 'Strong crosswind (simulated)', visibilityKm: 20, windKts: 16, windFromDeg: 90, gustKts: 8, turbulence: 0.25, cloud: 0.3, rain: 0, sky: '#8fc8ff' },
];
export const getWeather = (id: WeatherId) => WEATHER.find((w) => w.id === id) ?? WEATHER[0];

export const LEVELS = [
  { level: 1, title: 'Flight Trainee', xp: 0 }, { level: 2, title: 'Private Pilot', xp: 300 }, { level: 3, title: 'Regional Pilot', xp: 800 },
  { level: 4, title: 'Commercial Pilot', xp: 1600 }, { level: 5, title: 'Senior Captain', xp: 2800 }, { level: 6, title: 'International Captain', xp: 4500 },
];
export const levelForXp = (xp: number) => [...LEVELS].reverse().find((l) => xp >= l.xp) ?? LEVELS[0];

/** Missions use only airports present in airports.json (verified OurAirports data). */
export const MISSIONS: FlightMission[] = [
  { id: 'TR_01', order: 1, type: 'TRAINING', title: 'First Takeoff', description: 'Take off from Jaipur and climb safely, then land back to complete your first circuit.', from: 'JAI', to: 'JAI', aircraftIds: ['C172'], weather: 'CLEAR', time: 'DAY', objectives: ['Rotate at the right speed', 'Climb to 1,500 ft', 'Land on the runway'], minScore: 50, rewardXp: 120, rewardPoints: 60, difficulty: 'Easy', unlockLevel: 1 },
  { id: 'TR_02', order: 2, type: 'TRAINING', title: 'Landing Practice', description: 'A short hop with a stable approach. Touch down gently inside the touchdown zone.', from: 'IXC', to: 'IXC', aircraftIds: ['C172'], weather: 'CLOUDY', time: 'DAY', objectives: ['Stable approach', 'Sink rate under 300 ft/min', 'Stop on the runway'], minScore: 55, rewardXp: 140, rewardPoints: 70, difficulty: 'Easy', unlockLevel: 1 },
  { id: 'FM_01', order: 3, type: 'MISSION', title: 'First Flight — Delhi to Jaipur', description: 'Your first passenger hop across Rajasthan’s edge.', from: 'DEL', to: 'JAI', aircraftIds: ['C172', 'ATR72'], weather: 'CLEAR', time: 'DAY', objectives: ['Take off from Delhi', 'Cruise toward Jaipur', 'Land at Jaipur'], minScore: 55, rewardXp: 180, rewardPoints: 100, difficulty: 'Easy', unlockLevel: 1 },
  { id: 'FM_02', order: 4, type: 'MISSION', title: 'Punjab Connection — Delhi to Amritsar', description: 'Fly north to the Golden City.', from: 'DEL', to: 'ATQ', aircraftIds: ['ATR72', 'A20N', 'B738'], weather: 'CLOUDY', time: 'DAY', objectives: ['Clean takeoff', 'Hold a stable cruise', 'Land at Amritsar'], minScore: 60, rewardXp: 220, rewardPoints: 120, difficulty: 'Easy', unlockLevel: 2 },
  { id: 'FM_03', order: 5, type: 'MISSION', title: 'Western India Express — Mumbai to Ahmedabad', description: 'A busy western corridor.', from: 'BOM', to: 'AMD', aircraftIds: ['ATR72', 'A20N', 'B738'], weather: 'CLEAR', time: 'DAWN', objectives: ['Dawn departure', 'Efficient fuel use', 'Land at Ahmedabad'], minScore: 60, rewardXp: 240, rewardPoints: 130, difficulty: 'Medium', unlockLevel: 2 },
  { id: 'FM_04', order: 6, type: 'MISSION', title: 'Coastal Journey — Mumbai to Goa', description: 'Follow the Konkan coast to Goa’s Manohar International.', from: 'BOM', to: 'GOX', aircraftIds: ['ATR72', 'A20N', 'B738'], weather: 'CROSSWIND', time: 'DAY', objectives: ['Handle the crosswind', 'Stable approach', 'Land at Goa'], minScore: 62, rewardXp: 260, rewardPoints: 140, difficulty: 'Medium', unlockLevel: 3 },
  { id: 'FM_05', order: 7, type: 'MISSION', title: 'Southern Connection — Bengaluru to Chennai', description: 'A short high-traffic sector.', from: 'BLR', to: 'MAA', aircraftIds: ['A20N', 'B738'], weather: 'CLOUDY', time: 'DAY', objectives: ['Speed discipline', 'Stable approach', 'Land at Chennai'], minScore: 62, rewardXp: 280, rewardPoints: 150, difficulty: 'Medium', unlockLevel: 3 },
  { id: 'FM_06', order: 8, type: 'MISSION', title: 'Eastern India Route — Kolkata to Guwahati', description: 'Cross the Siliguri corridor to the Northeast.', from: 'CCU', to: 'GAU', aircraftIds: ['A20N', 'B738'], weather: 'RAIN', time: 'DAY', objectives: ['Fly in rain', 'Manage visibility', 'Land at Guwahati'], minScore: 64, rewardXp: 320, rewardPoints: 170, difficulty: 'Hard', unlockLevel: 3 },
  { id: 'FM_07', order: 9, type: 'MISSION', title: 'Himalayan Challenge — Delhi to Leh', description: 'High-altitude airport, short runway margins.', from: 'DEL', to: 'IXL', aircraftIds: ['A20N', 'B738'], weather: 'CLEAR', time: 'DAY', objectives: ['Mind the 3,256 m elevation', 'Land precisely', 'Stop within the runway'], minScore: 66, rewardXp: 400, rewardPoints: 220, difficulty: 'Hard', unlockLevel: 3 },
  { id: 'FM_08', order: 10, type: 'MISSION', title: 'Night Flight — Hyderabad to Bengaluru', description: 'Fly after dark with runway lights.', from: 'HYD', to: 'BLR', aircraftIds: ['A20N', 'B738'], weather: 'CLEAR', time: 'NIGHT', objectives: ['Night takeoff', 'Night approach', 'Land at Bengaluru'], minScore: 64, rewardXp: 340, rewardPoints: 180, difficulty: 'Hard', unlockLevel: 3 },
  { id: 'FM_09', order: 11, type: 'MISSION', title: 'Monsoon Challenge — Mumbai to Kochi', description: 'Low visibility and heavy rain down the west coast.', from: 'BOM', to: 'COK', aircraftIds: ['A20N', 'B738'], weather: 'STORM', time: 'DAY', objectives: ['Handle gusts', 'Stay stable', 'Land at Kochi'], minScore: 66, rewardXp: 420, rewardPoints: 230, difficulty: 'Hard', unlockLevel: 4 },
  { id: 'FM_10', order: 12, type: 'MISSION', title: 'Long Distance — Delhi to Bengaluru', description: 'A long domestic sector with fuel planning.', from: 'DEL', to: 'BLR', aircraftIds: ['A20N', 'B738'], weather: 'CLOUDY', time: 'DAY', objectives: ['Plan fuel', 'Efficient cruise', 'Land at Bengaluru'], minScore: 66, rewardXp: 450, rewardPoints: 260, difficulty: 'Hard', unlockLevel: 4 },
];

export function maxRunwayM(a: Airport): number { return a.runways.reduce((m, r) => Math.max(m, r.lengthM), 0); }
/** Longest runway must cover the aircraft's takeoff/landing requirement with a safety margin. */
export function requiredRunwayM(ac: AircraftSpec): number { return Math.round(Math.max(ac.takeoffRunM, ac.landingRunM) * 1.25); }
export function airportSuits(a: Airport, ac: AircraftSpec): { ok: boolean; reason: string } {
  const need = requiredRunwayM(ac); const have = maxRunwayM(a);
  return have >= need ? { ok: true, reason: `Runway ${have} m ≥ ${need} m needed` } : { ok: false, reason: `Longest runway ${have} m < ${need} m needed for ${ac.model}` };
}
export function runwayHeading(r: Runway, end: 'le' | 'he'): number { return (end === 'le' ? r.leHeading : r.heHeading) ?? ((parseInt((end === 'le' ? r.le : r.he), 10) || 0) * 10) % 360; }
