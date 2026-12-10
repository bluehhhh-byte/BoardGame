# 쇼군 · 영지 원정(v6) 화면 디자인 지시서 — 안티그래비티 담당

영지 모드(`shogun/domain.html`)를 **덱빌딩 카드 로그라이크**로 통째로 바꾼다. 갈림길 지도를 골라 올라가며 적 장수와 1:1 카드 전투를 한다.
- 규칙 엔진: `shogun/js/campaign.js` (클로드, 완성) · 화면 코드: `shogun/js/campaign-ui.js` (클로드가 아래 **DOM 계약** 그대로 만든다)
- **안티그래비티가 맡는 것: `shogun/css/campaign.css` 한 파일(화면 꾸밈 전부) + 확인용 정적 시안 `shogun/_src/cp-mock.html`.**
- 그림은 코덱스가 `shogun/assets/cp/`에 만드는 중(지시서 `docs/briefs/shogun-campaign-art.md`). 아직 없을 수 있으니 그림이 없어도 깨지지 않게(배경색·테두리로 자리 유지).

## 지킬 것
1. **JS·HTML 파일은 고치지 않는다.** 클래스·id 이름은 아래 계약 그대로 쓴다. 새 클래스가 필요하면 만들지 말고 `_src/cp-ui-notes.md`에 제안으로 적는다.
2. git commit·push 하지 않는다(클로드가 검수 후 커밋).
3. 폰 기준 **360×740 한 화면**, 가로 스크롤 없음, 최대 너비 440px 가운데 정렬. 318×545(작은 폰)에서도 전투 화면의 손패·차례 끝 버튼이 화면 안에 있어야 한다(`100svh` 기준 flex 배치, 손패 높이는 줄어들 수 있음).
4. 누르는 것은 최소 40×40px. 카드 글자는 손패에서 최소 10px, 크게 볼 때 13px 이상.
5. 색: 기존 쇼군의 옻칠·금박·한지 결(`shogun/css/style.css`의 `--ink #f3e9d2, --gold #d8b25a, --lac #15110e` 계열)을 잇는다. 공격=주홍, 기술=청록, 비전=보라·금, 잡념=회색.
6. 정보 위계: 전투 중 가장 중요한 것은 ①적의 다음 행동(의도) ②내 HP·방어 ③기력 ④손패. 의도는 적 머리 위에 크게.
7. 애니메이션은 CSS만(아래 상태 클래스). `prefers-reduced-motion`이면 끈다.
8. 외부 글꼴은 Google Fonts만(`Gowun Batang` 이미 사용 중).

## DOM 계약 (campaign-ui.js가 만드는 구조 — 이대로 스타일)

