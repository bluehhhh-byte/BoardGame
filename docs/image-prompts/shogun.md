# 안개의 다이묘 이미지 프롬프트

모든 이미지는 기존 시판 보드게임의 그림, 부품, 로고를 참고하거나 모사하지 않는 독자 창작물이다. 공통 미술 방향은 먹 번짐이 살아 있는 수묵화와 절제된 광물 안료 채색, 오래된 한지의 은은한 결이다. 가상의 섬 아키쓰와 인물만 묘사하고 글자·숫자·상표는 넣지 않는다.

## `hub-card.png`

> Original 2:1 landscape illustration for an indie strategy board game hub card, Japanese-inspired but wholly fictional island of Akitsu in atmospheric sumi-e ink wash with restrained mineral watercolor, elegant composition: misty island mountains, distant small Japanese-style castle silhouette and procession of tiny samurai with simple banners along a ridge, central foreground ancient mossy stone well releasing curling pale mist, muted charcoal, rice-paper ivory, touches of vermilion and moss green, fine paper grain, painterly. No text, numbers, logos, or recognizable existing game art.

## `bg.png`

> Portrait 9:16 atmospheric background painting for an original fictional Japanese island strategy game, sumi-e ink wash and restrained muted watercolor on textured washi, charcoal sky, layered mist, faint distant mountain castle silhouette low on horizon, calm open central field of fog for readable game interface, subtle pine silhouettes at edges, elegant quiet composition, no people, no text, no symbols, no logo, no recognizable existing game art.

## `map.png`

> Square overhead illustrated fictional island map of Akitsu for an original strategy board game, aged warm rice-paper texture, irregular complete island coastline nearly filling frame with narrow water margin, north at top and south at bottom, hand-painted ink wash mountains in north, branching river through center to southern coast, bays and coves, subtle muted moss-green forest flecks and pale blue-gray water, no labels, no text, no numbers, no grid, no icons, no frame, elegant detailed cartography, wholly original.

## 투명 배경 자산

한 장의 3×3 투명 스프라이트 시트로 만든 후 칸별로 분리했다. 셀 순서는 위에서 아래, 왼쪽에서 오른쪽이다. 결과 PNG는 알파 채널이 있는 투명 배경이다.

> Create a precise 3 by 3 contact sheet of nine separate, centered, isolated game illustration assets, each occupying exactly one equal square cell, no gutters, no borders, no text, no labels, no shadows crossing cell boundaries. Entire background transparent. All assets are original Japanese-inspired fictional island ink-wash with delicate muted watercolor and clean silhouettes. Top row: (1) mossy ancient round stone well with pale curling mist; (2) small fictional Japanese-style castle watchtower; (3) strict middle-aged samurai warlord Takeru in navy armor, bust portrait. Middle row: (4) cool young female lord Seiran in green haori, bust portrait; (5) rugged elderly veteran Hayate in muted purple armor, bust portrait; (6) round aged wooden command token with ink illustration of a small stack of coins. Bottom row: (7) round wooden command token with ink spear and conical straw hat; (8) round wooden command token with banner and directional arrow; (9) round wooden command token with small castle tower. Keep each object fully inside its own cell, same scale, transparent beyond the object, no checkerboard.

파일 대응: `well.png`, `castle.png`, `rival1.png`, `rival2.png`, `rival3.png`, `ord-tax.png`, `ord-recruit.png`, `ord-march.png`, `ord-build.png`.


## v2 그림 프롬프트 — 안개의 다이묘

공통: 실제 전국시대 일본의 역사적 분위기. 오다(주홍 #d9532b), 우에스기(남색 #2f4a8a), 모리(녹색 #3d8a4f), 시마즈(자주 #7b3f8c). 옻칠한 검은 나무, 금박, 한지, 먹, 은은한 촛불빛을 사용한 독자적인 고급 전략 게임 미술. 특정 보드게임·비디오게임·초상화의 그림, 로고, 부품을 참조하거나 닮지 않게 한다. 그림 안에 글자와 숫자를 넣지 않는다. 투명 에셋은 진짜 알파 투명으로 만들고 흰 바탕이나 체크무늬를 그리지 않으며, 대상은 중앙에 두고 약간의 여백을 남긴다.

- hub-card.png (2:1): 전국시대 일본 지도 판, 나무 병력 큐브 더미와 네 가문색 깃발, 큐브를 쏟아내는 독자 디자인 나무 탑, 촛불빛이 있는 탁상 장면.
- bg.png (9:16): 어두운 옻칠 나무 탁자 질감, 가장자리는 어둡고 중앙은 UI를 위해 차분하고 단순하게.
- sea.png (3:2): 위에서 본 짙은 남청색 바다와 아주 은은하고 낮은 대비의 먹선 파도 무늬.
- tower.png (세로 1:2, 투명): 깔때기 입구와 검은 옻칠·금 장식의 망루형 몸통, 앞쪽 배출 받침 쟁반이 있는 나무 큐브 탑. 정면보다 약간 위 시점.
- card-tax.png, card-recruit.png, card-march.png, card-build.png (각 2:3, 불투명, 테두리 없는 그림): 쌀가마와 엽전을 바치는 농민과 관리, 창 든 아시가루의 집결, 네 가문색 깃발을 든 행군 대열, 성 망루를 짓는 목수들.
- card-back.png (2:3, 불투명): 옻칠 검정과 금색의 안개 낀 탑 문양을 중앙에 배치.
- oda.png, uesugi.png, mori.png, shimazu.png (정사각, 투명, 가슴 위 수묵+채색): 오다 노부나가의 날카로운 눈매와 주홍 하오리, 우에스기 겐신의 흰 두건과 남색 갑옷, 노련한 노인 모리 모토나리의 녹색 옷, 건장한 무장 시마즈 요시히사의 자주 갑옷. 독자적으로 해석한 얼굴.
- mon-oda.png, mon-uesugi.png, mon-mori.png, mon-shimazu.png (정사각, 투명, 단색 금박): 다섯 잎 오이꽃, 대나무 고리 안 참새 한 쌍, 한 일자 아래 별 셋, 원 안 열 십자. 단순한 전통 문양.
