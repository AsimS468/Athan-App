"""Convert your existing city JSON to a read-only SQLite resource (no packages)."""
import argparse, json, math, sqlite3, unicodedata, sys
from contextlib import closing
from pathlib import Path

root = Path(__file__).resolve().parent.parent
p = argparse.ArgumentParser()
p.add_argument('--input', type=Path, default=root/'public/location/cities.json')
p.add_argument('--output', type=Path, default=root/'src-tauri/data/cities.sqlite3')
a = p.parse_args()

def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKD', str(s)) if not unicodedata.category(c).startswith('M')).lower().strip()

data = json.loads(a.input.read_text(encoding='utf-8-sig'))
rows = data['rows']
if not isinstance(rows, list) or not rows: raise ValueError('Empty city database')
a.output.parent.mkdir(parents=True, exist_ok=True)
tmp = a.output.with_suffix('.tmp')
tmp.unlink(missing_ok=True)
try:
    # Commit the transaction and explicitly close the file before renaming on Windows.
    with closing(sqlite3.connect(tmp)) as con, con:
        con.executescript('''CREATE TABLE cities(id INTEGER PRIMARY KEY, city TEXT NOT NULL, region TEXT NOT NULL, country TEXT NOT NULL, code TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, zone TEXT NOT NULL, short TEXT NOT NULL, search TEXT NOT NULL, sort TEXT NOT NULL, letter TEXT NOT NULL);
        CREATE TABLE meta(json TEXT NOT NULL);''')
        countries = {}
        for i, row in enumerate(rows):
            city, region, country, code, lat, lon, zone, short = row[:8]
            lat, lon = float(lat), float(lon)
            if not (math.isfinite(lat) and math.isfinite(lon) and abs(lat)<=90 and abs(lon)<=180): raise ValueError(f'Invalid coordinates at row {i}')
            city, region, country, code, zone, short = (str(x or '') for x in (city, region, country, code, zone, short))
            sort = norm(city)
            letter = sort[:1].upper() if sort and 'a'<=sort[0]<='z' else '#'
            countries[code] = country
            con.execute('INSERT INTO cities VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', (i,city,region,country,code,lat,lon,zone,short,norm(' '.join([city,region,country,short])),sort,letter))
        meta = {k:v for k,v in data.items() if k != 'rows'}
        meta['searchableCountries'] = countries
        con.execute('INSERT INTO meta VALUES (?)', (json.dumps(meta,ensure_ascii=False),))
        con.executescript('CREATE INDEX cities_sort ON cities(sort,id); CREATE INDEX cities_country_sort ON cities(code,sort,id); CREATE INDEX cities_letter_sort ON cities(letter,sort,id); CREATE INDEX cities_lat ON cities(lat);')
        assert con.execute('SELECT count(*) FROM cities').fetchone()[0] == len(rows)
        assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    tmp.replace(a.output)
finally:
    try:
        tmp.unlink(missing_ok=True)
    except OSError as exc:
        print(f"Could not remove temporary file {tmp}: {exc}", file=sys.stderr)
print(f'Converted {len(rows):,} cities → {a.output} ({a.output.stat().st_size / 1048576:.2f} MiB). Original JSON retained.')
