# Architecture

* **frontend** — Vite/React app. `FlightApp` (screens + routing), `FlightSim` (three.js game loop + HUD), `physics.ts` (aircraft-parameterised flight model, pure), `world.ts` (procedural airports/aircraft), `Globe.tsx` (3D globe), `api.ts` (backend client with localStorage fallback), `integration/platform.ts` (all platform-facing configuration).
* **backend** — NestJS: `FlightController` (`/api/v1/flight/*`), `FlightService` (progress, sessions, **server-side** scoring and reward calculation, idempotent completion, JSON-file persistence), `integration/auth.ts` (auth adapter), `integration/rewards.ts` (rewards gateway), `HealthController` (`/health`).
* **shared-contracts** — one source of truth for types, aircraft/airline/mission catalogues, `scoreFlight`, `applyCompletion`, `validateStart`. Built as CJS + ESM (+ d.ts); the backend consumes the CJS build, the frontend the ESM build.

Data flow: the client plays the flight and reports raw metrics (sink rate, offsets, fuel…). The backend **recomputes** score/XP/points from those metrics (client scores are never trusted), applies them once per session id, and persists. The frontend falls back to localStorage (same rules module) when the backend is unreachable.

Data: `airports.json` = OurAirports (public domain). Aircraft figures are approximate public values; handling parameters are game-simulation values. Weather is simulated, never live.
