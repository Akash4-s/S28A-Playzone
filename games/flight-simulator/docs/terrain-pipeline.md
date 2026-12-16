# Terrain pipeline

**Source:** AWS Open Data "Terrain Tiles" (Terrarium PNG, zoom 9). Over India these tiles are derived from NASA SRTM (public domain) and resampled by the Mapzen terrain-tiles project, so this is SRTM-derived, not the raw 1-arc-second USGS tiles. Registry: https://registry.opendata.aws/terrain-tiles/ . Attribution is listed in `assets/CREDITS.md`-style credits; confirm the current terms of the tile project before commercial release.

**Build (offline, once):** `python3 -I tools/build_terrain.py [IATA ...]` → `frontend/public/data/terrain/<IATA>.bin` (Int16 LE, 301×301, 90 km square, ~300 m cells, north-up) + `index.json`. Raw tiles are cached in `.terrain-cache/` (git-ignored). The game never contacts the tile server.

**Runtime (`frontend/src/terrain.ts`):** loads the airport's grid, samples it in the runway-aligned frame (heading of the selected runway end), builds a 240×240 mesh over 60 km with elevation-based colours (water ≤ 0 m, scree/rock/snow by altitude). Relief is blended to flat within ~1.5 km of the runway so the procedural airport sits on level ground; the transition spans 4.5 km. If the grid is missing, the old flat ground is kept.
`AirportWorld.terrainAt(x, z)` gives height above runway level; `FlightSim` ends the flight on terrain impact.

**Limits:** ~300 m resolution (ridges are smooth, no individual buildings/trees); no LOD or multi-airport streaming yet (one 60 km patch per airport, rebuilt when the destination loads); terrain is not yet continuous between origin and destination.
