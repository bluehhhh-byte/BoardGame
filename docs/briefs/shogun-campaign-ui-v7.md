# 쇼군 · 영지 원정 v7(탑 합전) 전투 화면 디자인 지시서 — 안티그래비티 담당

v6의 `shogun/css/campaign.css`(안티그래비티 작품)를 이어서 고친다. 지도·보상·상점·시작·결과 화면은 그대로 두고, **전투 화면만 새 구조**로 바뀌었다.
- 사용자 피드백: "무엇이랑 싸우는지 너무 단순하고 카드도 그냥 막 누르면 되는 것 같다" → 적은 장수 + 부대 2~4개, 모든 공격·방어가 **탑**을 거친다.
- 탑 규칙: 카드가 탑에 큐브를 넣는다(🟥 붉은=공격, 🟦 푸른=방어). 적은 차례마다 ⬛ 검은 큐브를 넣는다. 차례 끝에 이번에 넣은 수만큼 **탑 아래에서** 쏟아지고, 안 떨어진 큐브는 탑에 걸려 있다가 나중에 떨어진다. ⬜ 회색은 흙먼지(아무 일 없음).
- 탑 그림: `shogun/assets/tower.webp`(이미 있음, 세로로 긴 탑 그림).
- 화면 코드 `shogun/js/campaign-ui.js`·`shogun/domain.html`은 클로드가 아래 DOM 그대로 만든다(이미 만들었음 — 브라우저에서 실제로 볼 수 있음: `http://localhost:8000/shogun/domain.html`).

## 지킬 것
1. **고칠 파일은 `shogun/css/campaign.css` 하나**(+ 확인용 `shogun/_src/cp-mock-v7.html`, 스크린샷 `shogun/_src/cp-shots-v7/`, 노트 `shogun/_src/cp-ui-notes-v7.md`). JS·HTML은 고치지 않는다. git commit·push 하지 않는다.
2. 파일 끝의 `/* ── 클로드 검수 보정 */` 블록은 지우지 말고 맨 끝에 그대로 둔다.
3. 옛 단일 적 전투 스타일(`.foe`, `.foe-img`, `.foe-name`, `.intent`, `.foe-bar`, `#foe-sts`)은 더 쓰지 않으니 지워도 된다.
4. 360×740에서 전투 화면이 **스크롤 없이 한 화면**: 탑 + 적 전부(장수 1 + 부대 최대 4) + 쟁반 + 내 HP + 기력/차례 끝 + 손패 5장. 318×545에서도 차례 끝 버튼과 손패가 화면 안.
5. 누르는 것 최소 40×40px, 가로 스크롤 0, 글자 겹침 0. 그림이 아직 없을 수 있으니(제미나이가 그리는 중) 이모지 대체 그림(`data:image/svg+xml`)으로도 깨지지 않게.

