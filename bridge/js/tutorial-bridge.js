// 구름다리 마을 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 판·손·덱을 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 다리 놓기 ② 장악(상대 다리 끊김·연쇄) ③ 가져오기 ④ 장악 마을은 막힘 ⑤ 끊기 ⑥ 구름봉 ⑦ 점수 계산
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.BridgeEngine || !window.BridgeUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-bridge-v1';
  const UI = window.BridgeUI, E = window.BridgeEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };

  function aiScript(g) {
    if (g.turn === 1) return g.bridge[6] === null ? { type: 'build', link: 6, card: 5 } : { type: 'end', take: 'deck' };
    if (g.turn === 3) return { type: 'end', take: 0 };
    return null;
  }

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root')) return;
    const ctl = e.target.closest('button, select, input, a, .link');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) return;
    e.stopPropagation();
    e.preventDefault();
  }

  function practiceGame() {
    const g = new E.BridgeGame({ seed: 23 });
    g.hands = [[0, 3, 4, 7], [2, 5, 6]];
    g.market = [7, 2, 6];
    g.deck = [1, 5, 6];
    g.discard = [];
    g.bridge = Array(14).fill(null);
    g.bridge[0] = 0; g.bridge[4] = 0;               // 솔봉–매봉, 매봉–구름봉 (내 다리)
    g.bridge[2] = 1; g.bridge[9] = 1; g.bridge[12] = 1; // 솔봉–운봉, 운봉–범봉, 별봉–꽃봉 (도담)
    g.ctrl = Array(8).fill(null); g.ctrl[1] = 0; g.ctrl[3] = 1;
    g.scores = [0, 0]; g.scoring = 0; g.current = 0; g.phase = 'play'; g.turn = 0; g.isOver = false; g.winner = null;
    return g;
  }

  function setup() {
    UI.setAIOverride(aiScript);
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
      title: '구름다리 마을, 어떤 게임일까요?',
      text: '<p>구름 위 산마을 8곳 사이에 나(<strong>주황 줄</strong>)와 산지기 <strong>도담</strong>(<strong>파랑 줄</strong>)이 출렁다리를 놓아요.</p>' +
            '<p>마을에 닿은 다리의 <strong>절반보다 많이</strong> 놓으면 그 마을을 <strong>장악</strong>! 장악한 마을 값이 점수가 돼요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#board', mode: 'wait', title: '① 다리 놓기',
      text: '<p>마을 카드 1장을 내면 <strong>그 마을에 닿은 빈 자리</strong>에 다리를 놓아요.</p>' +
            '<p>손의 <strong>구름봉</strong> 카드를 고르고, 빛나는 자리 중 <strong>학봉–구름봉</strong>(오른쪽 위로 가는 줄)을 누르세요.</p>',
      hint: '<strong>구름봉</strong> 카드 → 학봉–구름봉 자리',
      onEnter: () => setLock(['#hand .card[data-c="4"]', '#board .link[data-l="5"]']),
      waitFor: () => game().bridge[5] === 0 && idle(),
    },
    {
      target: '#board', mode: 'wait', title: '② 장악하기',
      text: '<p><strong>솔봉</strong>(왼쪽 위)에 닿은 자리는 3곳. 이미 솔봉–매봉에 내 다리가 있으니 하나만 더 놓으면 <strong>3곳 중 2곳</strong>, 장악이에요!</p>' +
            '<p><strong>솔봉</strong> 카드로 <strong>솔봉–구름봉</strong>에 다리를 놓으세요.</p>',
      hint: '<strong>솔봉</strong> 카드 → 솔봉–구름봉 자리',
      onEnter: () => setLock(['#hand .card[data-c="0"]', '#board .link[data-l="3"]']),
      waitFor: () => game().ctrl[0] === 0 && idle(),
    },
    {
      target: '#board',
      title: '장악하면 상대 다리가 끊겨요',
      text: '<p>솔봉을 장악하자 솔봉에 닿은 <strong>도담의 다리</strong>(솔봉–운봉)가 끊겼어요.</p>' +
            '<p>그 바람에 도담은 <strong>운봉</strong>의 과반을 잃어 운봉 장악도 풀렸어요. 이렇게 <strong>연쇄</strong>가 일어나요!</p>',
    },
    {
      target: '#market', mode: 'wait', title: '③ 가져오면 차례 끝',
      text: '<p>다리는 한 차례에 몇 개든 놓을 수 있어요. 다 했으면 <strong>시장 카드</strong>나 <strong>덱</strong>에서 1장을 가져와 차례를 끝내요. 손은 <strong>5장까지</strong>.</p>' +
            '<p>시장의 <strong>꽃봉</strong> 카드를 가져오세요.</p>',
      hint: '시장의 <strong>꽃봉</strong> 카드',
      onEnter: () => setLock(['#market .card[data-i="0"]']),
      waitFor: () => game().turn >= 2 && game().current === 0 && idle(),
    },
    {
      target: '#board',
      title: '④ 상대가 장악한 마을',
      text: '<p>도담이 <strong>별봉</strong>(오른쪽)을 장악했어요. 상대가 장악한 마을에 닿은 빈 자리엔 <strong>다리를 놓을 수 없어요</strong>.</p>' +
            '<p>대신 상대 다리를 <strong>끊어</strong> 장악을 풀 수 있어요.</p>',
    },
    {
      target: '#board', mode: 'wait', title: '⑤ 다리 끊기',
      text: '<p>상대 다리 한쪽 끝 마을의 카드 <strong>2장</strong>을 내면 그 다리를 끊어요.</p>' +
            '<p>내 손엔 <strong>꽃봉</strong>이 2장! 꽃봉 카드를 고르고 붉게 빛나는 <strong>별봉–꽃봉</strong> 다리를 누르세요.</p>',
      hint: '<strong>꽃봉</strong> 카드 → 붉은 별봉–꽃봉 다리',
      onEnter: () => setLock(['#hand .card[data-c="7"]', '#board .link[data-l="12"]']),
      waitFor: () => game().bridge[12] === null && idle(),
    },
    {
      target: '#board', mode: 'wait', title: '⑥ 가운데 구름봉',
      text: '<p>별봉 장악이 풀렸어요. 이제 <strong>구름봉</strong>! 자리 7곳 중 <strong>4곳</strong>이 있어야 장악이지만 값이 <strong>3점</strong>이에요.</p>' +
            '<p>이미 3곳에 내 다리가 있어요. <strong>운봉</strong> 카드로 <strong>운봉–구름봉</strong>에 놓으세요.</p>',
      hint: '<strong>운봉</strong> 카드 → 운봉–구름봉 자리',
      onEnter: () => setLock(['#hand .card[data-c="3"]', '#board .link[data-l="7"]']),
      waitFor: () => game().ctrl[4] === 0 && idle(),
    },
    {
      target: '#market', mode: 'wait', title: '⑦ 덱이 비면 점수',
      text: '<p>덱이 마지막 1장이에요. 덱이 비는 순간 <strong>점수 계산</strong>! 장악한 마을 값만큼 점수를 받아요.</p>' +
            '<p><strong>덱</strong>을 눌러 마지막 카드를 가져오세요.</p>',
      hint: '<strong>덱</strong>',
      onEnter: () => setLock(['#deck-btn']),
      waitFor: () => game().scoring >= 1 && game().current === 0 && idle(),
    },
    {
      title: '이제 진짜 구름다리로!',
      text: '<p>1번째 점수: 솔봉 1 + 매봉 1 + 구름봉 3 = <strong>5점</strong>! 버린 카드는 섞여 새 덱이 돼요.</p>' +
            '<ul style="margin:0;padding-left:18px">' +
            '<li>점수 계산은 3번: <strong>×1, ×2, ×3</strong> — 마지막이 가장 커요</li>' +
            '<li>덱이 얼마 남았는지 보고 <strong>점수 직전</strong>에 장악을 지키거나 끊어요</li>' +
            '<li>같은 카드 <strong>2장</strong>은 끊기용으로 아껴 두면 든든해요</li>' +
            '<li>나중에 두는 <strong>도담</strong>은 바깥 자리에 다리 1개를 놓고 시작해요(먼저 두는 쪽이 유리해서)</li>' +
            '<li>점수가 같으면 마지막 장악 값, 그것도 같으면 <strong>도담</strong> 승리</li></ul>',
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
  window.bridgeTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.BridgeTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 구름다리 마을 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
