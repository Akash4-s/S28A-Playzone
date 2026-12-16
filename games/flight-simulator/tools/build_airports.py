"""First release = 26 airports; extend by adding IATA codes to INTL/DOM/REG below (the game reads the JSON, no code change).
Builds frontend/public/data/airports.json from OurAirports (public domain) CSVs.
Usage: python3 -I tools/build_airports.py <airports.csv> <runways.csv>
Source: https://ourairports.com/data/ (Public Domain). Only real fields are copied; anything the dataset does not
provide (terminals, facilities) is left null = "unavailable". `category` / `environment` are GAME classifications."""
import csv, json, sys, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # games/flight-simulator
INTL = "DEL BOM BLR HYD MAA CCU COK AMD GOX GOI ATQ JAI LKO VNS TRV CCJ".split()
DOM = "IXC PNQ IXL GAU SXR BBI IXZ".split()
REG = "DED KUU JSA".split()
ENV = {
  'MOUNTAIN': "IXL KUU SLV DHM SXR IXJ DED PGH".split(), 'COASTAL': "GOI GOX COK IXE BOM MAA TRV IXG VTZ CCJ".split(), 'ISLAND': ["IXZ"],
  'DESERT': "JSA JDH KQH".split(), 'METRO': "DEL BOM BLR HYD CCU MAA".split(), 'NORTHEAST': "GAU IMF DIB IXS IXA TEI IXT RUP PYG IXB".split(),
}
SURF = {'ASP': 'Asphalt', 'ASPH': 'Asphalt', 'CON': 'Concrete', 'CONC': 'Concrete', 'GRS': 'Grass', 'GRASS': 'Grass', 'GRVL': 'Gravel', 'TURF': 'Turf'}
def surface(s):
    s = (s or '').upper()
    for k in ('ASP', 'CON', 'GRS', 'GRV', 'TURF'):
        if s.startswith(k): return {'ASP': 'Asphalt', 'CON': 'Concrete', 'GRS': 'Grass', 'GRV': 'Gravel', 'TURF': 'Turf'}[k]
    return s.title() or None
def heading_from_ident(i):
    m = re.match(r'^(\d{1,2})', i or '')
    return int(m.group(1)) * 10 % 360 if m else None
airports = {}
for r in csv.DictReader(open(sys.argv[1], encoding='utf-8')):
    if r['iso_country'] == 'IN' and r['iata_code'] in INTL + DOM + REG and r['type'] in ('large_airport', 'medium_airport', 'small_airport'):
        airports[r['iata_code']] = r
rw = {}
for r in csv.DictReader(open(sys.argv[2], encoding='utf-8')):
    if r['closed'] == '1' or not r['length_ft']: continue
    rw.setdefault(r['airport_ident'], []).append(r)
out = []
for iata, r in sorted(airports.items()):
    cat = 'INTERNATIONAL' if iata in INTL else 'DOMESTIC' if iata in DOM else 'REGIONAL'
    envs = [k for k, v in ENV.items() if iata in v]
    runways = []
    for q in rw.get(r['ident'], []):
        le_h = float(q['le_heading_degT']) if q['le_heading_degT'] else heading_from_ident(q['le_ident'])
        he_h = float(q['he_heading_degT']) if q['he_heading_degT'] else heading_from_ident(q['he_ident'])
        runways.append({'le': q['le_ident'], 'he': q['he_ident'], 'lengthM': round(float(q['length_ft']) * 0.3048), 'widthM': round(float(q['width_ft'] or 0) * 0.3048) or None,
                        'surface': surface(q['surface']), 'lighted': q['lighted'] == '1', 'leHeading': le_h, 'heHeading': he_h,
                        'headingSource': 'dataset' if q['le_heading_degT'] else 'derived-from-runway-number'})
    runways.sort(key=lambda x: -x['lengthM'])
    out.append({'iata': iata, 'icao': r['icao_code'] or r['ident'], 'name': r['name'], 'city': r['municipality'], 'state': r['iso_region'].replace('IN-', ''), 'country': 'India',
                'lat': float(r['latitude_deg']), 'lon': float(r['longitude_deg']), 'elevationM': round(float(r['elevation_ft']) * 0.3048) if r['elevation_ft'] else None,
                'category': cat, 'environment': envs[0] if envs else 'STANDARD', 'environmentTags': envs, 'scheduledService': r['scheduled_service'] == 'yes',
                'operationalStatus': 'OPEN (per OurAirports; not an official NOTAM)', 'terminals': None, 'facilities': None, 'runways': runways})
json.dump({'source': 'OurAirports (public domain) — https://ourairports.com/data/', 'note': 'category/environment are game classifications; terminals/facilities unavailable in source', 'airports': out}, open(os.path.join(ROOT, 'frontend/public/data/airports.json'), 'w'), separators=(',', ':'))
print(len(out), 'airports;', sum(1 for a in out if not a['runways']), 'without runway data;', sum(1 for a in out if a['elevationM'] is None), 'without elevation')
