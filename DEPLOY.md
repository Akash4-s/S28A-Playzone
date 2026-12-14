# Deployment Guide — Indian Railway Train Simulator

The project can now be deployed as a **Frontend-Only Static Site** (recommended, zero server needed) OR **Frontend + Backend**.

---

## Option 1: Frontend-Only Deploy (1-Click Static Hosting)

`admin/` bundles the complete India station/train/schedule dataset (`admin/public/data/india/*.json`), the offline OSM + Copernicus DEM geospatial cache, all Blender `.glb` train/human/vehicle models, and `localStorage` score persistence (`admin/src/standaloneIndiaApi.ts`).

### Vercel
1. Import this repository on **Vercel**.
2. Keep defaults (auto-detected from root `vercel.json`):
   - **Install Command:** `cd admin && npm install`
   - **Build Command:** `cd admin && npm run build`
   - **Output Directory:** `admin/dist`
3. Click **Deploy**.

### Netlify / Cloudflare Pages / GitHub Pages
- **Root / Base Directory:** `admin`
- **Build Command:** `npm run build`
- **Publish Directory:** `dist`
- *(Included automatically via root `netlify.toml`.)*

---

## Option 2: Frontend + NestJS Backend

1. Deploy `backend/` (NestJS) on Render / Railway / Fly.io (`npm run build && npm run start:prod`, port `3010`).
2. When building `admin/`, set:
   ```bash
   VITE_API_BASE=https://your-backend-domain.com/api/v1
   ```
   If the backend is ever unreachable, `admin/src/api.ts` falls back automatically to the built-in static dataset (`standaloneIndiaApi.ts`).
