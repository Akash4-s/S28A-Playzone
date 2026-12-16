import type { Airport } from '@s28a/flight-contracts';
let cache: Promise<Airport[]> | null = null;
/** Verified airport dataset (OurAirports, public domain) built by tools/build_airports.py. */
export function loadAirports(): Promise<Airport[]> {
  if (!cache) {
    cache = fetch(`${import.meta.env.BASE_URL}data/airports.json`)
      .then((r) => { if (!r.ok) throw new Error(`airports.json HTTP ${r.status}`); return r.json() as Promise<{ airports: Airport[] }>; })
      .then((d) => d.airports)
      .catch((e) => { cache = null; throw e; });
  }
  return cache;
}
export const byIata = (list: Airport[], code: string) => list.find((a) => a.iata === code);
