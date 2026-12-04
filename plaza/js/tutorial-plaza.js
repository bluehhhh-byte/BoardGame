// 모자이크 광장 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 판·손패·덱을 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 카드 = 두 칸 ② 분수와 다섯 줄 무늬 ③ 바꾸기 ④ 균열 ⑤ 바람·보석 2점 ⑥ 3점 승리
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.PlazaEngine || !window.PlazaUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-plaza-v1';
  const UI = window.PlazaUI, E = window.PlazaEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };

  // 고정 판 기준: 칸 4 = 산호 2(무늬 7), 칸 37·55 = 하늘 4(무늬 3), 칸 52 = 무늬 5, 칸 14 = 무늬 8
  const FIRST = E.BOARD[4], DEAD = 3, AI_A = E.BOARD[52], AI_B = E.BOARD[14];
  const MY_HAND = [FIRST, DEAD, 20, 26, E.WILD, E.CRACK];
  const AI_HAND = [AI_A, AI_B, 10, 13, 16, 21];
  const DECK = [4, 9, 11, 24, 29, 27, 19, 22]; // pop 순: 22(나) 19(마르코) 27(바꾸기) 29(나) 24(마르코)
  const AI_SCRIPT = { 1: { type: 'place', card: AI_A, cell: 52 }, 3: { type: 'place', card: AI_B, cell: 14 } };
  const COLOR_NAME = ['하늘', '산호', '올리브', '호박', '자수정'];
  const nameOf = (d) => `${COLOR_NAME[Math.floor(d / 6)]} ${(d % 6) + 1}`;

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
    const g = new E.PlazaGame({ seed: 19 });
    g.cells = Array(64).fill(null);
    for (const i of [1, 2, 3, 24, 25, 26, 27]) g.cells[i] = 0;
    for (const i of [49, 50, 51, 37, 55]) g.cells[i] = 1;
    g.hands = [MY_HAND.slice().sort((a, b) => a - b), AI_HAND.slice().sort((a, b) => a - b)];
    g.deck = DECK.slice();
    g.discard = [];
    g.current = 0; g.turn = 0; g.swapped = false; g.passes = 0;
    g.patterns = [[], []]; g.score = [0, 0]; g.isOver = false; g.winner = null;
    return g;
  }

  function setup() {
    UI.setAIOverride((g) => {
      const want = AI_SCRIPT[g.turn];
      if (!want) return null;
      return g.legalMoves().some((m) => m.type === want.type && m.card === want.card && m.cell === want.cell) ? want : null;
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
  const steps = [
    {
      title: '모자이크 광장, 어떤 게임일까요?',
      text: '<p>나와 AI 장인 <strong>마르코</strong>가 광장에 타일 돌을 놓아 <strong>다섯 줄 무늬</strong>를 만들어요. <strong>3점</strong>을 먼저 내면 승리!</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#board',
      title: '8×8 광장',
      text: '<p>칸마다 <strong>색과 숫자</strong> 무늬가 있고, 같은 무늬가 광장에 <strong>두 칸씩</strong> 있어요.</p>' +
            '<p>네 모서리는 <strong>분수</strong>(누구의 돌로도 쳐요), 가운데 금테 4칸은 <strong>보석 칸</strong>이에요.</p>',
    },
    {
      target: '#board', mode: 'wait', title: '① 카드 = 두 칸',
      text: `<p>카드를 내면 그 무늬가 그려진 두 칸 중 한 곳에 돌을 놓아요. <strong>${nameOf(FIRST)}</strong> 카드를 고르고, 맨 윗줄의 빛나는 칸에 놓아 보세요.</p>`,
      hint: `<strong>${nameOf(FIRST)}</strong> 카드 → 맨 윗줄 빛나는 칸`,
      onEnter: () => setLock([`#hand .card[data-c="${FIRST}"]`, '#board .cell[data-i="4"]']),
      waitFor: () => game().cells[4] === 0,
    },
    {
      target: '#board',
      title: '② 분수 + 다섯 줄 = 무늬!',
      text: '<p>모서리 분수와 내 돌 4개가 한 줄로 이어져 <strong>무늬 완성, 1점</strong>!</p>' +
            '<p>가로·세로·대각선 모두 돼요. 무늬에 든 돌은 <strong>잠겨서</strong> 깨지지 않아요.</p>',
      delay: 400,
    },
    {
      target: '#hand', mode: 'wait', title: '③ 쓸모없는 카드 바꾸기',
      text: `<p>마르코가 아래쪽에 돌 4개를 이었어요! 그 전에 손을 볼까요. <strong>${nameOf(DEAD)}</strong> 카드는 두 칸이 이미 다 찼어요.</p>` +
            '<p>이런 카드는 차례마다 한 번 <strong>버리고 새로 뽑을</strong> 수 있어요. 바꿔도 내 차례는 계속돼요.</p>',
      hint: `<strong>${nameOf(DEAD)}</strong>(흐린 카드) → <strong>↻ 카드 바꾸기</strong>`,
      onEnter: () => setLock([`#hand .card[data-c="${DEAD}"]`, '#swap-btn']),
      waitFor: () => game().turn === 2 && !game().hands[0].includes(DEAD) && idle(),
    },
    {
      target: '#board', mode: 'wait', title: '④ 균열로 막기',
      text: '<p>마르코가 맨 아랫줄 근처에 <strong>4개</strong>를 이었어요. 한 칸만 더 놓으면 무늬예요!</p>' +
            '<p><strong>균열</strong> 카드는 잠기지 않은 상대 돌 하나를 깨요. 가운데 돌을 깨서 줄을 끊어요.</p>',
      hint: '<strong>균열</strong> → 빨간 테두리 돌 중 <strong>세 번째</strong> 돌',
      onEnter: () => setLock([`#hand .card[data-c="${E.CRACK}"]`, '#board .cell[data-i="51"]']),
      waitFor: () => game().cells[51] === null,
    },
    {
      target: '#hand',
      title: '바람 카드',
      text: '<p><strong>바람</strong>은 분수가 아닌 <strong>아무 빈 칸</strong>에나 놓을 수 있는 귀한 카드예요. 무늬를 마무리하거나 막을 때 아껴 쓰세요.</p>',
    },
    {
      target: '#board', mode: 'wait', title: '⑤ 보석 무늬는 2점',
      text: '<p>가운데 줄에 내 돌 4개가 있고, 끝 칸은 <strong>보석 칸</strong>이에요. 보석 칸이 든 무늬는 <strong>2점</strong>!</p>' +
            '<p><strong>바람</strong>으로 그 칸을 채워 1 + 2 = <strong>3점</strong>을 만들어요.</p>',
      hint: '<strong>바람</strong> → 가운데 줄 보석 칸',
      onEnter: () => setLock([`#hand .card[data-c="${E.WILD}"]`, '#board .cell[data-i="28"]']),
      waitFor: () => game().isOver && idle(),
    },
    {
      title: '⑥ 3점이면 승리!',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>무늬 1점, 보석 칸이 든 무늬 2점. <strong>3점</strong> 먼저 내면 승리.</li>' +
            '<li>새 무늬는 내 다른 무늬와 <strong>1칸까지만</strong> 겹칠 수 있어요.</li>' +
            '<li>카드가 다 떨어지면 점수 → 돌 수로 승부를 가려요.</li>' +
            '<li>가운데 보석 칸을 두고 다투는 게 핵심!</li></ul>',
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
  window.plazaTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.PlazaTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 모자이크 광장 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
