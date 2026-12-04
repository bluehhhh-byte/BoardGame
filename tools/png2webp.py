"""PNG 원본을 게임용 WebP로 변환한다. 사용: python tools/png2webp.py <src.png> <dst.webp> <hub|bg|icon>
hub: 2.1:1 중앙 크롭 → 1260x600 / bg: 9:16 크롭 → 720x1280 / icon: 정사각 크롭 → 256x256(투명 배경 유지). 품질 82."""
import sys
from PIL import Image
src, dst, kind = sys.argv[1], sys.argv[2], sys.argv[3]
im = Image.open(src); im = im.convert('RGBA' if kind == 'icon' and im.mode in ('RGBA', 'LA', 'P') else 'RGB'); w, h = im.size
ratio, size = {'hub': (2.1, (1260, 600)), 'bg': (9 / 16, (720, 1280)), 'icon': (1.0, (256, 256))}[kind]
if w / h > ratio: nw = int(h * ratio); l = (w - nw) // 2; im = im.crop((l, 0, l + nw, h))
else: nh = int(w / ratio); t = (h - nh) // 2; im = im.crop((0, t, w, t + nh))
im.resize(size, Image.LANCZOS).save(dst, 'WEBP', quality=82)
print(dst, size)
