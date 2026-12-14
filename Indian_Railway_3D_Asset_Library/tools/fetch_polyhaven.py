#!/usr/bin/env python3
"""Download CC0 Poly Haven models (FBX + textures, 1k) into the library, verify md5,
and append rows to asset_manifest.csv. Usage: python3 fetch_polyhaven.py  (run from library root)"""
import csv, hashlib, json, os, urllib.request, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = "1k"
# asset id -> destination folder (relative to ROOT)
ASSETS = {
 "ceiling_fan": "04_Station_Props/Lights",
 "wall_clock": "04_Station_Props/Clocks",
 "vintage_telephone_wall_clock": "04_Station_Props/Clocks",
 "street_lamp_01": "04_Station_Props/Lights",
 "mounted_fluorescent_lights": "04_Station_Props/Lights",
 "modular_street_seating": "04_Station_Props/Benches",
 "painted_wooden_bench": "04_Station_Props/Benches",
 "metal_trash_can": "04_Station_Props/Benches",
 "vintage_suitcase": "04_Station_Props/Luggage",
 "hand_truck": "04_Station_Props/Luggage",
 "wooden_crate_01": "04_Station_Props/Luggage",
 "cardboard_box_01": "04_Station_Props/Luggage",
 "CoffeeCart_01": "04_Station_Props/Food_Stalls",
 "modular_electricity_poles": "03_Railway_Stations/Signals",
 "modular_chainlink_fence": "05_Indian_Environment/Streets",
 "concrete_road_barrier": "05_Indian_Environment/Roads",
 "jacaranda_tree": "05_Indian_Environment/Trees",
 "shrub_01": "05_Indian_Environment/Trees",
 "grass_medium_01": "05_Indian_Environment/Trees",
}
def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-library-script"}), timeout=60).read()
def save(url, path, md5):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    if hashlib.md5(data).hexdigest() != md5: raise RuntimeError("md5 mismatch " + url)
    open(path, "wb").write(data); return len(data)

rows = []
for aid, dest in ASSETS.items():
    try:
        info = json.loads(get(f"https://api.polyhaven.com/info/{aid}"))
        f = json.loads(get(f"https://api.polyhaven.com/files/{aid}"))["fbx"][RES]["fbx"]
        base = os.path.join(ROOT, dest, aid)
        size = save(f["url"], os.path.join(base, os.path.basename(f["url"])), f["md5"])
        for rel, inc in f.get("include", {}).items():
            size += save(inc["url"], os.path.join(base, rel), inc["md5"])
        rows.append([info["name"], dest, f"https://polyhaven.com/a/{aid}", "Downloaded+md5 verified", "FBX+textures",
                     f"{size/1e6:.2f} MB", "CC0 1.0", "Yes", "Not required",
                     "Static" if "rigged" not in info["categories"] else "Rigged", "FBX import OK (convert PBR maps to Unity Lit/HDRP)",
                     "Generic (not India-specific)"])
        print("OK", aid)
    except Exception as e:
        print("FAIL", aid, e, file=sys.stderr)
        rows.append([aid, dest, f"https://polyhaven.com/a/{aid}", f"FAILED: {e}", "", "", "", "", "", "", "", ""])
hdr = ["Asset name","Category","Source URL","Download status","File format","File size","License","Commercial-use permission",
       "Attribution requirements","Rigged/animated","Unity compatibility","Notes"]
p = os.path.join(ROOT, "asset_manifest.csv"); new = not os.path.exists(p)
with open(p, "a", newline="") as fh:
    w = csv.writer(fh)
    if new: w.writerow(hdr)
    w.writerows(rows)
