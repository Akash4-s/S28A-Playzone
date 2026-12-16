# Repository Architecture & Setup Guide

This repository establishes the Phase 0–2 technical foundation for **Indian Railway Train Simulator**, matching the Technical Implementation Specification (v1.0).

## Monorepo Layout

```text
.
├── docs/                        # Phase 0 verification checklist & architecture docs
├── data/seed/                   # Versioned candidate Delhi–Amritsar & Train 12497 seed data
├── backend/                     # NestJS + TypeScript REST API & timetable validation engine
├── admin/                       # React + TypeScript Admin & Content Operations Workbench
└── unity-client/                # Unity 6 C# project structure, core simulation & NUnit tests
```

## 1. Backend (`backend/`)
- **Stack:** NestJS, TypeScript, Mongoose/MongoDB (with automatic in-memory fallback seeded from `data/seed/` for zero-config local runs & CI), Redis cache abstraction.
- **API Prefix:** `/api/v1` (Section 12.1 endpoints + Section 14.1 admin import/validation/publish endpoints).
- **Run locally:**
  ```bash
  cd backend
  npm install
  npm test
  npm run start:dev
  ```

## 2. Admin Panel (`admin/`)
- **Stack:** React, TypeScript, Vite.
- **Capabilities:** Dashboard metrics, Train & Stoppage Inspector, Route & Track Graph viewer, Timetable Import & Validation pipeline (`UPLOAD → PARSE → NORMALISE → VALIDATE → DIFF → HUMAN REVIEW → APPROVE → PUBLISH VERSION`), and Verification Queue.
- **Run locally:**
  ```bash
  cd admin
  npm install
  npm run dev
  ```

## 3. Unity 6 Game Client (`unity-client/`)
- **Folder Layout:** Mirrors Section 11.2 (`Assets/Art/...`, `Assets/Audio/...`, `Assets/Scenes/`, `Assets/Scripts/...`, `Assets/ScriptableObjects/`, `Assets/AddressableAssetsData/`, `Assets/Tests/`).
- **Opening in Unity 6:**
  1. Create or open a Unity 6 (6000.x) URP 3D project pointing at `unity-client/`.
  2. Install Addressables and Input System packages via Unity Package Manager.
  3. Run EditMode tests via **Window → General → Test Runner** (`Assets/Tests/EditMode/`).
  4. Configure **Build Profiles → Web** for desktop browser testing (Section 16.2).

## Folder-wise game layout (S28A PlayZone)

Every game lives in its own folder, in every layer:

| Layer | Platform (shared) | Train Simulator | Flight Simulator |
|---|---|---|---|
| Frontend code | `admin/src/platform/` (hub, pricing, profile), `admin/src/shared/` (router, icons, game types) | `admin/src/games/train/` | **independent app:** `games/flight-simulator/frontend/` |
| Game manifest | `admin/src/platform/registry.ts` composes manifests | `admin/src/games/train/manifest.ts` | `admin/src/games/flight/manifest.ts` (launch link only) |
| Public assets | `admin/public/images/` | `admin/public/games/train/{models,data}` | `games/flight-simulator/frontend/public/` |
| Backend | `backend/src/{storage,common}` | `backend/src/games/train/*` | `games/flight-simulator/backend/` (own service, :3051) |
| Data/build scripts | — | `data/train/{india,seed}` | `games/flight-simulator/tools/` |

To add a game: create `games/<id>/` (+ `manifest.ts`, backend module, data folder) and list its manifest in `platform/registry.ts`.
