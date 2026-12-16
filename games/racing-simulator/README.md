# S28A Racing Simulator (independent module)

Tear through iconic circuits with tuned cars, realistic handling and championships.
Status: **Coming Soon** (hub id `racing`, see `admin/src/platform/registry.ts`). Same layout as `games/flight-simulator`, runs without the rest of S28A PlayZone.

```
games/racing-simulator/
├── frontend/          React + Vite + three.js app (own build, dev server :5191)
├── backend/           NestJS service (own build, port :3052, /health)
├── shared-contracts/  types, catalogues, scoring & progression rules used by both
├── assets/            source assets + CREDITS.md (record every model/texture licence)
├── tools/             data/asset build scripts
└── docs/              ARCHITECTURE.md · DEPLOYMENT.md · INTEGRATION.md
```

## Launching from the hub
Add `externalUrl` (e.g. `VITE_RACING_URL`, default `http://localhost:5191/`) to the game's manifest and set `status: 'AVAILABLE'` once playable; follow `admin/src/games/flight/manifest.ts`.

## Rules
Keep all code and assets inside this folder; no dependency on the main PlayZone project. Check licences before adding any asset or external data source and record them in `assets/CREDITS.md`.