## 새 전투 DOM
```html
<section class="scr scr-combat" id="scr-combat">
  <div class="battle">                                   <!-- 왼쪽 탑, 오른쪽 적 (grid: 탑 약 96px | 적 나머지) -->
    <div class="tower-box [shaking] [fed]" id="tower-box" role="button">   <!-- .shaking: 쏟을 때 흔들림, .fed: 큐브 넣을 때 살짝 반짝 -->
      <img class="tower-img" src="assets/tower.webp" alt="탑">
      <div class="tower-count">                          <!-- 탑 속 색깔별 개수 -->
        <span class="cube-chip c-r"><i class="cube c-r"></i><b>3</b><small>(무거운 1)</small></span>
        <span class="cube-chip c-b"><i class="cube c-b"></i><b>2</b></span>
        <span class="cube-chip c-k"><i class="cube c-k"></i><b>5</b></span>
        <span class="cube-chip c-g"><i class="cube c-g"></i><b>4</b></span>
      </div>
      <div class="tower-bottom">                         <!-- 탑 아래 지금 보이는 큐브(2~9개), 왼쪽이 맨 아래. .falls = 이번 차례 끝에 떨어질 것 -->
        <i class="cube c-k falls"></i><i class="cube c-r falls"></i><i class="cube c-g"></i>
      </div>
      <div class="drop-info">차례 끝 <b>7</b>개 쏟아짐</div>
    </div>
    <div class="army" id="army">
      <!-- 장수(크게) -->
      <button class="foe-card general [target] [dead] [hit]" data-i="0">
        <span class="fc-intent i-atk|i-def|i-buff|i-debuff|i-mix|i-none">
          <span class="it-cubes">⬛2<small>×4</small></span><span class="it-tag">🛡8</span><span class="it-tag">📣</span>
        </span>
        <img class="fc-img" src="assets/cp/gen-banditLeader.webp">
        <span class="fc-name">산적 두령<small class="kind k-elite|k-boss">정예</small></span>
        <div class="bar"><div class="bar-fill" style="width:80%"></div><span class="bar-text">24/30</span><span class="blk">🛡4</span></div>
        <div class="sts"><button class="st bad" data-id="vuln">🎯<b>2</b></button></div>
      </button>
      <!-- 부대(작게, 2열 격자). data-n = 부대 수 2~4 -->
      <div class="units" data-n="3">
        <button class="foe-card unit [target] [dead] [hit]" data-i="1"> …같은 구조, img는 assets/cp/unit-yari.webp … </button>
      </div>
    </div>
  </div>
  <div class="tray" id="tray">                           <!-- 탑 아래 쟁반: 이번에 쏟아진 큐브가 한 줄로. 새로 떨어지는 건 .drop-in(위에서 툭 떨어지는 애니메이션) -->
    <small>쏟아짐</small><i class="cube c-r drop-in"></i><i class="cube c-k drop-in"></i>
  </div>
  <div class="me" id="me"> <img class="me-img"> <div class="bar me-bar">…</div> <div class="sts" id="me-sts"></div> </div>   <!-- 기존과 같음 -->
  <div class="cbar"> …기존과 같음(energy, pile-draw, pile-disc, btn-endturn)… </div>
  <div class="hand" id="hand"> …기존 카드… </div>
  <div class="fx" id="fx"></div>
</section>
```
- `.foe-card.target`: 지금 붉은 큐브가 칠 대상 — **붉은 조준 테두리**로 가장 눈에 띄게. `.dead`: 퇴각(흑백, 흐리게, 누를 수 없음 느낌). `.hit`: 맞을 때 흔들림.
- `.fc-intent`: 카드 위쪽에 겹쳐 붙는 의도 배지. `i-atk` 주홍, `i-def` 청록, `i-buff` 금, `i-debuff` 보라, `i-mix` 주홍+금. ⬛2×4 = 검은 큐브 2개, 떨어지면 1개당 4 피해.
- **큐브 `.cube`**: 나무 큐브처럼 보이는 작은 정육면체(약 14px, 쟁반·탑 아래는 16~18px). `c-r` 주홍, `c-R` 진홍+금 테두리(무거운), `c-b` 남청, `c-k` 먹색(밝은 테두리로 배경과 구분), `c-g` 회갈. 살짝 입체(위·옆 면 명암, 그림자).
- `.cube.falls`: 이번 차례 끝에 떨어질 큐브 — 금빛 윤곽이나 아래 화살표로 표시.
- `.drop-in`: 위에서 떨어져 튀는 애니메이션(0.3초). `.tower-box.shaking`: 0.4초 흔들림.

## 완료 기준 (클로드가 브라우저로 검수)
1. `cp-mock-v7.html`에 전투 화면(부대 2개 / 4개 두 경우, 대상 표시, 퇴각 부대 1, 손패 5장 중 1장 .sel)을 그리고 360×740·318×545 스크린샷.
2. 위 "지킬 것" 4·5 충족(측정 수치를 노트에 표로).
3. 실제 페이지 `http://localhost:8000/shogun/domain.html`에서 출진 → 첫 칸 눌러 전투 들어가 같은 확인(가능하면).
