// 가로등 골목 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 포석 색을 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 포석 색 ② 조각 놓기 ③ 돌리기·덩어리 ④ 상대 가로등도 밝힘 ⑤ 내 가로등 ⑥ 연달아 쉬면 끝
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.GaslightEngine || !window.GaslightUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-gaslight-v1';
  const UI = window.GaslightUI, E = window.GaslightEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  const COLORS = [0, 0, 2, 1, 1, 1, 0, 0, 2, 1, 1, 1, 0, 2, 2, 1, 2, 1, 0, 0, 2, 1, 1, 2, 0, 2, 2, 2, 1, 1, 2, 0, 0, 0, 1, 1];
  const AI_SCRIPT = { 1: { type: 'piece', piece: 4, ori: 1, at: 3 }, 3: { type: 'lamp', cell: 2 }, 5: { type: 'pass' } };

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
    const g = new E.GaslightGame({ seed: 21 });
    g.colors = COLORS.slice();
    return g;
  }

  function setup() {
    UI.setAIOverride((g) => AI_SCRIPT[g.turn] || null);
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
  const steps = [
    {
      title: '가로등 골목, 어떤 게임일까요?',
      text: '<p>나와 AI 건축가 <strong>앙리</strong>가 해 질 녘 골목에 번갈아 집을 짓고 <strong>가로등</strong>을 세워요.</p>' +
            '<p>집이 <strong>크게 이어질수록</strong>, 가로등 <strong>불빛을 받을수록</strong> 점수가 올라가요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#board',
      title: '포석 색',
      text: '<p>골목 포석은 <strong>주황(내 길)</strong>, <strong>파랑(앙리 길)</strong>, <strong>회색(누구나)</strong> 세 가지예요.</p>' +
            '<p>집은 <strong>내 색과 회색</strong> 빈 칸에만 지을 수 있어요. 회색 칸은 먼저 차지하는 사람 것!</p>',
    },
    {
      target: '#board', mode: 'wait', title: '① 집 짓기',
      text: '<p>아래 조각 줄에서 <strong>네모 조각</strong>을 고르고, 왼쪽 맨 위 칸을 누르면 미리 보여요. <strong>같은 칸을 한 번 더</strong> 누르면 지어요.</p>',
      hint: '<strong>네모 조각</strong> → 왼쪽 위 칸 두 번',
      onEnter: () => setLock(['#pieces .pc[data-k="8"]', '#board .cell[data-i="0"]']),
      waitFor: () => game().own[0] === 0 && game().turn >= 2 && idle(),
    },
    {
      target: '#pieces', mode: 'wait', title: '② 돌리고 이어 짓기',
      text: '<p>앙리는 파랑 길에 세로로 지었어요. 이번엔 <strong>일자 3칸</strong> 조각을 <strong>⟳ 돌리기</strong>로 세로로 세워, 네모 집 바로 아래(왼쪽 셋째 줄)에 이어 지어요.</p>' +
            '<p>조각은 <strong>⇋ 뒤집기</strong>도 할 수 있어요.</p>',
      hint: '<strong>일자 3칸</strong> → <strong>⟳</strong> → 왼쪽 셋째 줄 칸 두 번',
      onEnter: () => setLock(['#pieces .pc[data-k="2"]', '#rot-btn', '#board .cell[data-i="12"]']),
      waitFor: () => game().own[12] === 0 && game().turn >= 4 && idle(),
    },
    {
      target: '#my-side',
      title: '③ 덩어리 점수',
      text: '<p>네모(4칸)와 일자(3칸)가 맞닿아 <strong>7칸 덩어리</strong>가 됐어요. 상하좌우로 이어진 내 집 중 <strong>가장 큰 덩어리</strong>의 칸 수가 점수예요.</p>',
    },
    {
      target: '#board',
      title: '④ 가로등은 모두를 밝혀요',
      text: '<p>앙리가 우리 집 사이에 <strong>가로등</strong>을 세웠어요. 가로등과 맞닿은 집은 <strong>불빛 점수</strong>(그 조각의 칸 수)를 받아요.</p>' +
            '<p>가로등은 <strong>누구 집이든</strong> 밝혀요. 그래서 내 네모 집도 +4점!</p>',
    },
    {
      target: '#board', mode: 'wait', title: '⑤ 내 가로등',
      text: '<p>가로등은 각자 <strong>2개</strong>. 아무 빈 칸에나 세울 수 있어요. <strong>🏮 가로등</strong>을 누르고 일자 집 바로 오른쪽 칸에 세워 일자 집도 밝혀요.</p>',
      hint: '<strong>🏮 가로등</strong> → 일자 집 맨 위 칸의 오른쪽',
      onEnter: () => setLock(['#lamp-btn', '#board .cell[data-i="13"]']),
      waitFor: () => game().own[13] === 'L' && game().turn >= 6 && idle(),
    },
    {
      target: '#pass-btn', mode: 'wait', title: '⑥ 연달아 쉬면 끝',
      text: '<p>앙리가 <strong>쉬었어요</strong>. 할 게 없거나 지금 점수가 좋으면 쉴 수 있어요. 두 사람이 <strong>연달아 쉬면</strong> 게임이 끝나요.</p>' +
            '<p>지금 나는 14점, 앙리는 8점. <strong>쉬기</strong>로 끝내 볼까요?</p>',
      hint: '<strong>쉬기</strong>',
      onEnter: () => setLock(['#pass-btn']),
      waitFor: () => game().isOver && idle(),
    },
    {
      title: '이제 진짜 골목으로!',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>점수 = 가장 큰 <strong>덩어리</strong> + 가로등에 닿은 조각의 <strong>불빛</strong></li>' +
            '<li><strong>회색 칸</strong>을 먼저 차지해 상대 길을 끊어요</li>' +
            '<li>가로등은 상대 집도 밝히니 <strong>자리를 잘 골라요</strong></li>' +
            '<li>점수가 같으면 남은 조각 칸이 적은 쪽, 그것도 같으면 <strong>나중에 둔 앙리</strong>가 이겨요(먼저 두는 쪽이 유리해서)</li></ul>',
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
  window.gaslightTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.GaslightTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 가로등 골목 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
