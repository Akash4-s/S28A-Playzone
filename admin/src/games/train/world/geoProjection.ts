import rawGeoData from './geoCorridorData.json';
import type {
  GeoCorridorDataset,
  GeoHighway,
  GeoLanduse,
  GeoSettlement,
  GeoStationAnchor,
  GeoWaterbody,
  GeoWaterway,
  LiveGeoContext,
} from './geoTypes';

const dataset = rawGeoData as GeoCorridorDataset;
const EARTH_R = 6371000;

export type CorridorLandBiome = 'CITY' | 'INDUSTRIAL' | 'VILLAGE' | 'FARMLAND' | 'RIVER_BRIDGE' | 'CANAL';

export interface RouteChunkGeoProfile {
  biome: CorridorLandBiome;
  label: string;
  elevationM: number;
  westDeltaM: number;
  eastDeltaM: number;
  waterKind: 'NONE' | 'RIVER' | 'CANAL';
  waterName: string | null;
  settlementKind: 'CITY' | 'TOWN' | 'VILLAGE' | 'RURAL';
  settlementName: string | null;
  isIndustrial: boolean;
  urbanDensity01: number;
  trafficDensity: 'CITY' | 'HIGHWAY' | 'VILLAGE' | 'INDUSTRIAL';
}

export function getGeoDataset(): GeoCorridorDataset {
  return dataset;
}

/** Projects WGS84 (lat, lon) onto local ENU metric coordinates (X east, Z north) around an origin anchor. */
export function projectLatLonToLocalMeters(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number,
): { eastM: number; northM: number } {
  const rad = Math.PI / 180;
  const cosPhi = Math.cos(originLat * rad);
  return {
    eastM: (lon - originLon) * rad * EARTH_R * cosPhi,
    northM: (lat - originLat) * rad * EARTH_R,
  };
}

/** Interpolates route lat/lon and Copernicus GLO-90 DEM elevation profile at route km. */
export function sampleDemProfile(km: number): {
  lat: number;
  lon: number;
  elevationM: number;
  westDeltaM: number;
  eastDeltaM: number;
  stateLabel: string;
  terrainLabel: string;
  anchorStation: GeoStationAnchor;
} {
  const pts = dataset.stations;
  if (pts.length === 0) {
    return {
      lat: 28.6423,
      lon: 77.22,
      elevationM: 215,
      westDeltaM: 0,
      eastDeltaM: 0,
      stateLabel: 'Delhi',
      terrainLabel: 'Upper Indo-Gangetic Plains',
      anchorStation: { code: 'NDLS', name: 'New Delhi', state: 'Delhi', km: 0, lat: 28.6423, lon: 77.22, elevationM: 215 },
    };
  }
  const ckm = Math.max(0, Math.min(pts[pts.length - 1].km, km));
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].km <= ckm) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[Math.min(pts.length - 1, lo + 1)];
  const span = Math.max(0.01, b.km - a.km);
  const t = Math.max(0, Math.min(1, (ckm - a.km) / span));

  const elev = a.elevationM + (b.elevationM - a.elevationM) * t;
  const westE = (a.westElevationM ?? a.elevationM) + ((b.westElevationM ?? b.elevationM) - (a.westElevationM ?? a.elevationM)) * t;
  const eastE = (a.eastElevationM ?? a.elevationM) + ((b.eastElevationM ?? b.elevationM) - (a.eastElevationM ?? a.elevationM)) * t;
  const anchor = t < 0.5 ? a : b;

  const stateLabel =
    ckm < 24 ? 'Delhi NCR, India' : ckm < 204 ? 'Haryana, India' : 'Punjab, India';
  const terrainLabel =
    ckm < 24
      ? 'Delhi Ridge & Yamuna Floodplain'
      : ckm < 160
        ? 'Yamuna Alluvial Plains (Flat Plains)'
        : ckm < 235
          ? 'Ghaggar-Markanda Plains'
          : ckm < 350
            ? 'Malwa-Sutlej Alluvial Plains'
            : 'Doaba & Bari Doab Plains';

  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t,
    elevationM: Math.round(elev * 10) / 10,
    westDeltaM: westE - elev,
    eastDeltaM: eastE - elev,
    stateLabel,
    terrainLabel,
    anchorStation: anchor,
  };
}

function nearestByKm<T extends { km: number }>(arr: T[], km: number, maxKmDelta: number): { item: T; deltaKm: number } | null {
  let best: T | null = null;
  let bestD = maxKmDelta;
  for (const item of arr) {
    const d = Math.abs(item.km - km);
    if (d <= bestD) {
      bestD = d;
      best = item;
    }
  }
  return best ? { item: best, deltaKm: bestD } : null;
}

