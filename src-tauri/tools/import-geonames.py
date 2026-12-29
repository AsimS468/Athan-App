"""Replace the private legacy dataset with a GeoNames CC BY dataset.
Run from project root: python tools/import-geonames.py
Downloads are performed only by this development script; the app stays offline.
"""
import io, json, math, pathlib, unicodedata, urllib.request, zipfile
from collections import defaultdict
BASE = 'https://download.geonames.org/export/dump/'
DEST = pathlib.Path(__file__).resolve().parents[1] / 'src/location/cities.json'

def download(name):
    with urllib.request.urlopen(BASE + name, timeout=120) as response:
        return response.read()

def lines(data):
    return (line.split('\t') for line in data.decode('utf-8-sig').splitlines() if line and not line.startswith('#'))

def norm(text):
    return ''.join(c for c in unicodedata.normalize('NFKD', text) if not unicodedata.combining(c)).casefold()

def build(cities, subdivisions, countries_file, timezones_file):
    countries = {r[0]: r[4] for r in lines(countries_file) if len(r) > 4 and len(r[0]) == 2}
    regions = {r[0]: r[1] for r in lines(subdivisions) if len(r) > 1}
    zones = defaultdict(set)
    for r in lines(timezones_file):
        if len(r) > 1 and r[0] in countries and r[1]: zones[r[0]].add(r[1])
    rows = []
    for r in lines(cities):
        if len(r) != 19 or r[6] != 'P' or r[8] not in countries or not r[17]: continue
        city, code, tz = r[1], r[8], r[17]
        lat, lon = float(r[4]), float(r[5])
        if not math.isfinite(lat) or not math.isfinite(lon) or abs(lat)>90 or abs(lon)>180: continue
        region = regions.get(code + '.' + r[10], '')
        rows.append([city, region, countries[code], code, lat, lon, tz, ''])
        zones[code].add(tz)
    rows.sort(key=lambda r: (norm(r[0]),norm(r[2]),norm(r[1]),r[4],r[5]))
    return {'source':'GeoNames (https://www.geonames.org/), CC BY. Adapted: selected populated places, region lookup and sorted compact JSON.', 'columns':['city','province','country','countryCode','latitude','longitude','timezoneSuggestion','regionShort'], 'rows':rows,'countryZones':{c:sorted(v) for c,v in zones.items()},'countries':countries}

if __name__ == '__main__':
    with zipfile.ZipFile(io.BytesIO(download('cities500.zip'))) as archive:
        data = build(archive.read('cities500.txt'), download('admin1CodesASCII.txt'), download('countryInfo.txt'), download('timeZones.txt'))
    if len(data['rows']) < 1000: raise RuntimeError('Downloaded dataset appears incomplete; existing file left unchanged.')
    temp = DEST.with_suffix('.json.tmp')
    temp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    temp.replace(DEST)
    print(f'Saved {len(data["rows"]):,} places to {DEST}. Preserve the GeoNames attribution when distributing.')
