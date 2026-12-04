// 선인장 선반 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 손패·선반·상인의 카드를 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 동시에 고르기·작은 수부터 ② 딱 +1 = 진주 ③ 5번째 카드 = 떠안음 ④ 너무 작은 카드 = 줄 고르기 ⑤ 점수
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.CactusEngine || !window.CactusUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-cactus-v1';
  const UI = window.CactusUI, E = window.CactusEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  const HANDS = [
    [5, 18, 19, 38, 2, 44, 58, 63, 68, 79],
    [12, 35, 25, 27, 3, 4, 6, 7, 8, 9],
    [33, 54, 26, 39, 13, 14, 15, 16, 17, 20],
    [52, 70, 72, 73, 74, 75, 76, 77, 78, 80],
  ];
  const ROWS = [[10], [30], [50]];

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
    const g = new E.CactusGame({ seed: 17 });
    g.hands = HANDS.map((h) => h.slice().sort((a, b) => a - b));
    g.rows = ROWS.map((r) => r.slice());
    const used = new Set([...HANDS.flat(), ...ROWS.flat()]);
    g.deck = Array.from({ length: 80 }, (_, i) => i + 1).filter((v) => !used.has(v));
    return g;
  }

  function setup() {
    UI.setAIOverride((g) => {
      if (g.phase !== 'pick' || g.round !== 0 || g.trick > 3) return null;
      const card = HANDS[g.current][g.trick];
      return g.hands[g.current].includes(card) ? { type: 'pick', card } : null;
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

  const idle = () => { const g = game(); return g.current === 0 && !UI.isBusy(); };
  const playStep = (card, trickAfter, title, text) => ({
    target: '#hand', mode: 'wait', title, text,
    hint: `<strong>${card}</strong> 화분을 누르고 <strong>🪴 내기</strong>`,
    onEnter: () => setLock([`#hand .card[data-c="${card}"]`, '#play-btn']),
    waitFor: () => (trickAfter === null ? game().phase === 'row' && idle() : game().trick === trickAfter && game().phase === 'pick' && idle()),
  });

  const steps = [
    {
      title: '선인장 선반, 어떤 게임일까요?',
      text: '<p>온실 시장에서 나와 상인 셋이 <strong>선인장 화분</strong>(1~80)을 선반에 올려요.</p>' +
            '<p>선반이 넘치면 그 줄의 화분을 떠안는데, 화분마다 <strong>가시</strong>가 있어요. 가시가 <strong>가장 적은 사람</strong>이 이겨요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#rows',
      title: '① 선반 세 줄',
      text: '<p>선반마다 화분이 <strong>오름차순</strong>으로 놓여요. 한 줄엔 <strong>4개까지</strong>. 카드 아래 숫자가 <strong>가시 수</strong>예요(55는 7개, 11·22처럼 같은 숫자 둘은 5개, 10의 배수 3개, 5의 배수 2개, 나머지 1개).</p>',
    },
    playStep(18, 1, '② 동시에 내기', '<p>모두 손패에서 한 장을 <strong>몰래 골라 동시에</strong> 내요. 그다음 <strong>작은 수부터</strong> 하나씩 놓아요.</p><p><strong>18</strong>을 내 보세요.</p>'),
    {
      target: '#rows',
      title: '가장 가까운 줄 끝에',
      text: '<p>카드는 <strong>끝 숫자가 내 카드보다 작은 줄 중 가장 가까운 줄</strong>에 붙어요.</p><p>상인의 12가 먼저 맨 위 줄(끝 10)에 붙고, 내 18이 그 뒤에 붙었어요.</p>',
      delay: 300,
    },
    playStep(19, 2, '③ 꼬리 잇기', '<p>맨 위 줄 끝이 <strong>18</strong>이에요. 딱 <strong>+1</strong>인 카드로 이으면 <strong>진주</strong>를 받아요(끝에 가시 −1).</p><p><strong>19</strong>를 내 보세요.</p>'),
    {
      target: '#my-side',
      title: '진주 +1',
      text: () => '<p>꼬리 잇기 성공! 내 점수 <strong>' + game().score(0) + '</strong>(진주는 점수에서 빼요).</p>' +
            '<p>이제 맨 위 줄과 맨 아래 줄이 <strong>4개로 꽉</strong> 찼어요(붉은 테두리). 다음에 그 줄에 붙는 카드는 큰일이에요!</p>',
      delay: 300,
    },
    playStep(38, 3, '④ 5번째 카드는 떠안기', '<p>꽉 찬 줄에 붙을 <strong>5번째 카드</strong>를 낸 사람은 그 줄 4장을 <strong>떠안고</strong>, 자기 카드가 새 줄의 첫 카드가 돼요.</p><p>나는 안전한 가운데 줄(끝 35)로 갈 <strong>38</strong>을 낼게요.</p>'),
    {
      target: '#opps',
      title: '상인들이 떠안았어요',
      text: () => '<p>꽉 찬 줄에 붙은 상인들이 줄을 떠안았어요. 상인 점수: <strong>' + [1, 2, 3].map((p) => game().score(p)).join(' / ') + '</strong>.</p>' +
            '<p>상대가 무엇을 낼지 모르니 <strong>꽉 찬 줄 근처 숫자</strong>는 위험해요.</p>',
      delay: 300,
    },
    playStep(5, null, '⑤ 너무 작은 카드', '<p>어느 줄 끝보다도 <strong>작은 카드</strong>를 내면 놓을 곳이 없어요. 그럼 <strong>아무 줄이나 골라</strong> 떠안고, 내 카드가 그 줄을 시작해요.</p><p><strong>5</strong>를 내 보세요.</p>'),
    {
      target: '#rows', mode: 'wait', title: '가시 적은 줄 고르기',
      text: '<p>떠안을 줄을 고를 땐 <strong>가시 합이 가장 적은 줄</strong>이 좋아요. 맨 아래 줄은 72 하나(가시 1)뿐이에요.</p>',
      hint: '맨 아래 <strong>선반</strong>을 누르세요.',
      onEnter: () => setLock(['#rows .shelf[data-r="2"]']),
      waitFor: () => game().trick === 4 && game().phase === 'pick' && idle(),
    },
    {
      title: '⑥ 점수와 끝',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>한 라운드는 <strong>10번</strong> 내기. 다시 섞어 <strong>3라운드</strong>를 해요.</li>' +
            '<li><strong>점수 = 떠안은 가시 − 진주</strong>. 가장 낮은 사람 승리.</li>' +
            '<li>너무 작은 카드는 일부러 써서 <strong>가시 적은 줄</strong>을 먼저 치우는 데도 써요.</li></ul>',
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
  window.cactusTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && (g.trick > 0 || g.round > 0);
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.CactusTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 선인장 선반 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