```html
<body data-act="1|2|3">   <!-- 배경: assets/cp/act1.webp … (없으면 어두운 옻칠 그라데이션) -->
<main class="cp" id="app" data-screen="intro|map|combat">
  <header class="cp-hud">
    <a class="cp-ib" href="./" aria-label="쇼군으로">←</a>
    <div class="hud-hp" id="hud-hp"><i>❤</i><b>52</b><small>/70</small></div>
    <div class="hud-gold" id="hud-gold"><i>💰</i><b>99</b></div>
    <div class="hud-floor" id="hud-floor"><b>1막</b><small>3/12층</small></div>
    <button class="cp-ib hud-deck" id="btn-deck" aria-label="내 덱"><i>🂠</i><b>10</b></button>
  </header>
  <div class="relic-bar" id="relic-bar">      <!-- 가로 한 줄, 넘치면 가로 스크롤(이 줄만) -->
    <button class="relic-chip" data-id="charm"><img src="assets/cp/relic-charm.webp" alt="가문의 부적"></button>
  </div>

  <!-- 지도 화면 -->
  <section class="scr scr-map" id="scr-map">
    <div class="map-scroll" id="map-scroll">                 <!-- 세로 스크롤. 보스가 맨 위, 1층이 맨 아래 -->
      <div class="map-inner" id="map-inner" style="height:1100px">
        <svg class="map-lines" id="map-lines">                <!-- map-inner 전체를 덮음 -->
          <path class="ln" d="…"/>  <path class="ln done" d="…"/>  <path class="ln avail" d="…"/>
        </svg>
        <!-- 칸: left·top은 JS가 인라인으로 줌(가운데 기준이라 transform:translate(-50%,-50%) 필요) -->
        <button class="node n-fight|n-elite|n-event|n-shop|n-rest|n-chest|n-boss  avail|done|cur|past"
                style="left:37.5%;top:980px" data-y="0" data-x="1">
          <img src="assets/cp/node-fight.webp" alt=""><span class="node-lab">전투</span>
        </button>
      </div>
    </div>
    <p class="map-hint" id="map-hint">빛나는 칸을 눌러 나아가세요</p>
  </section>
  <!-- node 상태: avail=지금 갈 수 있음(반짝, 가장 눈에 띄게) / cur=지금 서 있는 칸 / done=지나온 칸 / past=못 가게 된 칸(흐리게) / 아무것도 없으면 앞으로 갈 칸(보통) -->
  <!-- n-boss는 다른 칸의 2배 크기 -->

  <!-- 전투 화면 -->
  <section class="scr scr-combat" id="scr-combat">
    <div class="foe" id="foe">                                  <!-- 상태: .hit(맞음 흔들림) .acting(행동 중 앞으로) .dead(쓰러짐) -->
      <div class="intent i-atk|i-def|i-buff|i-debuff|i-mix" id="intent">
        <span class="intent-ico">⚔</span><b>12×2</b><small>칼질</small>
      </div>
      <img class="foe-img" src="assets/cp/enemy-bandit.webp" alt="">
      <div class="foe-name">산적 졸개 <small class="kind k-elite|k-boss">정예</small></div>
      <div class="bar foe-bar"><div class="bar-fill" style="width:83%"></div><span class="bar-text">40/48</span><span class="blk">🛡6</span></div>
      <div class="sts" id="foe-sts"><button class="st bad" data-id="vuln">🎯<b>2</b></button><button class="st good" data-id="str">🔥<b>3</b></button></div>
    </div>
    <div class="me" id="me">                                    <!-- 상태: .hit .blocking(방어 얻음 반짝) -->
      <img class="me-img" src="assets/cp/hero.webp" alt="">
      <div class="bar me-bar"><div class="bar-fill" style="width:74%"></div><span class="bar-text">52/70</span><span class="blk">🛡8</span></div>
      <div class="sts" id="me-sts"></div>
    </div>
    <div class="cbar">
      <div class="energy" id="energy"><b>3</b><small>/3</small></div>   <!-- .empty 이면 0 -->
      <button class="pile pile-draw" id="pile-draw">뽑을 패 <b>5</b></button>
      <button class="pile pile-disc" id="pile-disc">버린 패 <b>0</b></button>
      <button class="btn hot" id="btn-endturn">차례 끝</button>             <!-- .pulse: 더 쓸 카드가 없을 때 -->
    </div>
    <div class="hand" id="hand" data-n="5">   <!-- 5~10장. 겹쳐 펼친 부채꼴/가로 배치. data-n으로 겹침 정도 조절 -->
      <!-- .card … (아래 카드 구조). 손패 카드에는 style="--i:0..n-1" 이 붙음 -->
    </div>
    <div class="fx" id="fx"></div>   <!-- 떠오르는 숫자: <span class="float dmg|block|heal|status" style="left:50%;top:30%">-12</span>, 0.9초 뒤 JS가 지움 -->
  </section>
</main>

<!-- 아래에서 올라오는 판(보상·상점·휴식·사건·덱 보기·시작·결과 모두 이 안) -->
<div class="cp-sheet" id="sheet" hidden>
  <div class="sheet-card">
    <button class="sheet-x" id="sheet-x" aria-label="닫기">✕</button>   <!-- 닫을 수 없는 판이면 hidden -->
    <div id="sheet-body"> … </div>
  </div>
</div>
<div class="toast" id="toast"></div>   <!-- .show 일 때 보임. 상태·가보 설명 한두 줄 -->
```

