# S28A Flight Simulator (independent module)

Indian flight simulator: 26 verified Indian airports, four aircraft (Cessna 172, ATR 72, Boeing 737-800, Airbus A320neo),
takeoff → cruise → landing with scoring, career missions, progress saved by its own backend.
It runs **without** the rest of S28A PlayZone and can be wired into it later through three small contracts (auth, rewards, launch link).

```
games/flight-simulator/
├── frontend/          React + Vite + three.js app (own build, own dev server :5190)
├── backend/           NestJS service (own build, own port :3051, /health)
├── shared-contracts/  @s28a/flight-contracts — types, catalogues, scoring & progression rules (used by both)
├── assets/            source assets + CREDITS.md
├── tools/             build_airports.py (OurAirports → airports.json)
└── docs/              ARCHITECTURE.md · DEPLOYMENT.md · INTEGRATION.md
```

## Run locally (3 terminals)
```bash
# 0) once: build the shared contracts
cd shared-contracts && npm install && npm run build && npm test

# 1) backend  → http://localhost:3051/health
cd backend && cp .env.example .env && npm install && npm run build && npm start

# 2) frontend → http://localhost:5190
cd frontend && cp .env.example .env && npm install && npm run dev
```
Tests: `shared-contracts: npm test` (scoring & progression rules) · `backend: npm test` (service: validation, idempotent rewards, persistence).

## Controls
↑/↓ pitch · ←/→ roll · A/D rudder · W/S throttle · F/V flaps · G gear · B or Space brake · P autopilot · T skip cruise · C camera · Esc pause (touch controls on mobile).
