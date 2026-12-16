# Deployment (independent of S28A PlayZone)

## Frontend (static) — Netlify / Vercel / any static host
```bash
cd shared-contracts && npm install && npm run build
cd ../frontend && npm install && npm run build      # → frontend/dist
```
Environment (build time): `VITE_FLIGHT_API_BASE` (full API URL, e.g. `https://flight-api.example.com/api/v1/flight`), `VITE_BASE_PATH` (default `/`), `VITE_PLATFORM_URL` (optional back-link), `VITE_DEV_USER_ID` (dev auth only).
`frontend/netlify.toml` and `public/_redirects` already contain the SPA fallback.

## Backend — Docker (recommended) or Node
```bash
# from games/flight-simulator
docker build -f backend/Dockerfile -t s28a-flight-backend .
docker run -p 3051:3051 -v flight-data:/data -e FLIGHT_CORS_ORIGINS=https://flight.example.com s28a-flight-backend
```
Without Docker: `cd backend && npm install && npm run build && npm start`.
Health check: `GET /health` → `{"status":"ok","service":"flight-simulator",…}`.
Environment: see `backend/.env.example` (`FLIGHT_PORT`, `FLIGHT_CORS_ORIGINS`, `FLIGHT_DATA_DIR`, `FLIGHT_AUTH_MODE`, `FLIGHT_DEV_USER_ID`, optional `PLATFORM_API_URL` + `PLAYZONE_INTEGRATION_KEY`).
Persistence is a JSON file under `FLIGHT_DATA_DIR` — mount a volume. (Swap `FlightService.persist/load` for a database when needed; the contracts do not change.)
