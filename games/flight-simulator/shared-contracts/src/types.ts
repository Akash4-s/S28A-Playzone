export interface Runway { le: string; he: string; lengthM: number; widthM: number | null; surface: string | null; lighted: boolean; leHeading: number | null; heHeading: number | null; headingSource: string }
export type AirportCategory = 'INTERNATIONAL' | 'DOMESTIC' | 'REGIONAL';
export type AirportEnv = 'STANDARD' | 'MOUNTAIN' | 'COASTAL' | 'ISLAND' | 'DESERT' | 'METRO' | 'NORTHEAST';
export interface Airport {
  iata: string; icao: string; name: string; city: string; state: string; country: string; lat: number; lon: number; elevationM: number | null;
  category: AirportCategory; environment: AirportEnv; environmentTags: string[]; scheduledService: boolean; operationalStatus: string;
  terminals: null; facilities: null; runways: Runway[];
}
export type AircraftCategory = 'Passenger' | 'Regional' | 'Private' | 'Training' | 'Cargo' | 'Helicopter';
export interface AircraftSpec {
  id: string; manufacturer: string; model: string; category: AircraftCategory; kind: 'jet' | 'turboprop' | 'piston';
  mtowKg: number; mlwKg: number; cruiseKts: number; maxKts: number; ceilingFt: number; rangeKm: number; fuelKg: number; burnKgPerHr: number;
  pax: number; cargoKg: number; engines: number; engineType: string; vRkt: number; takeoffRunM: number; landingRunM: number; lOverD: number; twr: number;
  wingspanM: number; lengthM: number; difficulty: 'Easy' | 'Medium' | 'Hard'; unlockLevel: number; playable: boolean; note?: string;
}
export interface Airline { id: string; name: string; iata: string; icao: string; fleet: string[]; flightNo: (n: number) => string; colors: [string, string, string]; note: string }
export type WeatherId = 'CLEAR' | 'CLOUDY' | 'RAIN' | 'STORM' | 'FOG' | 'CROSSWIND';
export interface WeatherPreset { id: WeatherId; label: string; visibilityKm: number; windKts: number; windFromDeg: 'RUNWAY' | number; gustKts: number; turbulence: number; cloud: number; rain: number; sky: string }
export type TimeOfDay = 'DAWN' | 'DAY' | 'DUSK' | 'NIGHT';
export interface FlightMission {
  id: string; order: number; type: 'TRAINING' | 'MISSION'; title: string; description: string; from: string; to: string; aircraftIds: string[];
  weather: WeatherId; time: TimeOfDay; objectives: string[]; minScore: number; rewardXp: number; rewardPoints: number; difficulty: 'Easy' | 'Medium' | 'Hard'; unlockLevel: number;
}
export interface FlightPlan {
  missionId: string | null; aircraftId: string; airlineId: string | null; from: string; to: string; fromRunway: string; toRunway: string; weather: WeatherId; time: TimeOfDay;
  fuelKg: number; payloadPct: number; mode: 'BEGINNER' | 'ADVANCED'; flightNumber: string; sessionId: string; cruiseAltFt: number; distanceKm: number;
}
export interface FlightResult {
  sessionId: string; missionId: string | null; completedAt: string; aircraftId: string; from: string; to: string; distanceKm: number; durationMin: number;
  scores: { takeoff: number; navigation: number; landing: number; fuel: number; atc: number; safety: number }; finalScore: number; outcome: 'LANDED' | 'CRASHED' | 'ABORTED'; sinkRateFpm: number; notes: string[];
}
