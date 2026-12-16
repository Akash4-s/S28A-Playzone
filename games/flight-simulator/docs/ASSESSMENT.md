# Technical Assessment (baseline before realism work)

Date: 2026-12-16. Scope: `games/flight-simulator/` only.

## What exists
| Area | Current state |
|---|---|
| Renderer | three.js 0.187 in React 18 + Vite (`FlightSim.tsx`, 261 lines). Keep it; no second engine needed. |
| Aircraft | 4 types (C172, ATR 72, B737-800, A320neo) defined in `shared-contracts`. Models are procedural three.js meshes (`world.ts: buildAircraftModel`), no GLB. Gear group + props animate. |
| Airports | 26 Indian airports from OurAirports (`public/data/airports.json`, built by `tools/build_airports.py`). Only airports.csv + runways.csv used; frequencies/navaids not imported. |
| Airport scenery | Procedural (`buildAirportWorld`): runway, markings, lights. No taxiways/aprons/terminals from data. |
| Terrain / geography | None. Flat world, no SRTM, no OSM features. |
| Physics | `physics.ts` (137 lines): simplified 6-DOF-like model parameterised by `AircraftSpec` (kind: piston/turboprop/jet). Game-grade, not JSBSim. |
| Weather | Presets, simulated (labelled as simulated). No provider adapter. |
| Cockpit | HUD in `FlightSim.tsx` reading `FlightState`. Single state object already drives HUD and model. |
| Backend | NestJS: progress, sessions, server-side scoring, JSON-file persistence. No data adapters/cache. |
| Contracts | `shared-contracts`: types, catalogues, scoring, progression. |
| Deploy | Own Vite build (:5190) and Nest service (:3051). |

## Gaps vs. the realism brief
1. No terrain, no geography layers (largest gap).
2. No GLB aircraft pipeline, registry, LOD, liveries beyond colours.
3. Only 4 of ~25 requested aircraft; no helicopters.
4. No weather provider adapter or cache; no source/licence metadata store.
5. No route/waypoint/navigation map; no cockpit per aircraft.
6. Backend has no external-data adapter layer.

## Decisions
* Keep three.js, `FlightState` as the single authoritative state, and the current physics. JSBSim (C++) is a later, optional backend/WASM spike; it is not required for the first phases.
* Terrain/OSM data is pre-processed offline by scripts in `tools/` into static tiles under `frontend/public/data/`; the game never calls Overpass or USGS at runtime.
* Weather: provider adapter in the backend with cache and a "simulated" fallback. Open-Meteo free tier is non-commercial only; licence decision is needed before shipping live weather.
* Models: only GLB with a verified licence, recorded per aircraft in `config.json` + `license.txt`. Unverified types stay procedural and are labelled as generic.

## Suggested order
1. Airport data completion (frequencies, navaids, validation flags, source metadata).
2. Terrain tiles (SRTM) + LOD mesh around the aircraft.
3. Aircraft registry + GLB loader + licence records (start with AMV Lab CC BY 4.0 models).
4. Livery system, then per-aircraft physics configs.
5. Navigation/route map, weather adapter, performance pass, tests.
