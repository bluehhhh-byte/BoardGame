"""#25 안개의 다이묘 지도 데이터 만들기.

원본: 令制国マップ (https://github.com/Jasonin2099/ryoseikoku-map) data/map.json
      경계 = みるラボ 令制国ポリゴン / 幕末期近世村領域データセット(CODH)·本田謙一 / 農業集落境界(農林水産省), CC BY-SA 4.0
출력: daimyo/js/map-data.js (같은 CC BY-SA 4.0, 출처 표기 포함)

사용: python tools/build-daimyo-map.py <ryoseikoku-map/data/map.json>
작은 옛 구니는 이웃과 합쳐 게임 구니 38곳을 만들고, 맞닿음(이웃)·이름 위치를 도형에서 계산한다.
"""
import io
import json
import re
import sys

from shapely.geometry import Polygon
from shapely.ops import unary_union, polylabel

SRC = sys.argv[1]
OUT = 'daimyo/js/map-data.js'

# (게임 이름, 한자, 지방 번호, 합칠 옛 구니 id들)
REGIONS = ['규슈', '시코쿠', '주고쿠', '기나이', '호쿠리쿠', '도카이', '간토']
TERR = [
    ('사쓰마', '薩摩', 0, ['satsuma', 'osumi']),
    ('휴가', '日向', 0, ['hyuga']),
    ('히고', '肥後', 0, ['higo']),
    ('히젠', '肥前', 0, ['hizen']),
    ('지쿠젠', '筑前', 0, ['chikuzen', 'chikugo']),
    ('분고', '豊後', 0, ['bungo', 'buzen']),
    ('이요', '伊予', 1, ['iyo']),
    ('도사', '土佐', 1, ['tosa']),
    ('사누키', '讃岐', 1, ['sanuki']),
    ('아와', '阿波', 1, ['awa-shikoku']),
    ('나가토', '長門', 2, ['nagato', 'suo']),
    ('이와미', '石見', 2, ['iwami']),
    ('아키', '安芸', 2, ['aki']),
    ('이즈모', '出雲', 2, ['izumo', 'hoki']),
    ('빈고', '備後', 2, ['bingo', 'bitchu']),
    ('비젠', '備前', 2, ['bizen', 'mimasaka']),
    ('이나바', '因幡', 2, ['inaba', 'tajima']),
    ('하리마', '播磨', 3, ['harima', 'awaji']),
    ('셋쓰', '摂津', 3, ['settsu', 'kawachi', 'izumi']),
    ('야마시로', '山城', 3, ['yamashiro', 'tamba', 'tango']),
    ('야마토', '大和', 3, ['yamato', 'iga']),
    ('기이', '紀伊', 3, ['kii']),
    ('오미', '近江', 3, ['omi', 'wakasa']),
    ('이세', '伊勢', 3, ['ise', 'shima']),
    ('에치젠', '越前', 4, ['echizen']),
    ('가가', '加賀', 4, ['kaga', 'noto']),
    ('엣추', '越中', 4, ['etchu', 'hida']),
    ('에치고', '越後', 4, ['echigo']),
    ('미노', '美濃', 5, ['mino']),
    ('오와리', '尾張', 5, ['owari']),
    ('미카와', '三河', 5, ['mikawa']),
    ('도토미', '遠江', 5, ['totomi']),
    ('스루가', '駿河', 5, ['suruga', 'izu']),
    ('가이', '甲斐', 5, ['kai']),
    ('시나노', '信濃', 5, ['shinano']),
    ('사가미', '相模', 6, ['sagami']),
    ('무사시', '武蔵', 6, ['musashi', 'shimosa', 'kazusa', 'awa-boso']),
    ('고즈케', '上野', 6, ['kozuke', 'shimotsuke', 'hitachi']),
]
# 바다 건너 이웃(해협). 육지 맞닿음은 도형으로 계산.
SEA = [('나가토', '지쿠젠'), ('나가토', '분고'), ('이요', '분고'), ('이요', '아키'), ('사누키', '비젠'), ('아와', '하리마'), ('아와', '기이')]
# 배경으로만 그리는 땅(게임 구니 아님)
BACKDROP = ['mutsu', 'dewa', 'sado', 'oki', 'iki', 'tsushima']


def parse(d):
    polys = []
    for sub in re.findall(r'M[^M]*', d):
        nums = [float(n) for n in re.findall(r'-?\d+\.?\d*', sub)]
        pts = list(zip(nums[0::2], nums[1::2]))
        if len(pts) >= 3:
            p = Polygon(pts)
            if not p.is_valid:
                p = p.buffer(0)
            if p.area > 0:
                polys.append(p)
    return unary_union(polys)


