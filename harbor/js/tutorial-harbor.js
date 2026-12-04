// 항구 상회 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 판·손을 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 타일 놓기(외톨이) ② 상회 설립 ③ 지분 사기 ④ 키우기·값 ⑤ 흡수·주주 보너스 ⑥ 안전한 상회 ⑦ 끝과 승리
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.HarborEngine || !window.HarborUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-harbor-v1';
  const UI = window.HarborUI, E = window.HarborEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  const Z = [0, 0, 0, 0, 0];
  // 차례(turn)별 AI 수: [놓기, 사기]
  const AI_SCRIPT = {
    1: [{ type: 'place', tile: 4 }, { type: 'buy', counts: Z }],
    2: [{ type: 'place', tile: 24 }, { type: 'buy', counts: Z }],
    4: [{ type: 'place', tile: 10 }, { type: 'buy', counts: [0, 0, 1, 0, 0] }],
    5: [{ type: 'place', tile: 26 }, { type: 'buy', counts: [0, 0, 0, 1, 0] }],
  };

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
    const g = new E.HarborGame({ seed: 22 });
    g.board = Array(E.CELLS).fill(null);
    const whale = [28, 37, 45, 46, 47, 48, 49, 50, 51]; // 고래 상회 9칸
    for (const i of whale) g.board[i] = 3;
    g.size = [0, 0, 0, whale.length, 0];
    g.hands = [[0, 1, 6, 7, 19], [4, 10, 40, 41, 42], [24, 26, 39, 43, 44]];
    g.deck = [30, 31, 32, 34, 35, 8, 17, 16, 15];
    g.money = [30, 30, 30];
    g.shares = [[0, 0, 0, 0, 0], [0, 0, 0, 2, 0], [0, 0, 0, 2, 0]];
    g.bank = [10, 10, 10, 6, 10];
    g.current = 0; g.phase = 'place'; g.turn = 0; g.stuck = 0; g.isOver = false; g.winners = [];
    return g;
  }

  function setup() {
    UI.setAIOverride((g) => { const s = AI_SCRIPT[g.turn]; return s ? s[g.phase === 'place' ? 0 : 1] : null; });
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
  const myTurnIdle = (turn) => game().turn >= turn && game().current === 0 && idle();
  const steps = [
    {
      title: '항구 상회, 어떤 게임일까요?',
      text: '<p>나와 AI 상인 <strong>로웰</strong>·<strong>세라</strong>가 부두 구획(타일)을 놓아 <strong>상회</strong>를 세우고 키워요.</p>' +
            '<p>상회 <strong>지분</strong>을 사 두었다가, 상회가 <strong>흡수</strong>될 때 보너스를 챙겨요. 끝에 <strong>돈이 가장 많은</strong> 사람이 이겨요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#hand', mode: 'wait', title: '① 타일 놓기',
      text: '<p>내 손에는 타일 5장이 있고, 타일마다 놓일 <strong>칸 이름</strong>(예 1A)이 적혀 있어요. 판에서 점선 칸이 내 타일 자리예요.</p>' +
            '<p><strong>1A</strong> 타일을 고르고 <strong>놓기</strong>를 누르세요. 옆에 아무것도 없으니 <strong>외톨이</strong>(상자)로 놓여요.</p>',
      hint: '<strong>1A</strong> → <strong>놓기</strong>',
      onEnter: () => setLock(['#hand .tile[data-t="0"]', '#board .cell[data-i="0"]', '#place-btn']),
      waitFor: () => game().board[0] === E.LOOSE && game().phase === 'buy' && idle(),
    },
    {
      target: '#nobuy-btn', mode: 'wait', title: '놓은 뒤엔 지분 사기',
      text: '<p>타일을 놓으면 <strong>지분 사기</strong> 차례예요. 지금은 아래쪽 <strong>고래</strong> 상회뿐이니 이번엔 <strong>안 사기</strong>로 넘어가요.</p>' +
            '<p>그다음 로웰·세라가 차례로 둬요.</p>',
      hint: '<strong>안 사기</strong>',
      onEnter: () => setLock(['#nobuy-btn']),
      waitFor: () => myTurnIdle(3),
    },
    {
      target: '#board', mode: 'wait', title: '② 상회 세우기',
      text: '<p>이번엔 <strong>2A</strong>를 외톨이 1A 바로 옆에 놓아요. 외톨이 옆에 놓으면 둘이 이어져 <strong>새 상회</strong>가 생겨요!</p>' +
            '<p>세울 상회로 <strong>닻</strong>을 고르세요. 세운 사람은 지분 <strong>1장을 공짜</strong>로 받아요.</p>',
      hint: '<strong>2A</strong> → <strong>놓기</strong> → <strong>닻</strong>',
      onEnter: () => setLock(['#hand .tile[data-t="1"]', '#board .cell[data-i="1"]', '#place-btn', '.found-opt[data-k="2"]']),
      waitFor: () => game().size[2] === 2 && game().phase === 'buy' && idle(),
    },
    {
      target: '#companies', mode: 'wait', title: '③ 지분 사기',
      text: '<p>상회 표에서 <strong>닻</strong>의 <strong>+</strong>를 두 번 눌러 지분 2장을 사요. 한 차례에 모두 합쳐 <strong>3장까지</strong> 살 수 있어요.</p>' +
            '<p>지분 값은 상회 <strong>크기 + 등급</strong>으로 정해져요. 지금 닻(2칸)은 3냥.</p>',
      hint: '닻 <strong>+</strong> 두 번 → <strong>사기</strong>',
      onEnter: () => setLock(['.co[data-k="2"] .plus', '.co[data-k="2"] .minus', '#buy-btn']),
      waitFor: () => myTurnIdle(6),
    },
    {
      target: '#companies',
      title: '④ 상회가 커지면 값이 올라요',
      text: '<p>로웰이 닻 옆에 타일을 놓아 닻이 <strong>3칸</strong>이 됐고, 지분 1장을 샀어요. 크기가 커지니 값도 <strong>4냥</strong>으로 올랐어요.</p>' +
            '<p>세라는 <strong>고래</strong> 지분을 샀어요. 닻 지분은 내가 <strong>3장(1위)</strong>, 로웰 1장(2위)이에요.</p>',
    },
    {
      target: '#board', mode: 'wait', title: '⑤ 흡수와 주주 보너스',
      text: '<p><strong>3C</strong>는 닻과 고래 사이 칸이에요. 여기에 놓으면 큰 <strong>고래</strong>가 작은 <strong>닻</strong>을 <strong>흡수</strong>해요.</p>' +
            '<p>사라지는 닻의 주주는 보너스를 받아요: <strong>1위 값×10</strong>, <strong>2위 값×5</strong>. 그리고 닻 지분은 전부 값에 팔려요.</p>',
      hint: '<strong>3C</strong> → <strong>놓기</strong>',
      onEnter: () => setLock(['#hand .tile[data-t="19"]', '#board .cell[data-i="19"]', '#place-btn']),
      waitFor: () => game().size[3] === 13 && game().phase === 'buy' && idle(),
    },
    {
      target: '#companies',
      title: '⑥ 안전한 상회',
      text: '<p>보너스 40냥 + 매각 12냥을 받았어요! 로웰은 2위 보너스 20냥.</p>' +
            '<p>고래는 이제 <strong>13칸</strong>. <strong>11칸 이상</strong>이면 <strong>안전</strong>해서 다시는 흡수되지 않아요. 안전한 상회 둘을 잇는 타일은 못 놓아요.</p>',
    },
    {
      target: '#companies', mode: 'wait', title: '⑦ 끝과 승리',
      text: '<p>상회가 25칸이 되거나 <strong>남은 상회가 모두 안전</strong>하면 이 차례 끝에 게임이 끝나요. 그때 상회마다 주주 보너스를 주고 지분을 다 팔아요.</p>' +
            '<p>세라가 고래 지분 3장으로 1위예요. 고래 <strong>3장</strong>을 사서 <strong>공동 1위</strong>가 되어 보너스를 나눠 받아요!</p>',
      hint: '고래 <strong>+</strong> 세 번 → <strong>사기</strong>',
      onEnter: () => setLock(['.co[data-k="3"] .plus', '.co[data-k="3"] .minus', '#buy-btn']),
      waitFor: () => game().isOver && idle(),
    },
    {
      title: '항구의 큰손!',
      text: '<p>끝 정산: 고래 1위 공동(나·세라)이 1·2위 보너스 120냥을 반씩 나누고, 모두 지분을 팔았어요. 내가 <strong>136냥</strong>으로 1위!</p>' +
            '<ul style="margin:0;padding-left:18px">' +
            '<li>내가 <strong>1·2위 주주</strong>인 상회를 흡수시키면 큰돈</li>' +
            '<li>등급 높은 상회(고래·닻·진주)는 지분이 비싸지만 보너스도 커요</li>' +
            '<li>지분이 많아도 끝까지 들고 있으면 1위 다툼이 치열해요</li>' +
            '<li>현금도 남겨 두세요 — 사기는 돈이 있어야 해요</li></ul>',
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
  window.harborTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.HarborTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 항구 상회 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
