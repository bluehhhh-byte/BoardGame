# 아줄 · 장미전쟁 이미지 생성 프롬프트

이미지 생성 도구로 래스터 원본을 각각 생성한 뒤, 중앙 크롭/리사이즈 및 WebP 품질 82로 내보냈다. 생성 이미지에는 글자·로고·워터마크를 넣지 않았다.

## 아줄 허브 카드

```text
Use case: stylized-concept
Asset type: wide mobile game hub card artwork, target crop 1260x600
Scene/backdrop: intimate interior inspired by the Palace of the Dukes of Braganza in Évora, Portugal, with dark indigo shadows and a wall of traditional Portuguese azulejo mosaic.
Subject: a shallow circular ceramic factory dish viewed from above at a three-quarter angle, holding five small glazed square azulejo tiles in distinct cobalt blue, golden yellow, vermilion red, charcoal black, and white with pale sky-blue ornament; behind it a richly patterned tiled wall.
Style/medium: premium board game illustration with tactile photoreal glazed ceramic, historically inspired Portuguese tile geometry.
Composition/framing: cinematic panoramic 2.1:1; dish and tile mosaic fill the middle and lower two-thirds; keep the top 20 percent visually dark, calm, and low-detail for an overlaid badge; strong readable tile silhouettes.
Lighting/mood: warm side light on glossy glaze, deep navy upper edge, elegant and inviting.
Colors: cobalt, ivory, gold, vermilion, charcoal, dark indigo.
Constraints: no lettering, no numerals, no logos, no watermark; no UI; crisp ceramic detail; composed to remain legible when cropped to a mobile card.
```

## 아줄 타일

공통 문구: `Use case: stylized-concept. Asset type: mobile board game tile bitmap. Scene/backdrop: isolated product view. Style/medium: tactile photoreal glazed pottery, traditional Portuguese azulejo motif. Composition/framing: square 1:1, close-up, centered, safely inside edges. Lighting/mood: soft studio light that reveals relief. Constraints: no lettering, no numerals, no logo, no watermark.`

- `azul/assets/tile-0.webp`: A single square Portuguese azulejo game tile, cobalt blue field, crisp ivory geometric floral ornament, rich glossy glazed ceramic with subtle handmade glaze variation, centered perfectly top-down isolated on a neutral dark plain backdrop, tile fills frame with visible beveled ceramic edges, high contrast cobalt remains unmistakable when reduced to 40 pixels. No other tiles, no text, no letters, no logo, no watermark.
- `azul/assets/tile-1.webp`: A single square Portuguese azulejo game tile, golden yellow field, crisp ivory geometric floral ornament, rich glossy glazed ceramic with subtle handmade glaze variation, centered perfectly top-down isolated on a neutral dark plain backdrop, tile fills frame with visible beveled ceramic edges, high contrast golden yellow remains unmistakable when reduced to 40 pixels. No other tiles, no text, no letters, no logo, no watermark.
- `azul/assets/tile-2.webp`: A single square Portuguese azulejo game tile, vermilion red field, crisp ivory geometric floral ornament, rich glossy glazed ceramic with subtle handmade glaze variation, centered perfectly top-down isolated on a neutral dark plain backdrop, tile fills frame with visible beveled ceramic edges, high contrast red remains unmistakable when reduced to 40 pixels. No other tiles, no text, no letters, no logo, no watermark.
- `azul/assets/tile-3.webp`: A single square Portuguese azulejo game tile, charcoal black field, crisp warm ivory geometric floral ornament, rich glossy glazed ceramic with subtle handmade glaze variation, centered perfectly top-down isolated on a neutral dark plain backdrop, tile fills frame with visible beveled ceramic edges and rim highlight, high contrast near-black remains unmistakable when reduced to 40 pixels. No other tiles, no text, no letters, no logo, no watermark.
- `azul/assets/tile-4.webp`: A single square Portuguese azulejo game tile for the WHITE tile color: predominantly pure ivory white glazed ceramic field with delicate sky-blue traditional azulejo geometric floral ornament; keep overall tile visibly white, not blue. One tile centered top-down, beveled edge, tactile glossy ceramic, isolated against a dark neutral plain backdrop. High contrast, color clearly white at 40px. No other tiles, no text, no letters, no logo, no watermark.

## 아줄 공장 원판

