#!/usr/bin/env python3
"""
Real-World Geospatial Importer for the Delhi (NDLS) - Amritsar (ASR) Corridor.
Fetches & caches locally (100% offline gameplay, zero runtime API calls):
  1. Copernicus DEM GLO-90 elevation (via Open-Meteo Elevation API) along all 68 station
     anchors + west (-0.025 deg) and east (+0.025 deg) cross-slope profiles.
  2. OpenStreetMap ODbL geographical features via Komoot Photon OSM API:
     - Reverse-geocoded state, district, settlement (city/town/village), and adjacent highways
     - Corridor-projected waterways (rivers, canals, streams, drains), lakes/ponds, and industrial zones.
Projects WGS84 (lat, lon) to metric route coordinates (kmAlongRoute, lateralOffsetM)
and caches to admin/src/game/world/geoCorridorData.json.

Attribution:
  - Map data © OpenStreetMap contributors (ODbL)
  - Elevation: Copernicus DEM GLO-90 (European Union / ESA Copernicus Programme)
"""

import json
import math
import os
import time
import urllib.parse
import urllib.request

ROOT = "/Users/geekybones/Desktop/Personal Project/Train Simpulator"
DATA_INDIA = os.path.join(ROOT, "data/train/india")
OUT_PATH = os.path.join(ROOT, "admin/src/game/world/geoCorridorData.json")

EARTH_R = 6371000.0


def infer_state(km: float, raw_state: str) -> str:
    if raw_state:
        return raw_state
    if km < 24.0:
        return "Delhi"
    if km < 204.0:
        return "Haryana"
    return "Punjab"


def load_route_stations():
    stations = {r[0]: r for r in json.load(open(os.path.join(DATA_INDIA, "stations.json")))}
    sched = json.load(open(os.path.join(DATA_INDIA, "schedules.json")))["12497"]
    pts = []
    seen_km = set()
    for row in sched:
        code, _, _, _, km = row
        s = stations.get(code)
        if not s or s[4] is None or s[5] is None:
            continue
        km_r = round(float(km), 2)
        if km_r in seen_km:
            continue
        seen_km.add(km_r)
        pts.append({
            "code": code,
            "name": s[1].title(),
            "state": infer_state(km_r, s[2] or ""),
            "km": km_r,
            "lat": float(s[4]),
            "lon": float(s[5]),
            "elevationM": 215.0,
        })
    pts.sort(key=lambda p: p["km"])
    return pts


