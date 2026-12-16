#!/usr/bin/env python3
"""Builds per-airport terrain grids (metres above sea level) from the open AWS 'Terrain Tiles' (Terrarium encoding).
Over India these tiles are derived from NASA SRTM (public domain) resampled by the Mapzen terrain-tiles project (https://registry.opendata.aws/terrain-tiles/).
Runs offline at build time — the game never calls the tile server. Pure stdlib (no Pillow/numpy).
Usage: python3 -I tools/build_terrain.py [IATA ...]     (default: every airport in airports.json)
Output: frontend/public/data/terrain/<IATA>.bin  (Int16 little-endian, GRID x GRID, row 0 = north edge, col 0 = west edge) + index.json"""
import json, math, os, struct, sys, urllib.request, zlib
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'frontend/public/data/terrain'); CACHE = os.path.join(ROOT, '.terrain-cache')
Z, GRID, HALF = 9, 301, 45000.0  # zoom 9 ≈ 270 m/px at 28°N; 90 km square; ~300 m cells
URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png'
os.makedirs(OUT, exist_ok=True); os.makedirs(CACHE, exist_ok=True)

def decode_png(data):
    assert data[:8] == b'\x89PNG\r\n\x1a\n'; pos = 8; idat = b''; w = h = ct = 0
    while pos < len(data):
        n, t = struct.unpack('>I4s', data[pos:pos+8]); body = data[pos+8:pos+8+n]; pos += 12 + n
        if t == b'IHDR': w, h, bd, ct = struct.unpack('>IIBB', body[:10]); assert bd == 8 and ct in (2, 6), (bd, ct)
        elif t == b'IDAT': idat += body
    bpp = 3 if ct == 2 else 4; raw = zlib.decompress(idat); stride = w * bpp; rows = []; prev = bytearray(stride); p = 0
    for _ in range(h):
        f = raw[p]; line = bytearray(raw[p+1:p+1+stride]); p += 1 + stride
        for i in range(stride):
            a = line[i-bpp] if i >= bpp else 0; b = prev[i]; c = prev[i-bpp] if i >= bpp else 0
            if f == 1: line[i] = (line[i] + a) & 255
            elif f == 2: line[i] = (line[i] + b) & 255
            elif f == 3: line[i] = (line[i] + (a + b) // 2) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2*c); pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c); line[i] = (line[i] + pr) & 255
        rows.append(line); prev = line
    return [[(r[x*bpp] * 256 + r[x*bpp+1] + r[x*bpp+2] / 256.0) - 32768.0 for x in range(w)] for r in rows]

tiles = {}
def tile(x, y):
    k = (x, y)
    if k not in tiles:
        fp = os.path.join(CACHE, f'{Z}_{x}_{y}.png')
        if not os.path.exists(fp):
            req = urllib.request.Request(URL % (Z, x, y), headers={'User-Agent': 'flight-sim-terrain-builder'}); open(fp, 'wb').write(urllib.request.urlopen(req, timeout=60).read())
        tiles[k] = decode_png(open(fp, 'rb').read())
    return tiles[k]
def gpx(lat, lon):  # global pixel coords at zoom Z
    n = 256 * 2 ** Z; s = math.sin(math.radians(lat)); return (lon + 180) / 360 * n, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
def elev(px, py):
    x0, y0 = math.floor(px), math.floor(py); fx, fy = px - x0, py - y0
    def g(x, y): return tile(x // 256, y // 256)[y % 256][x % 256]
    return (g(x0, y0) * (1 - fx) + g(x0+1, y0) * fx) * (1 - fy) + (g(x0, y0+1) * (1 - fx) + g(x0+1, y0+1) * fx) * fy

airports = json.load(open(os.path.join(ROOT, 'frontend/public/data/airports.json')))['airports']
want = set(sys.argv[1:]); index = {'source': 'AWS Terrain Tiles (Terrarium) — SRTM-derived over India; https://registry.opendata.aws/terrain-tiles/', 'grid': GRID, 'halfSizeM': HALF, 'cellM': 2 * HALF / (GRID - 1), 'zoom': Z, 'airports': {}}
for ap in airports:
    if want and ap['iata'] not in want: continue
    lat0, lon0 = ap['lat'], ap['lon']; mlat = 111320.0; mlon = 111320.0 * math.cos(math.radians(lat0)); data = []
    for r in range(GRID):
        north = HALF - r * 2 * HALF / (GRID - 1)
        for c in range(GRID):
            east = -HALF + c * 2 * HALF / (GRID - 1); px, py = gpx(lat0 + north / mlat, lon0 + east / mlon); data.append(int(round(elev(px, py))))
    open(os.path.join(OUT, ap['iata'] + '.bin'), 'wb').write(struct.pack('<%dh' % len(data), *data))
    centre = data[(GRID // 2) * GRID + GRID // 2]
    index['airports'][ap['iata']] = {'minM': min(data), 'maxM': max(data), 'centreM': centre, 'airportElevationM': ap['elevationM'], 'file': ap['iata'] + '.bin'}
    print(ap['iata'], 'min', min(data), 'max', max(data), 'centre', centre, 'airport elev', ap['elevationM'], flush=True)
if not want: json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
else:
    ip = os.path.join(OUT, 'index.json'); old = json.load(open(ip)) if os.path.exists(ip) else index; old['airports'].update(index['airports']); json.dump(old, open(ip, 'w'), indent=1)