/**
 * Classifies geographical biome, real waterways, settlements & road traffic archetype
 * at route coordinate `km` along the Delhi–Amritsar trunk route.
 */
export function geoProfileForRouteKm(km: number): RouteChunkGeoProfile {
  const dem = sampleDemProfile(km);

  // Check nearest real mapped waterway / river / canal from cached OSM dataset within +-1.8 km
  const waterHit = nearestByKm<GeoWaterway>(dataset.waterways, km, 1.8);
  const lakeHit = nearestByKm<GeoWaterbody>(dataset.waterbodies, km, 1.8);
  const cityHit = nearestByKm<GeoSettlement>(
    dataset.settlements.filter((s) => s.kind === 'city' || s.kind === 'town'),
    km,
    4.5,
  );
  const villageHit = nearestByKm<GeoSettlement>(
    dataset.settlements.filter((s) => s.kind === 'village' || s.kind === 'hamlet'),
    km,
    3.5,
  );
  const indHit = nearestByKm<GeoLanduse>(
    dataset.landuses.filter((l) => l.kind === 'industrial'),
    km,
    3.2,
  );

  // Major industrial & freight hubs mapped along Delhi-Amritsar route
  const nearIndustrialHub =
    Boolean(indHit) ||
    (km >= 13 && km <= 18) || // Badli / Bawana freight industrial edge
    (km >= 92 && km <= 98) || // Panipat thermal/refinery corridor
    (km >= 251 && km <= 258) || // Mandi Gobindgarh steel hub
    (km >= 293 && km <= 300); // Dhandari Kalan container & industrial hub

  // Major urban stretches mapped from route stations & OSM cities
  const majorCityCenters = [0, 43, 86.8, 120, 152, 192.6, 219.7, 261.7, 303.3, 350.5, 370.9, 448];
  const distToMajorCity = Math.min(...majorCityCenters.map((c) => Math.abs(km - c)));
  const isCity = distToMajorCity <= 4.0 || (cityHit?.item.kind === 'city' && cityHit.deltaKm < 3.5);

  let waterKind: RouteChunkGeoProfile['waterKind'] = 'NONE';
  let waterName: string | null = null;
  if (waterHit && waterHit.deltaKm <= 1.2) {
    waterKind = waterHit.item.kind === 'canal' || waterHit.item.kind === 'drain' ? 'CANAL' : 'RIVER';
    waterName = waterHit.item.name || (waterKind === 'CANAL' ? 'Mapped Irrigation Canal' : 'Mapped River');
  } else if (lakeHit && lakeHit.deltaKm <= 1.2) {
    waterKind = 'RIVER';
    waterName = lakeHit.item.name || 'Mapped Lake';
  }

  let biome: CorridorLandBiome = 'FARMLAND';
  let label = km < 24 ? 'DELHI SUBURBAN & AGRICULTURAL BELT' : km < 204 ? 'HARYANA AGRICULTURAL PLAINS' : 'PUNJAB WHEAT & MUSTARD FIELDS';
  let settlementKind: RouteChunkGeoProfile['settlementKind'] = 'RURAL';
  let settlementName: string | null = villageHit?.item.name ?? cityHit?.item.name ?? null;
  let urbanDensity01 = 0.25;
  let trafficDensity: RouteChunkGeoProfile['trafficDensity'] = 'HIGHWAY';

  if (waterKind === 'RIVER' && distToMajorCity > 1.8) {
    biome = 'RIVER_BRIDGE';
    label = waterName ? `${waterName.toUpperCase()} CROSSING` : 'ALLUVIAL RIVER CROSSING';
    urbanDensity01 = isCity ? 0.55 : 0.22;
    trafficDensity = isCity ? 'CITY' : 'HIGHWAY';
  } else if (waterKind === 'CANAL' && distToMajorCity > 1.8) {
    biome = 'CANAL';
    label = waterName ? `${waterName.toUpperCase()} CORRIDOR` : 'IRRIGATION CANAL CORRIDOR';
    urbanDensity01 = 0.25;
    trafficDensity = 'VILLAGE';
  } else if (nearIndustrialHub) {
    biome = 'INDUSTRIAL';
    label = km > 240 ? 'PUNJAB INDUSTRIAL & FREIGHT BELT' : 'NORTH INDIA INDUSTRIAL CORRIDOR';
    settlementKind = 'TOWN';
    urbanDensity01 = 0.6;
    trafficDensity = 'INDUSTRIAL';
  } else if (isCity) {
    biome = 'CITY';
    settlementKind = 'CITY';
    settlementName = cityHit?.item.name ?? dem.anchorStation.name;
    label = `${settlementName.toUpperCase()} URBAN AREA`;
    urbanDensity01 = 0.92;
    trafficDensity = 'CITY';
  } else if (villageHit || km % 14 < 6) {
    biome = 'VILLAGE';
    settlementKind = 'VILLAGE';
    label = villageHit ? `VILLAGE NEAR ${villageHit.item.name.toUpperCase()}` : km < 204 ? 'HARYANA RURAL VILLAGE' : 'PUNJAB RURAL VILLAGE';
    urbanDensity01 = 0.42;
    trafficDensity = 'VILLAGE';
  }

  return {
    biome,
    label,
    elevationM: dem.elevationM,
    westDeltaM: dem.westDeltaM,
    eastDeltaM: dem.eastDeltaM,
    waterKind,
    waterName,
    settlementKind,
    settlementName,
    isIndustrial: nearIndustrialHub,
    urbanDensity01,
    trafficDensity,
  };
}

