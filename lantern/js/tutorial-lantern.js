// 등롱 잇기 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 손패·덱을 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 가운데에 3   ② 상대 5를 7로 덮기   ③ 4로 세 줄   ④ 상대가 6으로 막음 → 8로 덮어 네 줄 승리
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.LanternEngine || !window.LanternUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-lantern-v1';
  const UI = window.LanternUI, E = window.LanternEngine;
  const C = (q, r) => E.cellIndex(q, r);
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };

  // 덱은 pop()으로 뽑으므로 배열 끝이 먼저 나온다.
  const MY_HAND = [3, 7], MY_DRAWS = [4, 6, 8];
  const AI_HAND = [5, 2], AI_DRAWS = [6, 1];
  const AI_SCRIPT = [{ cell: C(1, 0), v: 5 }, { cell: C(-1, 0), v: 2 }, { cell: C(3, 0), v: 6 }];

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root')) return;
    const ctl = e.target.closest('button, select, input, a');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) return;
    e.stopPropagation();
    e.preventDefault();
  }

  function rest(used) {
    const all = [];
    for (let v = 1; v <= 9; v++) all.push(v, v);
    for (const u of used) all.splice(all.indexOf(u), 1);
    return all;
  }

  function practiceGame() {
    const g = new E.LanternGame({ seed: 12 });
    g.hands = [MY_HAND.slice(), AI_HAND.slice()];
    g.decks = [
      [...rest([...MY_HAND, ...MY_DRAWS]), ...MY_DRAWS.slice().reverse()],
      [...rest([...AI_HAND, ...AI_DRAWS]), ...AI_DRAWS.slice().reverse()],
    ];
    return g;
  }

  function setup() {
    let aiTurn = 0;
    UI.setAIOverride((g) => {
      const want = AI_SCRIPT[aiTurn];
      if (!want) return null;
      const m = g.legalMoves().find((x) => x.cell === want.cell && x.v === want.v);
      if (!m) return null;
      aiTurn++;
      return m;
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

  const top = (q, r) => game().board[C(q, r)];
  const mine = (q, r, v) => { const t = top(q, r); return !!t && t.p === 0 && (v === undefined || t.v === v); };
  const pickStep = (v, title, text, hint) => ({
    target: '#my-hand', mode: 'wait', title, text, hint,
    onEnter: () => setLock(['#my-hand .lcard']),
    waitFor: () => UI.getSel() === v && !UI.isBusy(),
    delay: 150,
  });
  const placeStep = (title, text, hint, done) => ({
    target: '#board', mode: 'wait', title, text, hint,
    onEnter: () => setLock(['#board .hex.can', '#board .hex.cover', '#my-hand .lcard']),
    waitFor: done,
  });

  const steps = [
    {
      title: '등롱 잇기, 어떤 게임일까요?',
      text: '<p>밤 호수에 <strong>등롱 카드</strong>를 띄워, 내 등롱 <strong>4개를 한 줄</strong>로 먼저 잇는 2인 게임이에요.</p>' +
            '<p>나는 <strong>주홍 등롱</strong>, 상대는 <strong>청록 등롱</strong>. 카드마다 밝기 <strong>1~9</strong>가 있고, 각자 1~9가 두 장씩 18장이에요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#my-side',
      title: '① 손패 2장과 남은 카드',
      text: '<p>아래쪽이 내 자리예요. 손에는 늘 <strong>카드 2장</strong>, 한 장을 내면 덱에서 한 장을 보충해요.</p>' +
            '<p>옆의 작은 표는 밝기별로 <strong>아직 안 낸 카드 수</strong>예요. 위쪽 상대 표도 보여서, 상대가 아직 어떤 밝기를 쥐고 있을지 읽을 수 있어요.</p>',
    },
    pickStep(3, '② 첫 등롱 띄우기', '<p>첫 등롱은 반드시 <strong>호수 한가운데</strong>에 놓아요. 밝기 <strong>3</strong> 카드를 골라 보세요.</p>', '<strong>3</strong> 카드를 누르세요.'),
    placeStep('가운데에 놓아요', '<p>빛나는 칸이 놓을 수 있는 곳이에요. 첫 수는 가운데 한 칸뿐이에요.</p>', '빛나는 <strong>가운데 칸</strong>을 누르세요.', () => mine(0, 0, 3)),
    {
      target: '#board',
      title: '상대도 띄웠어요',
      text: '<p>청록 등롱이 바로 옆에 <strong>밝기 5</strong>를 띄웠어요.</p>' +
            '<p>그다음부터는 <strong>이미 놓인 등롱 바로 옆 빈칸</strong>에 놓거나, 아래 방법처럼 <strong>덮을</strong> 수 있어요.</p>',
      delay: 900,
    },
    pickStep(7, '③ 더 밝은 빛으로 덮기', '<p>등롱이 있는 칸에도 놓을 수 있어요. 단, <strong>그 칸보다 더 밝은</strong> 카드여야 해요(같은 밝기는 안 돼요). 색은 상관없어요.</p><p>밝기 <strong>7</strong>을 골라 보세요.</p>', '<strong>7</strong> 카드를 누르세요.'),
    placeStep('상대 5를 덮어요', '<p><strong>점선 테두리</strong> 칸이 덮을 수 있는 칸이에요. 상대의 5를 7로 덮으면 그 칸은 이제 <strong>내 등롱</strong>이에요.</p>', '점선으로 빛나는 <strong>상대 5</strong>를 누르세요.', () => mine(1, 0, 7)),
    {
      target: '#board',
      title: '내 등롱 2개가 이어졌어요',
      text: '<p>가운데 3과 방금 덮은 7이 <strong>한 줄</strong>로 이어졌어요. 상대는 왼쪽 끝을 <strong>밝기 2</strong>로 막았어요.</p>' +
            '<p>줄은 육각판의 <strong>세 방향</strong>(가로, 두 대각선) 모두 인정돼요.</p>',
      delay: 900,
    },
    pickStep(4, '④ 세 줄 만들기', '<p>이번엔 오른쪽으로 늘려 봐요. 밝기 <strong>4</strong>를 고르세요.</p>', '<strong>4</strong> 카드를 누르세요.'),
    placeStep('오른쪽 빈칸에', '<p>내 7 바로 오른쪽 빈칸에 놓으면 <strong>세 개</strong>가 한 줄이에요.</p>', '7 <strong>오른쪽 빈칸</strong>을 누르세요.', () => mine(2, 0, 4)),
    {
      target: '#board',
      title: '상대가 막았어요',
      text: '<p>상대가 줄 끝을 <strong>밝기 6</strong>으로 막았어요. 하지만 끝난 게 아니에요!</p>' +
            '<p>막은 등롱도 <strong>더 밝은 카드</strong>로 덮어 버리면 다시 내 칸이 돼요. 그래서 <strong>높은 카드는 아껴 두는 것</strong>이 중요해요.</p>',
      delay: 900,
    },
    pickStep(8, '⑤ 덮어서 뚫기', '<p>방금 보충한 <strong>8</strong>을 고르세요. 6보다 밝으니 덮을 수 있어요.</p>', '<strong>8</strong> 카드를 누르세요.'),
    placeStep('네 개를 이어요', '<p>상대 6을 8로 덮으면 내 등롱 <strong>4개가 한 줄</strong>! 즉시 승리예요.</p>', '점선으로 빛나는 <strong>상대 6</strong>을 누르세요.', () => game().isOver && game().winner === 0),
    {
      target: '#board',
      title: '🏮 네 줄 완성, 승리!',
      text: '<p>금빛으로 반짝이는 네 칸이 <strong>승리한 줄</strong>이에요. 막힌 줄도 <strong>더 밝은 카드로 덮어</strong> 다시 열 수 있다는 것, 기억하세요.</p>',
      delay: 600,
    },
    {
      title: '⑥ 카드가 다 떨어지면',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>둘 곳이 없으면 <strong>차례를 건너뛰어요</strong>.</li>' +
            '<li>두 사람 모두 둘 수 없으면 끝: <strong>가장 긴 줄</strong> → <strong>내 칸 수</strong> → <strong>밝기 합</strong> 순으로 승자를 가려요.</li></ul>',
    },
    {
      title: '핵심 정리',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>첫 수는 가운데, 그다음은 <strong>옆 빈칸</strong> 또는 <strong>더 밝게 덮기</strong>.</li>' +
            '<li>세 방향 어느 쪽이든 <strong>4개 한 줄</strong>이면 승리.</li>' +
            '<li>높은 카드는 <strong>상대 줄 끊기·막힌 곳 뚫기</strong>용으로 아껴 두세요.</li>' +
            '<li>상대가 아직 안 낸 밝기를 표로 읽으세요.</li></ul>',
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
  window.lanternTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.LanternTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 등롱 잇기의 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
