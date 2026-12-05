# 「번짐」 Codex 작업 보고서

## 만든 파일
- `beonjim/_src/board-bg.png` — 1080×1920, 불투명 한지 배경, 9:16 비율.
- `beonjim/_src/ink-0.png` — 1328×1328, 검은 먹 번짐.
- `beonjim/_src/ink-1.png` — 1384×1384, 한쪽 붓끝이 튄 붉은 주묵 번짐.
- `beonjim/_src/brush.png` — 1403×1403, 대각선 위쪽 시점 붓.
- 기존 `beonjim/_src/hub-card.png`는 새로 만들지 않고 변환에 사용.
- `assets/beonjim/`에 `hub-card.webp`, `board-bg.webp`, `ink-0.webp`, `ink-1.webp`, `brush.webp` 생성.

## 확인 결과
- PNG 투명 모서리 알파(좌상, 우상, 좌하, 우하):
  - `ink-0.png`: 0, 0, 0, 0
  - `ink-1.png`: 0, 0, 0, 0
  - `brush.png`: 0, 0, 0, 0
- 낮은 알파의 바깥 노이즈를 정리하고 실제 알파 경계에 여백을 추가해 투명 아이콘을 정사각형으로 배치함.
- 48px 축소 비교에서 검은 먹과 붉은 주묵은 형태와 색으로 구분되고, 붓의 대각 실루엣도 식별 가능함.
- WebP 변환은 `tools/png2webp.py`로 수행. 출력 크기: 키아트 1260×600, 배경 720×1280, 아이콘 각 256×256.
- WebP를 다시 읽어 아이콘 세 파일의 알파 extrema가 0–255이고 네 모서리 알파가 모두 0임을 확인함. 배경과 키아트는 불투명(알파 255)임.
- 변환을 위해 `beonjim/_src/.uv-cache`에 임시 Python/Pillow 환경을 만들었고, 확인 후 캐시를 제거함.
- 코드 변경, git commit/push 및 미완료 작업 없음.