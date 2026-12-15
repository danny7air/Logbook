#!/usr/bin/env python3
"""OurAirports 공개 데이터로 airports.json 을 만든다 (GitHub Actions에서 실행).

공항 한 줄: [IATA, ICAO, 영문 이름, "활주로,활주로,..."]
 - IATA(3글자)와 ICAO(4글자)가 모두 있는 폐쇄되지 않은 공항
 - 활주로: 폐쇄 아님, 길이 MIN_RWY_FT 이상, 비포장 아님 (조건에 맞는 활주로가 없으면 빈 문자열 — 코드 변환용으로만 남김)
 - 이름: 영문자만 (악센트 제거, 영문이 아닌 글자는 삭제)
"""
import csv, io, json, os, re, sys, unicodedata, urllib.request
from datetime import datetime, timezone

MIN_RWY_FT = 3500                      # 최소 활주로 길이(피트)
UNPAVED = re.compile(r'GRASS|GRS|GRAVEL|GVL|GRVL|DIRT|SAND|SOIL|TURF|CLAY|MUD|SNOW|ICE|WATER|COMPACTED|EARTH|LOOSE|UNPAVED', re.I)
RW_BAD = {'ERROR', 'UNKNOWN', 'XX'}
BASE = 'https://davidmegginson.github.io/ourairports-data/'
OUT = 'airports.json'
MAP = str.maketrans({'ð':'d','Ð':'D','þ':'th','Þ':'Th','æ':'ae','Æ':'AE','ø':'o','Ø':'O','ł':'l','Ł':'L','ß':'ss',
                     'đ':'d','Đ':'D','œ':'oe','Œ':'OE','ı':'i','ʻ':"'",'’':"'",'‘':"'",'–':'-','—':'-'})

def read_csv(name):
    d = os.environ.get('OURAIRPORTS_DIR')          # 시험용: 내려받은 파일 폴더
    if d:
        text = open(os.path.join(d, name), encoding='utf-8').read()
    else:
        with urllib.request.urlopen(BASE + name, timeout=120) as r:
            text = r.read().decode('utf-8')
    return csv.DictReader(io.StringIO(text))

def english(name):
    s = name.translate(MAP)
    s = ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c))
    s = ''.join(c for c in s if ord(c) < 128)      # 아랍어 등 다른 글자는 삭제
    s = re.sub(r'\s+', ' ', s).strip()
    return re.sub(r'[\s\-]+$', '', s)              # 삭제 후 남은 끝의 " -" 정리

def rw_key(a):                                     # 07, 16L, 16R, 25 … 숫자 순서, 숫자 아닌 것은 맨 뒤
    m = re.match(r'(\d+)(.*)', a)
    return (0, int(m.group(1)), m.group(2)) if m else (1, 0, a)

def main():
    rw = {}
    for r in read_csv('runways.csv'):
        if r['closed'].strip() == '1': continue
        try: ln = float(r['length_ft'])
        except ValueError: continue
        if not ln >= MIN_RWY_FT or UNPAVED.search(r.get('surface') or ''): continue
        for k in ('le_ident', 'he_ident'):
            v = r[k].strip().upper()
            if v and v not in RW_BAD: rw.setdefault(r['airport_ident'], set()).add(v)
    rows, seen = [], set()
    for r in read_csv('airports.csv'):
        iata = r['iata_code'].strip().upper()
        icao = (r['icao_code'] or r['ident']).strip().upper()
        if r['type'] == 'closed' or not re.fullmatch('[A-Z]{3}', iata) or not re.fullmatch('[A-Z]{4}', icao) or icao in seen: continue
        seen.add(icao)
        rows.append([iata, icao, english(r['name']), ','.join(sorted(rw.get(r['ident'], ()), key=rw_key))])
    rows.sort(key=lambda x: x[1])
    if len(rows) < 5000 or sum(1 for x in rows if x[3]) < 3000:
        sys.exit('공항 수가 비정상적으로 적어 중단합니다 (%d개, 활주로 있는 공항 %d개)' % (len(rows), sum(1 for x in rows if x[3])))
    # 내용이 같으면 파일을 그대로 두어 불필요한 변경(커밋)을 만들지 않음
    try:
        old = json.load(open(OUT, encoding='utf-8'))
        if old.get('a') == rows:
            print('변경 없음 (%s)' % old.get('updated')); return
    except (OSError, ValueError):
        pass
    out = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%d'), 'a': rows}
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('%d개 공항 (활주로 있는 공항 %d개) → %s' % (len(rows), sum(1 for x in rows if x[3]), OUT))

main()
