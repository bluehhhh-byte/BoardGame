// 사막 대상 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 가운데 카드·손·덱을 정해 둔 연습 판의 첫 라운드를 실제 엔진/화면으로 진행한다.
//   ① 대상 보내기 ② 맞은편 금지 ③ 교차 ④ 짓기 ⑤ 찜하기 ⑥ 사기 ⑦ 모래폭풍·라운드 ⑧ 점수
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.DuneEngine || !window.DuneUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-dune-v1';
  const UI = window.DuneUI, E = window.DuneEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  const CENTER = [16, 39, 24, 2, 8, 33, 10, 26, 34]; // ci1 = 39(비쌈 → 찜), ci4 = 8(사기)
  const AI_PLACES = [6, 9, 8];

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root')) return;
    const ctl = e.target.closest('button, select, input, a');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) return;
    e.stopPropagation();
    e.preventDefault();
  }

  function practiceGame() {
    const g = new E.DuneGame({ seed: 20 });
    g.center = CENTER.slice();
    const used = new Set([...CENTER, 0]);
    g.deck = [...Array(40).keys()].filter((i) => !used.has(i)).reverse();
    g.hands = [[0], []];
    return g;
  }

  function setup() {
    UI.setAIOverride((g) => {
      if (g.round !== 0) return null;
      if (g.phase === 'place') { const a = AI_PLACES[g.placed[1]]; return a !== undefined && g.legalMoves().some((m) => m.a === a) ? { type: 'place', a } : null; }
      const ms = g.legalMoves();
      return ms.find((m) => m.act === 'buy') || ms.find((m) => m.act === 'skip') || ms.find((m) => m.card === null) || null;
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

  const idle = () => !UI.isBusy();
  const mineIdle = () => game().current === 0 && idle();
  const steps = [
    {
      title: '사막 대상, 어떤 게임일까요?',
      text: '<p>나와 AI 대상 <strong>사미라</strong>가 오아시스 시장 길목에 낙타 대상을 보내 물품을 모으고, 가운데 <strong>교역 카드</strong>를 사서 다섯 마을과 연을 맺어요.</p>' +
            '<p><strong>12라운드</strong> 뒤 점수가 높은 쪽이 이겨요.</p>' +
            '<span class="bgt-note">첫 라운드를 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#board',
      title: '시장 판',
      text: '<p>가장자리 <strong>행동 칸 12개</strong>(물품·금·뽑기·짓기)와 가운데 <strong>교역 카드 9장</strong>이 있어요.</p>' +
            '<p>왼쪽 위 소용돌이는 <strong>모래폭풍</strong>: 이번 라운드엔 그 칸을 못 써요.</p>',
    },
    {
      target: '#board', mode: 'wait', title: '① 대상 보내기',
      text: '<p>라운드마다 번갈아 대상을 <strong>3명씩</strong> 보내요. 먼저 위쪽 가운데 <strong>소금 1</strong> 칸에 보내 보세요.</p>',
      hint: '위쪽 <strong>소금 1</strong> 칸',
      onEnter: () => setLock(['#board .act[data-a="1"]']),
      waitFor: () => game().caravans[1] === 0 && game().placed[1] >= 1 && mineIdle(),
    },
    {
      target: '#board', mode: 'wait', title: '② 맞은편은 못 가요',
      text: '<p>사미라가 아래쪽 <strong>향료·대추</strong> 칸에 갔어요. 상대 대상의 <strong>맞은편</strong>(같은 열의 위쪽 향료 칸)에는 대상을 보낼 수 없어요(빗금 표시).</p>' +
            '<p>이번엔 오른쪽 <strong>대추·소금</strong> 칸에 보내요.</p>',
      hint: '오른쪽 가운데 <strong>대추·소금</strong> 칸',
      onEnter: () => setLock(['#board .act[data-a="4"]']),
      waitFor: () => game().caravans[4] === 0 && game().placed[1] >= 2 && mineIdle(),
    },
    {
      target: '#board', mode: 'wait', title: '③ 교차 = 가운데 카드',
      text: '<p>내 <strong>세로줄</strong>(위 소금)과 <strong>가로줄</strong>(오른쪽 대추·소금)이 만나는 가운데 카드에 <strong>주황 테두리</strong>가 생겼죠? 라운드 끝에 그 카드를 얻을 수 있어요.</p>' +
            '<p>마지막 대상은 왼쪽 위 <strong>짓기</strong> 칸으로! 교차가 하나 더 생겨요.</p>',
      hint: '왼쪽 위 <strong>짓기</strong> 칸',
      onEnter: () => setLock(['#board .act[data-a="11"]']),
      waitFor: () => game().phase === 'build' && mineIdle(),
    },
    {
      target: '#hand', mode: 'wait', title: '④ 짓기',
      text: '<p>대상이 다 놓이면 칸마다 행동을 해요. 물품을 받은 뒤 <strong>짓기</strong> 칸 차례! 손에 있는 카드를 값을 내고 내 앞에 지어요.</p>' +
            '<p>모자란 물품은 <strong>금</strong>으로 대신 낼 수 있어요.</p>',
      hint: '손 카드 → <strong>⛺ 짓기</strong>',
      onEnter: () => setLock(['#hand .hc[data-id="0"]', '#build-btn']),
      waitFor: () => game().table[0].includes(0) && game().phase === 'claim' && mineIdle(),
    },
    {
      target: '#choice', mode: 'wait', title: '⑤ 찜하기',
      text: '<p>이제 교차한 카드를 하나씩 정해요. 빛나는 카드는 <strong>4점</strong>짜리지만 지금은 물품이 모자라요.</p>' +
            '<p><strong>📜 찜하기</strong>로 손에 넣어 두면 나중에 짓기 칸에서 지을 수 있어요(손은 3장까지).</p>',
      hint: '<strong>📜 찜하기</strong>',
      onEnter: () => setLock(['#hold-btn']),
      waitFor: () => game().hands[0].includes(39) && mineIdle(),
    },
    {
      target: '#choice', mode: 'wait', title: '⑥ 사기',
      text: '<p>이 카드는 값을 낼 수 있어요(✓ 표시). <strong>🪙 사기</strong>로 바로 내 앞에 놓아요.</p>',
      hint: '<strong>🪙 사기</strong>',
      onEnter: () => setLock(['#buy-btn']),
      waitFor: () => game().round === 1 && idle(),
    },
    {
      target: '#board',
      title: '⑦ 모래폭풍과 라운드',
      text: '<p>사미라도 행동하고 카드를 가져간 뒤 라운드가 끝났어요. 빈 가운데 칸은 덱에서 채워져요.</p>' +
            '<p><strong>모래폭풍</strong>은 라운드마다 시계 방향으로 한 칸씩 옮겨 가고, 한 바퀴(12라운드)를 돌면 게임이 끝나요. 선은 번갈아 잡아요.</p>',
      delay: 300,
    },
    {
      title: '⑧ 점수 계산',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>지은 카드의 <strong>점수</strong> 합</li>' +
            '<li>다섯 마을을 한 장씩 모으면 <strong>세트당 +4</strong></li>' +
            '<li>남은 <strong>금 2개당 +1</strong></li>' +
            '<li>찜만 한 카드는 0점 — 꼭 지으세요!</li></ul>',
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
  window.duneTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && (g.round > 0 || g.placed[0] + g.placed[1] > 0);
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.DuneTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '첫 라운드를 직접 해 보며 사막 대상 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