def fetch_json_get(url: str, timeout: int = 20):
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "IndianRailwaySimulatorGeoPipeline/1.0 (+OSM-ODbL)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def populate_dem_elevation(pts):
    lats = ",".join(f"{p['lat']:.5f}" for p in pts)
    lons = ",".join(f"{p['lon']:.5f}" for p in pts)
    w_lons = ",".join(f"{p['lon'] - 0.025:.5f}" for p in pts)
    e_lons = ",".join(f"{p['lon'] + 0.025:.5f}" for p in pts)
    try:
        res_c = fetch_json_get(f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}")
        res_w = fetch_json_get(f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={w_lons}")
        res_e = fetch_json_get(f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={e_lons}")
        ec = res_c.get("elevation", [])
        ew = res_w.get("elevation", [])
        ee = res_e.get("elevation", [])
        for i, p in enumerate(pts):
            if i < len(ec) and ec[i] is not None:
                p["elevationM"] = round(float(ec[i]), 1)
            p["westElevationM"] = round(float(ew[i]), 1) if i < len(ew) and ew[i] is not None else p["elevationM"]
            p["eastElevationM"] = round(float(ee[i]), 1) if i < len(ee) and ee[i] is not None else p["elevationM"]
        return True
    except Exception as exc:
        print(f"DEM fetch failed ({exc})")
        return False


def project_to_route(lat: float, lon: float, pts):
    best_dist2 = 1e18
    best_km = 0.0
    best_lat_m = 0.0
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        cos_lat = math.cos(math.radians(0.5 * (a["lat"] + b["lat"])))
        bx = math.radians(b["lon"] - a["lon"]) * EARTH_R * cos_lat
        by = math.radians(b["lat"] - a["lat"]) * EARTH_R
        px = math.radians(lon - a["lon"]) * EARTH_R * cos_lat
        py = math.radians(lat - a["lat"]) * EARTH_R
        seg_len2 = bx * bx + by * by
        if seg_len2 < 1e-3:
            continue
        t = max(0.0, min(1.0, (px * bx + py * by) / seg_len2))
        dx, dy = px - t * bx, py - t * by
        d2 = dx * dx + dy * dy
        if d2 < best_dist2:
            best_dist2 = d2
            best_km = a["km"] + t * (b["km"] - a["km"])
            best_lat_m = (dx * by - dy * bx) / math.sqrt(seg_len2)
    return round(best_km, 3), round(best_lat_m, 1)


def query_photon_corridor(pts):
    waterways, waterbodies, settlements, landuses, highways = [], [], [], [], []
    seen = set()
    ok_calls = 0

    def add_feature(feat):
        props = feat.get("properties", {})
        coords = (feat.get("geometry") or {}).get("coordinates") or []
        if len(coords) < 2:
            return
        lon, lat = float(coords[0]), float(coords[1])
        km, lat_m = project_to_route(lat, lon, pts)
        if abs(lat_m) > 25000:
            return
        osm_key = props.get("osm_key", "")
        osm_val = props.get("osm_value", "")
        oid = f"{props.get('osm_type', 'N')}/{props.get('osm_id', f'{lat:.4f},{lon:.4f}')}:{osm_val}"
        if oid in seen:
            return
        seen.add(oid)
        name = props.get("name") or ""

        if osm_key == "waterway" and osm_val in ("river", "canal", "drain", "stream"):
            waterways.append({"id": oid, "kind": osm_val, "name": name, "km": km, "lateralM": lat_m, "lat": round(lat, 5), "lon": round(lon, 5)})
        elif (osm_key == "natural" and osm_val == "water") or osm_val in ("lake", "pond", "reservoir"):
            waterbodies.append({"id": oid, "kind": osm_val if osm_val != "water" else "lake", "name": name, "km": km, "lateralM": lat_m, "lat": round(lat, 5), "lon": round(lon, 5)})
        elif osm_key == "place" and osm_val in ("city", "town", "village", "hamlet") and name:
            settlements.append({"id": oid, "kind": osm_val, "name": name, "km": km, "lateralM": lat_m, "lat": round(lat, 5), "lon": round(lon, 5)})
        elif osm_key == "landuse" and osm_val in ("industrial", "commercial", "residential", "farmland", "forest"):
            landuses.append({"id": oid, "kind": osm_val, "name": name, "km": km, "lateralM": lat_m})
        elif osm_key == "highway" and osm_val in ("motorway", "trunk", "primary", "secondary") and name:
            highways.append({"id": oid, "kind": osm_val, "name": name, "ref": props.get("ref", ""), "km": km, "lateralM": lat_m})

        # Also extract reverse-geocoded city / street from house/station entries
        for key, place_kind in (("city", "town"), ("county", "town"), ("street", "road")):
            val = props.get(key)
            if not val:
                continue
            if place_kind == "road":
                rid = f"road/{km:.1f}/{val}"
                if rid not in seen and any(tok in val.upper() for tok in ("NH", "HIGHWAY", "GT ROAD", "GRAND TRUNK", "MARG", "ROAD")):
                    seen.add(rid)
                    highways.append({"id": rid, "kind": "primary", "name": val, "ref": "", "km": km, "lateralM": lat_m})
            else:
                sid = f"place/{val.lower()}"
                if sid not in seen:
                    seen.add(sid)
                    settlements.append({"id": sid, "kind": "city" if val in ("Delhi", "New Delhi", "Panipat", "Karnal", "Ambala", "Ludhiana", "Jalandhar", "Amritsar") else "town", "name": val, "km": km, "lateralM": lat_m, "lat": round(lat, 5), "lon": round(lon, 5)})

    # 1. Reverse geocode 24 anchors along NDLS -> ASR for real OSM state / district / city / highway metadata
    for idx in sorted(set(list(range(0, len(pts), 3)) + [len(pts) - 1])):
        p = pts[idx]
        try:
            res = fetch_json_get(f"https://photon.komoot.io/reverse?lon={p['lon']:.5f}&lat={p['lat']:.5f}&limit=4")
            ok_calls += 1
            for f in res.get("features", []):
                st_name = (f.get("properties") or {}).get("state")
                if st_name:
                    p["state"] = st_name
                add_feature(f)
        except Exception as exc:
            print("Photon reverse warn:", exc)
        time.sleep(0.12)

    # 2. Targeted real OSM named queries along the Delhi-Amritsar corridor
    queries = [
        ("Western Yamuna Canal", 29.55, 76.96),
        ("Yamuna River Delhi", 28.66, 77.24),
        ("Bhakra Main Line Canal", 30.52, 76.55),
        ("Ghaggar River", 30.38, 76.78),
        ("Markanda River", 30.16, 76.86),
        ("Sirhind Canal", 30.78, 76.08),
        ("Sutlej River", 30.98, 75.80),
        ("Bist Doab Canal", 31.28, 75.66),
        ("Beas River", 31.52, 75.29),
        ("Upper Bari Doab Canal", 31.60, 75.02),
        ("Karna Lake", 29.74, 76.96),
        ("Brahma Sarovar", 29.96, 76.83),
        ("NH 44 Panipat", 29.39, 76.97),
        ("Grand Trunk Road Ludhiana", 30.90, 75.86),
        ("Panipat Refinery", 29.46, 76.88),
        ("Dhandari Kalan", 30.87, 75.91),
        ("Mandi Gobindgarh", 30.67, 76.29),
        ("Goraya", 31.13, 75.77),
        ("Kartarpur Punjab", 31.44, 75.49),
        ("Jandiala Guru", 31.56, 75.03),
        ("Sirhind", 30.64, 76.38),
        ("Khanna Punjab", 30.71, 76.22),
        ("Phagwara", 31.22, 75.77),
        ("Rajpura", 30.48, 76.59),
        ("Sonipat", 28.99, 77.02),
        ("Ganaur", 29.13, 77.01),
        ("Samalkha", 29.24, 77.01),
        ("Shahabad Markanda", 30.17, 76.87),
    ]
    for q, qlat, qlon in queries:
        try:
            url = f"https://photon.komoot.io/api?q={urllib.parse.quote(q)}&lat={qlat:.3f}&lon={qlon:.3f}&limit=6"
            res = fetch_json_get(url)
            ok_calls += 1
            for f in res.get("features", []):
                add_feature(f)
        except Exception as exc:
            print(f"Photon query '{q}' warn:", exc)
        time.sleep(0.12)

    return ok_calls, waterways, waterbodies, settlements, landuses, highways


def main():
    pts = load_route_stations()
    print(f"Loaded {len(pts)} verified NDLS-ASR station anchors (0 .. {pts[-1]['km']} km)")
    dem_ok = populate_dem_elevation(pts)
    print("DEM Copernicus elevation populated:", dem_ok)

    ok_calls, waterways, waterbodies, settlements, landuses, highways = query_photon_corridor(pts)

    # Propagate reverse-geocoded state across all station anchors cleanly
    last_state = "Delhi"
    for p in pts:
        if p["km"] >= 204 and p["state"] == "Haryana":
            p["state"] = "Punjab"
        last_state = p["state"] or last_state
        p["state"] = last_state

    waterways.sort(key=lambda x: (x["km"], abs(x["lateralM"])))
    waterbodies.sort(key=lambda x: (x["km"], abs(x["lateralM"])))
    settlements.sort(key=lambda x: (x["km"], abs(x["lateralM"])))
    landuses.sort(key=lambda x: x["km"])
    highways.sort(key=lambda x: x["km"])

    out = {
        "corridorId": "NDLS-ASR",
        "totalDistanceKm": pts[-1]["km"],
        "attribution": {
            "osm": "Map data © OpenStreetMap contributors (ODbL)",
            "dem": "Copernicus DEM GLO-90 (European Union / ESA via Open-Meteo)",
        },
        "sourceStatus": {
            "demPopulated": dem_ok,
            "overpassBatchesOk": ok_calls,
        },
        "stations": pts,
        "waterways": waterways,
        "waterbodies": waterbodies,
        "settlements": settlements,
        "landuses": landuses,
        "highways": highways,
    }

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print(
        f"Saved geoCorridorData.json (calls={ok_calls}): stations={len(pts)}, "
        f"waterways={len(waterways)}, waterbodies={len(waterbodies)}, "
        f"settlements={len(settlements)}, landuses={len(landuses)}, highways={len(highways)}"
    )


if __name__ == "__main__":
    main()
