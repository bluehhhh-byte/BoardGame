# Codex 작업 v3 — 「번짐」 수행길(로그라이크) 화면

설계: `docs/spec/beonjim-run.md`(특히 1·3·4절). 규칙 모듈: `beonjim/js/run.js`(`BeonjimRun.RunGame`, `BeonjimRun.MODS`).
현재 화면(`beonjim/index.html`, `css/style.css`, `js/ui.js`)의 디자인 언어(수묵·주묵·한지 카드, 상단 현황판, 차례 색)를 그대로 이어 쓰세요.

## 건드리지 말 것
- `beonjim/js/engine.js`, `beonjim/js/ai.js`, `beonjim/js/run.js`, `tests/`, `research/`, 허브(`index.html`, `js/games.js`, `js/home.js`, `css/home.css`), `js/rules-data.js`, `js/rulebook.js`
- `shogun/`, `daimyo/` 전부. git commit·push 하지 않음.
- 일반 대국·튜토리얼은 지금처럼 동작해야 함.

## 할 일
1. `index.html`에 `<script src="js/run.js"></script>`를 engine.js 다음에 추가.
2. 메뉴에 **[수행길]** 버튼(대국 시작 옆, 같은 급의 큰 버튼). 문파 선택은 메뉴의 선택을 따름. 번짐 세기는 보통 고정.
3. 수행길 상태(메모리 + localStorage 저장, try/catch): `{faction, stage(0-4), perks[], foes[], seed}`. 새로 시작 / 이어 하기.
4. **두루마리 지도 화면**: 다섯 고수가 가로(휴대폰은 세로) 두루마리 위에 이어짐. 지난 판은 낙관 도장, 지금 판은 빛남, 앞 판은 흐림. 아래에 내 비급 목록. [겨루기] 버튼.
5. **적 소개 패널**(겨루기 전): 초상, 이름, 읽기 깊이를 별 1~5개로, 비기 목록(이름·효과). 단계 구성:
   - 1 청연 `{persona:'cheongyeon'}` 비기 없음
   - 2 청연(각성) `{depth:2,samples:2}` 흔함 1개
   - 3 묵호 `{persona:'mukho'}` 흔함 1개
   - 4 묵호(본기) `{persona:'mukho'}` 흔함 1개 + 귀함 2개
   - 5 백하 노사 `{persona:'baekha'}` 귀함 2개 + 전설 1개(보스)
   - 비기는 등급별로 run 시드에서 무작위로 뽑음(내 비급과 같은 것 중복 허용). 등급 표는 설계 문서 2절(흔함 komi10·inkSeed·spareBrush·heart / 귀함 refill·farBleed·twinBleed / 전설 hardInk·heroBleed·wideSleeve).
6. 대국: `new BeonjimRun.RunGame({seed, mode:'mid', mods})`. 내 좌석 = 문파(주작 0, 흑운 1). `mods[내좌석]=perks`, `mods[적좌석]=비기`. AI 호출은 `BeonjimAI.choose(g, {...단계설정})`. 기존 대국 화면을 재사용하고, 현황판 각 쪽에 비급/비기 작은 표식(한 글자 + title 툴팁, 누르면 설명)을 추가. `refill` 이벤트가 나오면 "되살아나는 먹! 덧칠 +1" 짧은 문구.
   - RunGame의 `bleedPreview(p,t,n)`는 기존과 같은 인자 → 미리보기 그대로 동작. 손패 최대는 `g.handMax(p)`.
7. **승리 → 비급 3지선다**: 카드 3장(이미 가진 것 제외). 1·2판 뒤 흔함 위주(흔함 2+귀함 1), 3판 뒤 흔함1+귀함2, 4판 뒤 귀함2+전설1. 등급 색: 흔함 먹색 테두리, 귀함 주묵, 전설 금박 빛. 고르면 지도로.
8. **패배/완주 화면**: 몇 판째까지 갔는지, 고른 비급, 판별 점수. 최고 기록(최대 단계) localStorage. 완주 시 큰 낙관 + "수행길 완주".
9. 화면 점검: 360×740에서 지도, 적 소개, 대국(비급 표식 포함), 비급 선택, 끝 화면이 한 화면 안에서 보이는지 확인. 헤드리스 크롬이 안 되면 그 사실만 보고.
10. `node tests/beonjim-sim-eval.mjs` PASS 확인.

끝나면 바뀐 파일과 남은 문제를 요약해 출력하세요.
