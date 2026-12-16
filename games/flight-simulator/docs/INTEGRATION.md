# Integrating with S28A PlayZone (later)

The simulator is integration-ready through four contracts; nothing inside the game has to change.

1. **Launch link** — the platform hub card (`admin/src/games/flight/manifest.ts`) opens `VITE_FLIGHT_URL`. Optionally set `VITE_PLATFORM_URL` in the simulator for a "back to PlayZone" button.
2. **Authentication** — `backend/src/integration/auth.ts`. Standalone: `FLIGHT_AUTH_MODE=dev` (trusts `x-user-id`, default `FLIGHT_DEV_USER_ID`). Platform: `FLIGHT_AUTH_MODE=platform` + `PLATFORM_VERIFY_URL`: the backend forwards the `Authorization` header and expects `{ "userId": "…" }`.
3. **Rewards** — `backend/src/integration/rewards.ts`. When `PLATFORM_API_URL` + `PLAYZONE_INTEGRATION_KEY` are set, every completed flight is POSTed to the platform's `POST /api/v1/career/external-rewards` (`x-integration-key` header; body `{eventId, userId, source:"flight-simulator", label, points, xp}`; idempotent per `eventId`). Implemented on the platform side in `backend/src/games/train/career/career.controller.ts`.
4. **Progress / leaderboard read API** — `GET /api/v1/flight/progress` and `/history` (the platform profile page already reads progress from it via `VITE_FLIGHT_API_BASE`). A leaderboard endpoint can be added to `FlightController` using the same progress store.

Subscriptions/entitlements: not implemented. `validateStart` in `shared-contracts` is the single place where aircraft/mission access is decided (currently by pilot level); a platform entitlement check can be added there and enforced by the backend.
