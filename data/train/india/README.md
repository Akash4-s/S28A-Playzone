# All-India train & station dataset (generated)

Built by `build_india_data.py` (run `python3 -I build_india_data.py <input_dir> data/train/india`).

| File | Content | Source / licence |
|---|---|---|
| stations.json | code, name, state, zone, lat/lon, platform count (+ source), traffic count | datameet/railways (CC0) + Wikidata platform counts (CC0) |
| trains.json | 5,208 trains: number, name, type, zone, from/to, official distance | datameet/railways (CC0) |
| schedules.json | per-train stop list: code, arrival, departure, day, km from origin | datameet/railways (CC0) |

Caveats: the datameet snapshot dates from ~2015-16 (timings/trains may be outdated; running days are not included).
Km values are estimated from station coordinates (x1.18) and scaled to the official train distance.
Platform counts: 79 from Wikidata, the rest *estimated* from train traffic (`ESTIMATED_FROM_TRAFFIC`).
Which platform a train uses is simulated (deterministic hash), not the real allotment.
