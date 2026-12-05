# Codex 작업 v2 — 「번짐」 정식 화면 (이전 v1 대체)

설계 문서: `docs/spec/beonjim-design.md` 3·4절을 그대로 구현합니다. 규칙은 `docs/spec/beonjim-rules.md`.
기준 품질: `shogun/` 화면(메뉴·연출·끝 화면)을 **읽기만** 하고 참고하세요.

## 건드리지 말 것
- `beonjim/js/engine.js`, `beonjim/js/ai.js`, `tests/`, `index.html`, `js/games.js`, `js/home.js`, `css/home.css`, `js/rules-data.js`
- `shogun/`, `daimyo/` 전부. git commit·push 하지 않음.

## 할 일
1. 그림 변환: `beonjim/_src/`의 portrait-jujak/heukun/cheongyeon/mukho/baekha.png → `assets/beonjim/portrait-*.webp`(`python tools/png2webp.py <src> <dst> icon` 또는 512px 정사각), seal-jujak/heukun.png → `assets/beonjim/seal-*.webp`(투명 유지). 묵호 손 근처 떠도는 붓끝은 잘라내거나 그대로 둬도 됨.
2. `beonjim/index.html`, `css/style.css`, `js/ui.js`를 새로 작성(기존 부분 결과물은 버려도 됨).
   - 메뉴: 키아트 배너(`assets/beonjim/hub-card.webp`), 제목 「번짐」, 부제 "묵객, 한 장의 한지 위에서", 문파 선택(주작문=선·덤8 / 흑운문=후), 상대 고수 3명(초상+소개: 청연 "무난하고 실수가 있음", 묵호 "덧칠을 아끼지 않고 큰 덩어리 하나를 키움", 백하 노사 "덧칠을 아끼고 끝까지 읽음"), 번짐 세기(보통 mid / 강함 strong), [대국 시작] [튜토리얼]. 첫 방문이면 튜토리얼 권유 창(localStorage, try/catch).
   - AI는 `BeonjimAI.choose(g,{persona:'cheongyeon'|'mukho'|'baekha'})`, 엔진은 `new BeonjimGame({seed, mode})`. 엔진 API는 engine.js를 읽어 확인. AI 수는 setTimeout으로 화면 갱신 뒤 계산.
   - 대국 화면 연출: 설계 3절 1~7 전부(canvas 메타볼 덩어리 + 덩어리 크기²숫자, 붓 획 이동 0.5초, 번짐 파문 + "번짐 ×N", 덧칠 X획, 급소 균열선 맥박, 위쪽 초상 사이 줄다리기 띠(점수차 + 덧칠 1번당 25점), 끝 화면 먹빛 전환 + 낙관 도장 + 점수 풀이). 고수 짧은 대사(번짐 당할 때·이길 때). 소리는 WebAudio, 켜고 끄기.
   - 공용 룰북: `<script src="../js/rules-data.js"></script><script src="../js/rulebook.js" data-game="beonjim"></script>` (다른 게임 페이지가 어떻게 붙였는지 확인해 동일하게). 자체 '룰북' 버튼은 만들지 말 것.
   - 튜토리얼: 고정 시드로 3~4단계(이동 카드, 번짐, 덧칠, 덩어리 점수).
3. 화면 검사: 360px·1280px에서 메뉴/대국 중간/끝 화면 스크린샷을 직접 찍어 확인. 흰 배경·잘림·가로 스크롤·`.turn` 숨김·초상 비율 깨짐이 없어야 함.
4. `node tests/beonjim-sim-eval.mjs`가 PASS인지 확인.

끝나면 바뀐 파일 목록과 스크린샷 경로를 요약해 출력하세요.