### 카드 (손패·보상·상점·덱 보기 공통)
```html
<button class="card t-atk|t-skill|t-power|t-junk  r-start|r-common|r-uncommon|r-rare|r-junk  [up] [off] [sel] [big] [mid]" data-i="0">
  <span class="c-cost">1</span>                 <!-- 쓸 수 없는 카드는 비어 있음 -->
  <span class="c-name">베기<em>+</em></span>     <!-- 강화 카드만 em 있음, .up 클래스도 붙음(이름 초록빛) -->
  <span class="c-type">공격 · 기세</span>        <!-- 종류 · 묶음 -->
  <span class="c-text">9 피해</span>             <!-- 한두 줄 효과. 손패에선 작게 -->
</button>
```
- `.off` 기력 부족 등으로 못 씀(흐리게, 비용 숫자 빨강). `.sel` 손패에서 한 번 누른 카드: **위로 크게 들려 효과가 다 보이고**, 한 번 더 누르면 쓴다. `.big` 보상·크게 보기(약 140×196). `.mid` 덕 보기·상점(약 96×134).
- 카드 바탕 그림: `assets/cp/card-atk.webp` 등(없으면 단색). 희귀도는 테두리 색(일반 회갈, 고급 청, 희귀 금).

### 판(sheet) 안의 조각
- `<h2 class="sh-title">` · `<p class="sh-sub">`
- 보상 목록: `<div class="sh-list">` 안에 `<button class="sh-row [done]"><img class="ico"><span class="lab">금 15</span><span class="val">받기</span></button>`
- 카드 고르기: `<div class="card-row">` 안에 `.card.big` 3~4장 (가로로, 좁으면 가로 스크롤)
- 가보: `<div class="relic-item"><img><b>이름</b><p>설명</p></div>`
- 상점: `<div class="shop-cards">`(3열) 안에 `<div class="shop-item [sold]">.card.mid + <span class="price [cant] [sale]">75</span></div>`, `<div class="shop-relics">` 안에 `<button class="shop-relic [sold]"><img><b>이름</b><span class="price">150</span></button>`, 그리고 `.sh-list`의 서비스(카드 없애기·치료)
- 덱 보기/고르기: `<div class="deck-grid">`(4열) 안에 `.card.mid`
- 사건: `<p class="ev-text">`, 선택지는 `.sh-list`의 `.sh-row` (`[disabled]` 이면 흐리게)
- 휴식: `.rest-opts` 안에 `<button class="rest-opt"><span class="big-ico">🔥</span><b>쉬기</b><small>HP 21 회복</small></button>` 두 개
- 버튼 줄: `<div class="sh-actions"><button class="btn">…</button><button class="btn hot">…</button></div>` (`.btn.ghost` 약한 버튼)
- 시작 화면(intro): `<div class="intro"><img class="intro-hero"><h1>영지 원정</h1><p>…</p><div class="diff-row"><button class="opt" aria-pressed="true">보통</button>…</div><p class="codex-line">도감 12/40</p></div>`
- 결과: `<div class="result win|lose"><div class="result-big">승리</div><div class="stat-grid"><div><b>36</b><small>오른 층</small></div>…</div><div class="unlock-box">새로 열림: …</div></div>`

## 완료 기준 (클로드가 브라우저로 검수함)
1. `shogun/_src/cp-mock.html`에 위 계약대로 **지도·전투(손패 5장, 1장 .sel)·보상·상점·결과** 화면을 정적으로 늘어놓고 `campaign.css`만 연결해 보여 준다. 360×740과 318×545에서 스크린샷을 찍어 `_src/cp-shots/`에 저장한다.
2. 전투 화면 한 화면에: 적 의도·적 HP·내 HP·기력·손패 5장·차례 끝 버튼이 스크롤 없이 다 보인다.
3. 가로 스크롤 0, 글자 겹침 0.
4. 끝나면 `shogun/_src/cp-ui-notes.md`에 설계 의도와 남은 문제를 적는다.