```text
Use case: product-cutout. Asset type: mobile board game factory dish bitmap, 512x512. Primary request: a single round shallow ceramic factory dish viewed perfectly from directly above, for a board game. Subject: white glazed Portuguese azulejo pottery dish with cobalt blue floral geometric motifs around a restrained rim; empty clear central well to hold tiles. Style/medium: realistic handmade glossy ceramic, crisp clean silhouette. Composition/framing: full circular dish centered with generous transparent margin on every side, complete outline visible, subtle natural ceramic edge, overhead orthographic view. Lighting/mood: soft studio light, subtle edge highlight. Constraints: transparent background, preserve clean alpha around the dish, no background surface, no text, no lettering, no numerals, no logo, no watermark.
```

## 아줄 판 배경

```text
Use case: stylized-concept. Asset type: mobile board game background bitmap background. Scene/backdrop: A quiet refined dark indigo-blue tabletop and subtle aged Portuguese ceramic workshop surface texture, viewed directly overhead, extremely low contrast, no objects, no tiles, no pattern grid, no board, even usable texture across the whole frame. Deep desaturated navy and charcoal, calm matte stone, intended as a mobile board game background behind colorful tiles. Style/medium: premium tactile painted ceramic realism. Composition/framing: 1080 by 1920 portrait or square framing appropriate to the asset; keep important content centered with safe margins. Lighting/mood: soft, controlled, polished. Constraints: no text, no lettering, no numerals, no logos, no watermark.
```

## 장미전쟁 허브 카드 및 토큰

공통 프롬프트 앞부분: `Use case: historical-scene. Asset type: [wide mobile game hub card artwork | small mobile board game token bitmap]. Scene/backdrop: [아래 자산별 문장]. Style/medium: painterly realistic premium tabletop strategy game art, tactile medieval materials. Composition/framing: [대상 크기] target crop, centered key subjects and safe margins; for the wide hub keep upper edge dark. Lighting/mood: cinematic torchlight, dignified historical atmosphere. Constraints: no text, no dates, no lettering, no logos, no watermark.`

- `assets/rose-king/hub-card.webp`: Wide dramatic late-medieval Wars of the Roses board game hub artwork, 1455-1487 atmosphere: opposing Lancaster red rose and York white rose heraldic emblems face each other across a chessboard-like battlefield, a single antique gold crown near the center, banners and stone castle silhouettes in the distance. Premium historical board game illustration, elegant and readable shapes. Panoramic 2.1:1 composition; reserve the upper 20 percent as very dark low-detail charcoal/navy shadow for an overlaid badge; central conflict in middle and lower area. No text, no dates, no lettering, no logos, no watermark.
- `rose-king/assets/rose-red.webp`: A single circular medieval heraldic game token, deep Lancaster crimson red disk with a raised sculpted red rose emblem and subtle antique silver edging; front-facing, centered, clean silhouette, tactile enamel and metal, strong crimson against restrained dark neutral backdrop. Distinct petal details still clear at 32 pixels. No text, no lettering, no logo, no watermark.
- `rose-king/assets/rose-white.webp`: A single circular medieval heraldic game token, warm ivory white disk with a raised sculpted white rose emblem, fine charcoal-gray petal outlines and subtle antique silver edging; front-facing, centered, clean silhouette, tactile enamel and metal, clearly contrasting with a deep red rose token. Petal details still clear at 32 pixels. No text, no lettering, no logo, no watermark.
- `rose-king/assets/crown.webp`: A single small antique gold medieval crown game token, frontal three-quarter product view, ornate but readable silhouette, rich warm gold with engraved details and subtle jewel accents, centered on a dark neutral backdrop; strong outer contour and elegant polished metal, recognizable at 32 pixels. No letters, no text, no logo, no watermark.

## 장미전쟁 판 배경

```text
Use case: historical-scene. Asset type: square mobile board game board background, 1024x1024. Scene/backdrop: close overhead view of aged warm parchment mounted on a dark medieval oak tabletop, subtle natural parchment grain and faint weathered edges, uniform readable central area. This is only the 9x9 board's background material; board grid lines and squares are drawn separately in code and must not appear. Style/medium: restrained late-medieval tabletop material, painterly photoreal texture. Composition/framing: square 1:1 top-down, even surface, no objects or ornament competing with tokens. Lighting/mood: soft warm candlelight, muted, low contrast. Palette: parchment cream, aged tan, dark walnut edges. Constraints: no grid, no checkerboard, no lines, no chessboard pattern, no symbols, no text, no lettering, no logos, no watermark.
```
