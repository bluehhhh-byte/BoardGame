# 「번짐」 그림 파일 제작 지시서 (Codex)

## 맡은 범위
`docs/image-prompts/beonjim.md`의 프롬프트로 아래 4개 PNG를 만들어 `beonjim/_src/`에 저장한다.
- `board-bg.png` (세로 9:16, 불투명)
- `ink-0.png` (정사각, 진짜 알파 투명) — 검은 먹, 둥근 번짐
- `ink-1.png` (정사각, 진짜 알파 투명) — 붉은 주묵, 붓끝이 한쪽으로 튄 물방울형 번짐 (마름모·트럼프 다이아처럼 보이면 안 됨)
- `brush.png` (정사각, 진짜 알파 투명) — 위에서 본 붓
`hub-card.png`는 이미 있으니 만들지 않는다(채택된 키아트).

그다음 WebP로 변환해 `assets/beonjim/`에 둔다:
- `python tools/png2webp.py beonjim/_src/hub-card.png assets/beonjim/hub-card.webp hub`
- `python tools/png2webp.py beonjim/_src/board-bg.png assets/beonjim/board-bg.webp bg`
- ink-0, ink-1, brush는 `icon`으로 → `assets/beonjim/ink-0.webp` 등

## 반복 결함 — 끝내기 전에 직접 확인하고 고칠 것
1. 투명 PNG에 흰 바탕·체크무늬·반투명 막이 남지 않을 것: 네 모서리 픽셀 알파가 0인지 확인. 남으면 가장자리에서 flood-fill로 지운다.
2. 그림이 정사각이 아니거나 한쪽으로 치우쳐 icon 변환에서 잘리지 않을 것: 투명 bbox로 자른 뒤 여백을 두고 정사각으로 채운다.
3. ink-0과 ink-1을 48px로 줄였을 때 모양만으로도 구분되는지 확인.
4. 글자·숫자·로고·장미·꽃·왕관 없음.

## 하지 말 것
- .js/.html/.css 수정 금지, git commit/push 금지, 위 경로 밖에 쓰지 않기.

## 끝나면
`research/rose-sequel/art-concepts/CODEX-REPORT.md`에 만든 파일, 각 투명 PNG의 모서리 알파 값, 못 한 일을 적는다. 이미지를 생성할 수 없으면 만들지 말고 그 사실만 보고한다.
