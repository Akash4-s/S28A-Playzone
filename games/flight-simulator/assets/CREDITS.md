# Asset credits

| Asset | Source | License |
|---|---|---|
| `frontend/public/data/airports.json` | OurAirports — https://ourairports.com/data/ (built by `tools/build_airports.py`) | Public domain |
| `frontend/public/textures/earth_2048.jpg` | NASA Blue Marble "Land shallow topo" (Reto Stöckli, NASA GSFC) via Wikimedia Commons | Public domain |
| `assets/source/flight-cover.jpg` | "United Airbus A320 N464UA" — Glenn Beltz, Wikimedia Commons | CC BY 4.0 |
| `frontend/public/images/s28a-logo.png` | S28A PlayZone brand logo (supplied by the project owner) | Owner |

3D aircraft and airports are generated procedurally in code (no third-party 3D models, no audio assets).

## Aircraft 3D models
| Model | Source | Author | Licence |
|---|---|---|---|
| A320, A350, A380, B737, B787 (logo-free variants) | https://github.com/amvlab/aircraft-models | amvlab | CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/ |

Changes made: none to the meshes; the models are re-oriented and uniformly scaled at load time (`frontend/src/aircraftLoader.ts`, `tools/orient_glb.py`). Per-model records: `frontend/public/assets/aircraft/<maker>/<id>/config.json` and `license.txt`.
Models are generic approximations, not exact manufacturer replicas.
