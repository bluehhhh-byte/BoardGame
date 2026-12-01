# 티츄 허브 카드 이미지 — ChatGPT 이미지 생성 프롬프트

허브의 **티츄 카드 윗부분(그림 영역)** 에 들어갈 이미지를 ChatGPT(이미지 생성)로 만들 때 쓰는 프롬프트입니다.

## 사용 방법
1. 아래 프롬프트를 ChatGPT에 그대로 붙여넣고, 크기는 **가로형 3:2 (1536×1024)** 로 요청합니다.
2. 마음에 드는 결과를 **`assets/hub/tichu.jpg`** 로 저장합니다. (PNG면 JPG로 변환, 용량은 300KB 이하 권장)
3. 파일을 저장소에 올리면 허브 카드가 **자동으로 이 이미지를 우선 사용**합니다. 파일이 없거나 불러오지 못하면 지금의 SVG 그림이 그대로 보입니다.

## 구도 가이드 (결과물을 고를 때 확인)
- 카드 그림 영역은 **가로가 세로의 약 1.6~1.8배**인 띠이고, 좌우를 **가운데 기준으로 잘라서** 보여 줍니다. 중요한 것은 **정가운데 60%** 안에 두세요.
- **위쪽 20%** 에는 `#06 PARTNERSHIP & BOMBS`, `4인 전용 · 45분` 배지가 올라갑니다. 이 부분은 **조용하고 어두운 배경**이어야 글자가 읽힙니다.
- 이미지 안에 **글자·숫자·로고가 없어야** 합니다. (한자나 알파벳 모양도 피하기)

## 프롬프트 (한국어)

```
보드게임 허브의 카드 일러스트 배너를 그려 주세요. 가로형 3:2 비율(1536×1024).

주제: 4인 2:2 파트너십 트릭테이킹 카드게임 "티츄(Tichu)"의 동양풍 분위기.

장면: 따뜻한 등불 조명이 위에서 비치는 비취색(짙은 청록) 펠트 원형 테이블. 테이블 가장자리는 얇은 황금 테두리.
테이블 한가운데에 특수 카드 4장이 부채꼴로 펼쳐져 있습니다.
 - 검은 바탕에 금빛 용이 그려진 카드
 - 짙은 청록 바탕에 금빛 봉황이 그려진 카드
 - 상아색 바탕에 충직한 개가 그려진 카드
 - 크림색 바탕에 붉은 마작 패 느낌의 카드
카드 오른쪽에는 불꽃이 튀는 심지가 달린 둥근 검은 폭탄 하나. 카드 왼쪽에는 금빛 리본(글자 없음).
테이블 둘레에는 마주 보는 두 쌍의 자리를 암시하는 의자 실루엣 4개(얼굴 없음).

구도: 주인공(카드 부채)은 정중앙, 좌우 대칭에 가깝게. 중요한 요소는 가운데 60% 안에만 배치.
위쪽 20%는 비워 두고 어두운 그라데이션으로 마무리. 아래쪽도 약간 어둡게.

색감: 비취 녹색(#064e3b), 황금(#e8b84a), 상아색, 포인트로 진홍색.
스타일: 프리미엄 모바일 보드게임 키아트, 깨끗한 선과 부드러운 림라이트, 고급스럽고 선명한 질감.

금지: 글자, 숫자, 로고, 워터마크, 사람 얼굴, 손, 프레임/테두리 장식.
```

## Prompt (English)

```
Create a wide 3:2 (1536x1024) key-art banner for a board-game hub card.

Theme: an Eastern-flavoured 4-player 2-vs-2 partnership trick-taking card game ("Tichu").

Scene: a round deep-jade felt card table lit by warm lantern light from above, thin gold rim.
In the exact center, a fan of four special cards:
 - a black card with a golden dragon,
 - a deep-teal card with a golden phoenix,
 - an ivory card with a loyal dog,
 - a cream mahjong-style card with a red mark.
To the right of the fan: a round black bomb with a sparking fuse. To the left: a gold ribbon (no text).
Around the table: four faceless chair silhouettes hinting at two partner pairs sitting opposite each other.

Composition: hero (card fan) dead center, near left-right symmetry; keep every important element inside the central 60%.
Keep the top 20% calm and dark (a gradient) because UI badges overlay it; slightly darker at the bottom as well.

Palette: jade green (#064e3b), gold (#e8b84a), ivory, crimson accents.
Style: premium mobile board-game key art, clean shapes, soft rim light, crisp rich materials.

Do NOT include: any text, letters, numbers, logos, watermarks, human faces or hands, borders or frames.
```