def to_path(geom, nd=1):
    out = []
    gs = getattr(geom, 'geoms', [geom])
    for g in gs:
        if g.area < 1.5:  # 아주 작은 섬은 버린다
            continue
        for ring in [g.exterior, *g.interiors]:
            cs = list(ring.coords)[:-1]
            out.append('M' + 'L'.join(f'{x:.{nd}f},{y:.{nd}f}' for x, y in cs) + 'Z')
    return ''.join(out)


src = json.load(io.open(SRC, encoding='utf-8'))
P = src['paths']
geoms = []
for name, kanji, reg, ids in TERR:
    g = unary_union([parse(P[i]['d']) for i in ids]).buffer(0.25).buffer(-0.25)
    parts = list(getattr(g, 'geoms', [g]))
    big = max(parts, key=lambda q: q.area)
    g = unary_union([q for q in parts if q.distance(big) < 18])  # 본토에서 먼 섬은 뺀다
    geoms.append(g)
allg = unary_union(geoms)
minx, miny, maxx, maxy = allg.bounds
PAD = 6
vx, vy, vw, vh = minx - PAD, miny - PAD, (maxx - minx) + 2 * PAD, (maxy - miny) + 2 * PAD

# 이웃: 경계가 충분히 길게 맞닿은 쌍
idx = {t[0]: k for k, t in enumerate(TERR)}
nb = set()
for a in range(len(TERR)):
    for b in range(a + 1, len(TERR)):
        inter = geoms[a].buffer(0.6).intersection(geoms[b].buffer(0.6))
        if inter.area > 1.2:
            nb.add((a, b))
for x, y in SEA:
    a, b = sorted((idx[x], idx[y]))
    nb.add((a, b))
roads = sorted(nb)

terrs = []
for k, (name, kanji, reg, ids) in enumerate(TERR):
    g = geoms[k]
    main = max(getattr(g, 'geoms', [g]), key=lambda q: q.area)
    lab = polylabel(main, tolerance=0.5)
    terrs.append({'name': name, 'kanji': kanji, 'region': reg, 'x': round(lab.x, 1), 'y': round(lab.y, 1),
                  'd': to_path(g.simplify(0.35, preserve_topology=True))})

back = unary_union([parse(P[i]['d']) for i in BACKDROP])
from shapely.geometry import box
back = back.intersection(box(vx - 40, vy - 40, vx + vw + 40, vy + vh + 40))
sea_lines = [[idx[x], idx[y]] for x, y in SEA]

js = ('/* 안개의 다이묘 지도 데이터 (tools/build-daimyo-map.py 로 생성 — 손으로 고치지 말 것)\n'
      '   구니 경계: 令制国マップ (github.com/Jasonin2099/ryoseikoku-map) ← みるラボ 令制国ポリゴン ←\n'
      '   幕末期近世村領域データセット(CODH)·幕末期近世村領域データ(本田謙一)·農業集落境界データ(農林水産省 2015).\n'
      '   License: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). 작은 옛 구니를 합치고 단순화한 파생 데이터. */\n'
      '(function (root) {\n  \'use strict\';\n'
      f'  const VIEW = [{vx:.1f}, {vy:.1f}, {vw:.1f}, {vh:.1f}];\n'
      f'  const REGIONS = {json.dumps(REGIONS, ensure_ascii=False)};\n'
      f'  const TERR = {json.dumps(terrs, ensure_ascii=False)};\n'
      f'  const ROADS = {json.dumps(roads)};\n'
      f'  const SEA = {json.dumps(sea_lines)};\n'
      f'  const BACKDROP = {json.dumps(to_path(back.simplify(0.6)))};\n'
      '  const api = { VIEW, REGIONS, TERR, ROADS, SEA, BACKDROP };\n'
      "  if (typeof module !== 'undefined' && module.exports) module.exports = api;\n"
      '  root.DaimyoMap = api;\n'
      "}(typeof self !== 'undefined' ? self : this));\n")
io.open(OUT, 'w', encoding='utf-8', newline='\n').write(js)
print('terr', len(terrs), 'roads', len(roads), 'view', [round(v) for v in (vx, vy, vw, vh)], 'bytes', len(js))
for a, b in roads:
    pass
deg = [sum(1 for r in roads if k in r) for k in range(len(TERR))]
print(' '.join(f'{TERR[k][0]}{deg[k]}' for k in range(len(TERR))))