/** Queries live geographical context for the Location Info HUD panel at exact train route metres. */
export function queryLiveGeoContext(distanceMeters: number): LiveGeoContext {
  const km = Math.max(0, distanceMeters / 1000);
  const dem = sampleDemProfile(km);
  const prof = geoProfileForRouteKm(km);

  const cityHit = nearestByKm<GeoSettlement>(
    dataset.settlements.filter((s) => s.kind === 'city' || s.kind === 'town'),
    km,
    18,
  );
  const villageHit = nearestByKm<GeoSettlement>(
    dataset.settlements.filter((s) => s.kind === 'village' || s.kind === 'hamlet'),
    km,
    10,
  );
  const waterHit = nearestByKm<GeoWaterway>(dataset.waterways, km, 6.5);
  const lakeHit = nearestByKm<GeoWaterbody>(dataset.waterbodies, km, 6.5);
  const indHit = nearestByKm<GeoLanduse>(
    dataset.landuses.filter((l) => l.kind === 'industrial'),
    km,
    6.5,
  );
  const hwyHit = nearestByKm<GeoHighway>(dataset.highways, km, 14);

  let waterStr = 'No nearby mapped water feature';
  if (waterHit && (!lakeHit || waterHit.deltaKm <= lakeHit.deltaKm)) {
    const typeTag = waterHit.item.kind.charAt(0).toUpperCase() + waterHit.item.kind.slice(1);
    waterStr = `${waterHit.item.name || typeTag} (${waterHit.deltaKm.toFixed(1)} km)`;
  } else if (lakeHit) {
    waterStr = `${lakeHit.item.name || lakeHit.item.kind} (${lakeHit.deltaKm.toFixed(1)} km)`;
  }

  // Forward mapped landmark (next city or river/canal ahead of train)
  let nextLandmark = 'Amritsar Jn Terminus';
  let bestFwd = 999;
  for (const w of dataset.waterways) {
    const df = w.km - km;
    if (df > 0.3 && df < bestFwd && w.name) {
      bestFwd = df;
      nextLandmark = `${w.name} (${df.toFixed(1)} km)`;
    }
  }
  for (const st of dataset.stations) {
    const df = st.km - km;
    if (df > 0.5 && df < bestFwd) {
      bestFwd = df;
      nextLandmark = `${st.name} (${df.toFixed(1)} km)`;
    }
  }

  const landUseLabel =
    prof.biome === 'CITY'
      ? 'Urban Residential & Commercial'
      : prof.biome === 'INDUSTRIAL'
        ? 'Industrial & Logistics Belt'
        : prof.biome === 'RIVER_BRIDGE' || prof.biome === 'CANAL'
          ? 'Waterway & Riparian Corridor'
          : prof.biome === 'VILLAGE'
            ? 'Rural Village & Agricultural Settlement'
            : 'Irrigated Farmland (Wheat / Rice / Mustard)';

  return {
    latitude: Number(dem.lat.toFixed(4)),
    longitude: Number(dem.lon.toFixed(4)),
    elevationM: dem.elevationM,
    stateLabel: dem.stateLabel,
    terrainLabel: dem.terrainLabel,
    landUseLabel,
    nearestCityOrTown: cityHit
      ? `${cityHit.item.name} (${cityHit.deltaKm.toFixed(1)} km)`
      : 'No nearby mapped city/town',
    nearestVillage: villageHit
      ? `${villageHit.item.name} (${villageHit.deltaKm.toFixed(1)} km)`
      : 'No nearby mapped village',
    nearbyWaterFeature: waterStr,
    nearbyIndustrial: indHit
      ? `${indHit.item.name || 'Mapped Industrial Area'} (${indHit.deltaKm.toFixed(1)} km)`
      : prof.isIndustrial
        ? 'Corridor Industrial Belt'
        : 'No nearby mapped industrial area',
    nearbyHighway: hwyHit ? hwyHit.item.name : 'NH-44 / Parallel District Road',
    nextLandmark,
    attributionNote: `${dataset.attribution.osm} · ${dataset.attribution.dem}`,
  };
}
