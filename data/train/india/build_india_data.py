"""Builds compact all-India datasets for the simulator from open data.
Inputs (downloaded separately, untrusted, read-only):
  <in>/stations.json, trains.json, schedules.json  -- github.com/datameet/railways (CC0, circa 2015-16)
  <in>/wd.json                                      -- Wikidata SPARQL (CC0): station code -> platforms
Usage: python3 -I build_india_data.py <in_dir> <out_dir>
"""
import json, math, sys, os, collections

inp, out = sys.argv[1], sys.argv[2]
L = lambda f: json.load(open(os.path.join(inp, f)))

st = {}
for f in L('stations.json')['features']:
    p = f['properties']; g = f.get('geometry')
    c = p.get('code')
    if not c: continue
    lon, lat = (g['coordinates'] if g and g.get('coordinates') else (None, None))
    st[c] = dict(code=c, name=(p.get('name') or c).strip(), state=p.get('state') or '', zone=p.get('zone') or '',
                 lat=round(lat, 5) if lat is not None else None, lon=round(lon, 5) if lon is not None else None)

trains = {}
for f in L('trains.json')['features']:
    p = f['properties']
    trains[p['number']] = dict(n=p['number'], name=p['name'].strip(), type=p.get('type') or '', zone=p.get('zone') or '',
                               frm=p['from_station_code'], to=p['to_station_code'], dist=p.get('distance') or 0,
                               classes=p.get('classes') or '')

sched = collections.defaultdict(list)
for r in L('schedules.json'):
    sched[r['train_number']].append(r)

def hm(v):
    if not v or v == 'None': return None
    return v[:5]

compact = {}
traffic = collections.Counter()
for n, rows in sched.items():
    if n not in trains: continue
    rows.sort(key=lambda r: r['id'])
    stops = []
    for r in rows:
        stops.append([r['station_code'], hm(r['arrival']), hm(r['departure']), int(r['day'] or 1)])
    if len(stops) < 2: continue
    compact[n] = stops
    for s in stops: traffic[s[0]] += 1

def hav(a, b):
    if a['lat'] is None or b['lat'] is None: return None
    R = 6371.0
    p1, p2 = math.radians(a['lat']), math.radians(b['lat'])
    dp, dl = p2 - p1, math.radians(b['lon'] - a['lon'])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

# cumulative route km per stop: straight-line legs x 1.18 scaled so the end matches the official total
cum = {}
for n, stops in compact.items():
    km = [0.0]
    for a, b in zip(stops, stops[1:]):
        sa, sb = st.get(a[0]), st.get(b[0])
        d = hav(sa, sb) if sa and sb else None
        km.append(km[-1] + (d * 1.18 if d is not None else 8.0))
    tot = trains[n]['dist']
    if tot and km[-1] > 0:
        k = tot / km[-1]
        km = [x * k for x in km]
    cum[n] = [round(x, 1) for x in km]
    for s, x in zip(stops, cum[n]): s.append(x)   # [code, arr, dep, day, kmFromTrainOrigin]

wd = {}
for b in L('wd.json')['results']['bindings']:
    v = b.get('plat') or b.get('faces')
    wd[b['code']['value']] = int(float(v['value']))

used = set(traffic)
stations_out = []
for c in sorted(used):
    s = st.get(c)
    if not s: s = dict(code=c, name=c, state='', zone='', lat=None, lon=None)
    if c in wd: pf, src = wd[c], 'WIKIDATA'
    else: pf, src = max(1, min(16, round(math.sqrt(traffic[c]) / 1.6))), 'ESTIMATED_FROM_TRAFFIC'
    stations_out.append([c, s['name'], s['state'], s['zone'], s['lat'], s['lon'], pf, src, traffic[c]])

os.makedirs(out, exist_ok=True)
json.dump(stations_out, open(os.path.join(out, 'stations.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
json.dump([[t['n'], t['name'], t['type'], t['zone'], t['frm'], t['to'], t['dist'], t['classes']] for n, t in trains.items() if n in compact],
          open(os.path.join(out, 'trains.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
json.dump(compact, open(os.path.join(out, 'schedules.json'), 'w'), separators=(',', ':'))
print(len(stations_out), 'stations;', len(compact), 'trains;', sum(1 for s in stations_out if s[7] == 'WIKIDATA'), 'platform counts from Wikidata')
