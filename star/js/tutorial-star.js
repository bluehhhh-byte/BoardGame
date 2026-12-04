// 별빛 공방 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 광맥·시장·손을 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 한 줄 채굴(중력·보충) ② 설계도 건설 → 영구 할인 ③ 할인으로 싸게 짓기(왕관) ④ 예약 + 별가루 ⑤ 승리 조건
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.StarforgeEngine || !window.StarforgeUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-star-v1';
  const UI = window.StarforgeUI, E = window.StarforgeEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  // 카드 15 = Ⅰ·D·홍옥(청옥 3 → 별 1), 카드 8 = Ⅰ·B·황옥(자수정 2 + 홍옥 1 → 왕관 1)
  const CARD_FIRST = 15, CARD_CHEAP = 8;
  const LINE = [12, 13, 14];

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root')) return;
    const ctl = e.target.closest('button, select, input, a');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) return;
    e.stopPropagation();
    e.preventDefault();
  }

  function putMarket(g, id) {
    const t = E.CARDS[id].tier, row = g.market[t];
    if (row.includes(id)) return;
    const k = row.findIndex((x) => x !== CARD_FIRST && x !== CARD_CHEAP);
    const d = g.decks[t].indexOf(id);
    g.decks[t][d] = row[k];
    row[k] = id;
  }
  function practiceGame() {
    const g = new E.StarGame({ seed: 15 });
    // 광맥 + 주머니를 한 덩어리로 보고, 정해 둔 칸만 다시 배치
    const pool = g.grid.concat(g.bag);
    const take = (v) => pool.splice(pool.indexOf(v), 1)[0];
    const fixed = { 12: take(1), 13: take(1), 14: take(1), 1: take(5) };
    take(4); take(4); // 연습용으로 자수정 2개를 미리 쥔다
    g.crystals[0] = [0, 0, 0, 0, 2, 0];
    // 남은 칸은 별가루 없이 채운다(별가루는 1번 칸 하나만 보이게)
    const plain = pool.filter((v) => v !== 5), dust = pool.filter((v) => v === 5);
    for (let i = 0; i < 16; i++) g.grid[i] = i in fixed ? fixed[i] : plain.shift();
    g.bag = dust.concat(plain); // 별가루는 주머니 바닥(늦게 나옴)
    putMarket(g, CARD_FIRST);
    putMarket(g, CARD_CHEAP);
    return g;
  }

  function setup() {
    UI.setAIOverride((g) => {
      // 상대는 오른쪽 세로줄에서 결정 1개만 캔다(시장은 건드리지 않음)
      const ms = g.legalMoves().filter((m) => m.type === 'take' && m.cells.length === 1);
      return ms.find((m) => m.cells[0] % 4 === 3) || ms[ms.length - 1] || null;
    });
    UI.startPractice(practiceGame());
    setLock([]);
    document.addEventListener('click', onClickCapture, true);
  }

  function teardown() {
    document.removeEventListener('click', onClickCapture, true);
    UI.setAIOverride(null);
    setLock([]);
  }

  const myTurnAgain = (n) => { const g = game(); return g.turn >= n && g.current === 0 && !UI.isBusy(); };

  const steps = [
    {
      title: '별빛 공방, 어떤 게임일까요?',
      text: '<p>별이 떨어진 산에서 <strong>새벽 공방</strong>(나)과 <strong>황혼 공방</strong>(상대)이 겨뤄요.</p>' +
            '<p>광맥에서 <strong>결정</strong>을 캐고, 결정으로 <strong>설계도</strong>를 지어 <strong>별 15개</strong> 또는 <strong>왕관 5개</strong>를 먼저 모으면 승리!</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#grid',
      title: '① 광맥에서 채굴',
      text: '<p>차례마다 <strong>가로나 세로 한 줄로 이어진 1~3칸</strong>의 결정을 가져와요. 반짝이는 <strong>별가루</strong> 칸은 캘 수 없어요.</p>' +
            '<p>맨 아래 줄 왼쪽의 <strong>청옥 3칸</strong>을 차례로 누르고 <strong>⛏ 채굴</strong>을 누르세요.</p>',
      hint: '맨 아래 줄 왼쪽 <strong>청옥 3칸</strong> → <strong>채굴</strong>',
      mode: 'wait',
      onEnter: () => setLock([...LINE.map((i) => `#grid .cell[data-i="${i}"]`), '#take-btn', '#cancel-btn']),
      waitFor: () => myTurnAgain(2),
    },
    {
      target: '#grid',
      title: '결정이 떨어지고 채워져요',
      text: '<p>캔 자리 위의 결정들이 <strong>아래로 떨어지고</strong>, 맨 위 빈칸은 주머니에서 새로 채워져요.</p>' +
            '<p>상대도 결정 하나를 캤어요. 손에는 결정을 <strong>10개까지</strong>만 쥘 수 있어요.</p>',
      delay: 400,
    },
    {
      target: '#market',
      title: '② 설계도 짓기',
      text: '<p>시장의 설계도 아래 작은 보석이 <strong>비용</strong>이에요. 짓기 쉬운 카드는 테두리가 빛나요.</p>' +
            '<p>방금 캔 <strong>청옥 3개</strong>로 <strong>홍옥 설계도(별 1)</strong>를 지어 보세요. 카드를 누르고 <strong>🔨 건설</strong>!</p>',
      hint: '빛나는 <strong>홍옥 설계도</strong> → <strong>건설</strong>',
      mode: 'wait',
      onEnter: () => setLock([`#market .card[data-id="${CARD_FIRST}"]`, '#build-btn', '#cancel-btn']),
      waitFor: () => game().built[0].includes(CARD_FIRST) && myTurnAgain(4),
    },
    {
      target: '#my-bonus',
      title: '영구 할인이 생겼어요',
      text: '<p>별 <strong>1개</strong>를 얻었고, 지은 설계도의 색(<strong>홍옥</strong>) 할인이 <strong>1</strong> 생겼어요.</p>' +
            '<p>앞으로 비용의 홍옥이 <strong>1개씩 줄어요</strong>. 설계도를 지을수록 공방이 점점 싸게 일해요.</p>',
      delay: 400,
    },
    {
      target: '#market',
      title: '③ 할인으로 싸게 짓기',
      text: '<p><strong>황옥 설계도(왕관 1)</strong>는 자수정 2 + 홍옥 1이 필요하지만, 홍옥은 할인돼서 <strong>자수정 2개</strong>면 돼요.</p>' +
            '<p>연습이라 자수정 2개를 미리 쥐여 드렸어요. 지어 보세요!</p>',
      hint: '빛나는 <strong>황옥 설계도</strong> → <strong>건설</strong>',
      mode: 'wait',
      onEnter: () => setLock([`#market .card[data-id="${CARD_CHEAP}"]`, '#build-btn', '#cancel-btn']),
      waitFor: () => game().built[0].includes(CARD_CHEAP) && myTurnAgain(6),
    },
    {
      target: '#market',
      title: '④ 예약 + 별가루',
      text: '<p>당장 못 짓는 설계도는 <strong>예약</strong>해 둘 수 있어요(최대 3장). 예약하면 광맥의 <strong>별가루</strong> 1개도 함께 가져와요.</p>' +
            '<p>별가루는 <strong>어떤 색으로든</strong> 낼 수 있는 만능 결정! 맨 위 줄 <strong>큰 설계도</strong> 하나를 골라 <strong>📜 예약</strong>하세요.</p>',
      hint: '맨 위 줄 설계도 → <strong>예약</strong>',
      mode: 'wait',
      onEnter: () => setLock(['#market .mrow.t2 .card', '#reserve-btn', '#cancel-btn']),
      waitFor: () => game().reserved[0].length === 1 && myTurnAgain(8),
    },
    {
      target: '#my-res',
      title: '내 예약칸',
      text: () => '<p>예약한 설계도는 여기 남아 <strong>나만</strong> 지을 수 있어요. 손의 별가루: <strong>' + game().crystals[0][5] + '개</strong>.</p>' +
            '<p>카드의 <strong>⟳</strong>는 지으면 <strong>한 번 더</strong>, <strong>✋</strong>는 상대 결정 1개를 <strong>훔치는</strong> 능력이에요.</p>',
      delay: 400,
    },
    {
      title: '⑤ 이기는 법',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li><strong>별 15개</strong> 또는 <strong>왕관 5개</strong>를 먼저 모으면 즉시 승리.</li>' +
            '<li>둘 다 쉬거나 120차례가 지나면 별 → 왕관 → 지은 설계도 수로 판정.</li>' +
            '<li>후공(황혼 공방)은 <strong>별가루 1개</strong>를 들고 시작해요.</li>' +
            '<li>싼 설계도로 <strong>할인</strong>을 먼저 쌓고, 비싼 Ⅲ단계로 별을 몰아 받으세요.</li></ul>',
      nextLabel: '진짜 게임 시작',
    },
  ];

  steps.forEach((s) => {
    if (typeof s.waitFor !== 'function') return;
    const inner = s.waitFor;
    s.waitFor = (api) => { const done = inner(api); if (done) setLock([]); return done; };
  });

  const tutorial = window.BGTutorial.create({
    storageKey: STORAGE_KEY,
    steps,
    onStart: setup,
    onExit: () => { teardown(); UI.showStart(); },
  });
  window.starTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.StarforgeTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 별빛 공방의 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
