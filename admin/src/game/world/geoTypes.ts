/**
 * Geospatial Data Structures & Corridor Projections for Indian Railway World
 * Attribution:
 *   - Map features: OpenStreetMap contributors (ODbL)
 *   - Terrain elevation: Copernicus DEM GLO-90 (ESA / Copernicus)
 */

export interface GeoStationAnchor {
  code: string;
  name: string;
  state: string;
  km: number;
  lat: number;
  lon: number;
  elevationM: number;
  westElevationM?: number;
  eastElevationM?: number;
}

export interface GeoWaterway {
  id: string;
  kind: 'river' | 'canal' | 'drain' | 'stream' | string;
  name: string;
  km: number;
  lateralM: number;
  lat: number;
  lon: number;
}

export interface GeoWaterbody {
  id: string;
  kind: 'lake' | 'pond' | 'reservoir' | 'river' | string;
  name: string;
  km: number;
  lateralM: number;
  lat: number;
  lon: number;
}

export interface GeoSettlement {
  id: string;
  kind: 'city' | 'town' | 'village' | 'hamlet' | string;
  name: string;
  km: number;
  lateralM: number;
  lat: number;
  lon: number;
}

export interface GeoLanduse {
  id: string;
  kind: 'industrial' | 'commercial' | 'residential' | 'farmland' | 'forest' | string;
  name: string;
  km: number;
  lateralM: number;
}

export interface GeoHighway {
  id: string;
  kind: 'motorway' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | string;
  name: string;
  ref?: string;
  km: number;
  lateralM: number;
}

export interface GeoCorridorDataset {
  corridorId: string;
  totalDistanceKm: number;
  attribution: {
    osm: string;
    dem: string;
  };
  sourceStatus: {
    demPopulated: boolean;
    overpassBatchesOk: number;
  };
  stations: GeoStationAnchor[];
  waterways: GeoWaterway[];
  waterbodies: GeoWaterbody[];
  settlements: GeoSettlement[];
  landuses: GeoLanduse[];
  highways: GeoHighway[];
}

export interface LiveGeoContext {
  latitude: number;
  longitude: number;
  elevationM: number;
  stateLabel: string;
  terrainLabel: string;
  landUseLabel: string;
  nearestCityOrTown: string;
  nearestVillage: string;
  nearbyWaterFeature: string;
  nearbyIndustrial: string;
  nearbyHighway: string;
  nextLandmark: string;
  attributionNote: string;
}
