// 물빛 정원 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 시드 2 판으로 정해 둔 수순을 실제 엔진/화면으로 진행한다.
//   ① 오른쪽 잉어를 세 칸 ② 색 연쇄로 상대 잉어가 움직임 ③ 지정 잉어로 가면 위험 → 물결로 다른 잉어 한 칸
//   ④ 상대가 끝줄을 비움 → 물결로 옮긴 잉어가 지정되어 대각선으로 끝줄 도착 승리
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.KoiEngine || !window.KoiUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-koi-v1';
  const UI = window.KoiUI, E = window.KoiEngine;
  const COLOR_NAMES = ['홍', '주황', '노랑', '초록', '하늘', '남', '보라'];
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  const cellSel = (r, c) => `#board .cell[data-r="${r}"][data-c="${c}"]`;
  const AI_SCRIPT = [{ piece: 5, r: 2, c: 5 }, { piece: 1, r: 1, c: 1 }];

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root')) return;
    const ctl = e.target.closest('button, select, input, a');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) return;
    e.stopPropagation();
    e.preventDefault();
  }

  function setup() {
    let aiTurn = 0;
    UI.setAIOverride((g) => {
      const want = AI_SCRIPT[aiTurn];
      if (!want) return null;
      const m = g.legalMoves().find((x) => x.piece === want.piece && x.r === want.r && x.c === want.c && !x.ripple);
      if (!m) return null;
      aiTurn++;
      return m;
    });
    UI.startPractice(new E.KoiGame({ seed: 2 }));
    setLock([]);
    document.addEventListener('click', onClickCapture, true);
  }

  function teardown() {
    document.removeEventListener('click', onClickCapture, true);
    UI.setAIOverride(null);
    setLock([]);
  }

  const koi = (p, i) => game().pieces[p][i];
  const colorOf = (r, c) => COLOR_NAMES[game().colors[r][c]];
  const pickStep = (r, c, i, title, text, hint) => ({
    target: '#board', mode: 'wait', title, text, hint,
    onEnter: () => setLock([cellSel(r, c)]),
    waitFor: () => UI.getSel() === i && !UI.isBusy(),
    delay: 150,
  });
  const moveStep = (r, c, title, text, hint, done) => ({
    target: '#board', mode: 'wait', title, text, hint,
    onEnter: () => setLock([cellSel(r, c)]),
    waitFor: done,
  });

  const steps = [
    {
      title: '물빛 정원, 어떤 게임일까요?',
      text: '<p>일곱 빛깔 연못에서 <strong>금빛 잉어</strong>(나, 아래)와 <strong>먹빛 잉어</strong>(상대, 위)가 겨뤄요.</p>' +
            '<p>내 잉어 하나를 <strong>건너편 끝줄</strong>(맨 위 줄)에 먼저 닿게 하면 승리!</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#board',
      title: '① 연못과 잉어',
      text: '<p>칸마다 <strong>7색</strong> 중 하나이고, 가로·세로 줄마다 같은 색은 한 번씩이에요. 색약이어도 구분되게 칸 구석에 <strong>기호</strong>가 있어요.</p>' +
            '<p>잉어 등의 <strong>작은 점</strong>이 그 잉어의 색이에요. 양쪽 모두 7색 잉어가 한 마리씩 있어요.</p>' +
            '<p><strong>연꽃</strong> 칸은 지나갈 수는 있지만 멈출 수 없어요.</p>',
    },
    pickStep(6, 6, 6, '② 앞으로만 헤엄쳐요', '<p>잉어는 <strong>앞쪽</strong>으로 곧게, 또는 <strong>앞 대각선</strong>으로 원하는 만큼 가요. 다른 잉어를 뛰어넘을 수는 없어요.</p><p>첫 수는 아무 잉어나 고를 수 있어요. 빛나는 칸의 잉어를 눌러 보세요.</p>', '오른쪽 끝 <strong>잉어</strong>를 누르세요.'),
    moveStep(3, 6, '세 칸 앞으로', '<p>점이 찍힌 칸이 갈 수 있는 곳이에요. <strong>세 칸</strong> 곧장 올라가 볼게요.</p>', '빛나는 <strong>세 칸 위</strong> 칸을 누르세요.', () => koi(0, 6).r === 3 && !UI.isBusy()),
    {
      target: '#board',
      title: '③ 멈춘 칸의 색 = 상대가 움직일 잉어',
      text: () => '<p>내 잉어가 <strong>' + colorOf(3, 6) + '</strong> 칸에 멈췄어요. 그래서 상대는 반드시 <strong>' + colorOf(3, 6) + ' 잉어</strong>를 움직여야 했어요.</p>' +
            '<p>상대 잉어는 <strong>' + colorOf(2, 5) + '</strong> 칸에 멈췄죠. 이제 <strong>' + colorOf(2, 5) + '색 내 잉어</strong>를 움직일 차례예요. <strong>빛나는 테두리</strong>가 그 잉어예요.</p>' +
            '<p>내가 멈출 칸의 색을 고르는 게 곧 <strong>상대가 둘 잉어를 고르는 것</strong>이에요.</p>',
      delay: 1200,
    },
    {
      target: '#board',
      title: '그런데 위험해요!',
      text: '<p>지정된 잉어가 갈 수 있는 칸에 멈추면, 그 칸 색의 상대 잉어가 <strong>곧장 내 끝줄까지</strong> 내려올 수 있어요. 상대에게 승리를 넘겨주는 셈이죠.</p>' +
            '<p>이럴 때 쓰는 게 <strong>물결</strong>이에요.</p>',
    },
    {
      target: '#ripple-btn', mode: 'wait',
      title: '④ 물결',
      text: '<p><strong>물결</strong>을 쓰면 지정 잉어 대신 <strong>내 아무 잉어</strong>나 <strong>앞으로 한 칸</strong> 움직여요(끝줄로는 못 가요).</p>' +
            '<p>선(금빛)은 한 판에 <strong>1번</strong>, 후(먹빛)는 <strong>2번</strong> 쓸 수 있어요.</p>',
      hint: '<strong>〰 물결 사용</strong>을 누르세요.',
      onEnter: () => setLock(['#ripple-btn']),
      waitFor: () => UI.isRipple(),
    },
    pickStep(6, 0, 0, '다른 잉어를 골라요', '<p>왼쪽 끝 잉어를 한 칸 옮기면, 상대에게 <strong>안전한 색</strong>을 넘겨줄 수 있어요.</p>', '왼쪽 끝 <strong>잉어</strong>를 누르세요.'),
    moveStep(5, 0, '한 칸 앞으로', '<p>바로 앞 칸으로 가요.</p>', '<strong>바로 앞 칸</strong>을 누르세요.', () => koi(0, 0).r === 5 && !UI.isBusy()),
    {
      target: '#board',
      title: '상대가 길을 열었어요',
      text: () => '<p>상대 잉어가 <strong>' + colorOf(1, 1) + '</strong> 칸에 멈췄어요. 그래서 방금 물결로 옮긴 <strong>' + colorOf(5, 0) + ' 잉어</strong>가 지정됐어요.</p>' +
            '<p>그리고 처음에 상대 잉어가 비켜 간 자리 덕분에, 이 잉어 앞 <strong>대각선</strong>이 끝줄까지 비어 있어요!</p>',
      delay: 1200,
    },
    pickStep(5, 0, 0, '⑤ 끝줄을 노려요', '<p>빛나는 지정 잉어를 고르세요.</p>', '빛나는 <strong>지정 잉어</strong>를 누르세요.'),
    moveStep(0, 5, '대각선으로 끝줄까지!', '<p>맨 위 <strong>끝줄 빈칸</strong>까지 대각선으로 한 번에 헤엄쳐요.</p>', '맨 위 <strong>끝줄 칸</strong>을 누르세요.', () => game().isOver && game().winner === 0),
    {
      target: '#board',
      title: '🐟 끝줄 도착, 승리!',
      text: '<p>내 잉어가 건너편 끝줄에 닿아 <strong>즉시 승리</strong>했어요.</p>' +
            '<p>반대로 내 잉어가 비켜 가면 <strong>내 끝줄에도 빈칸</strong>이 생겨 상대에게 길을 열어 줄 수 있어요. 조심!</p>',
      delay: 900,
    },
    {
      title: '⑥ 막힘과 교착',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>지정 잉어가 <strong>앞이 막혀</strong> 못 움직이면(물결도 안 쓰면) 제자리에 머물러요.</li>' +
            '<li>그러면 그 잉어가 <strong>서 있는 칸의 색</strong>이 상대가 움직일 잉어가 돼요.</li>' +
            '<li>막힘이 <strong>두 번 연달아</strong> 일어나면, 마지막으로 <strong>실제로 움직인 쪽이 져요</strong>(교착을 만든 책임).</li></ul>',
    },
    {
      title: '핵심 정리',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>잉어는 <strong>앞·앞 대각선</strong>으로만, 뛰어넘기 없이.</li>' +
            '<li><strong>멈춘 칸의 색</strong> = 상대가 움직일 잉어. 위험한 색을 넘기지 마세요.</li>' +
            '<li><strong>물결</strong>(선 1번·후 2번): 아무 잉어나 앞으로 한 칸, 넘겨줄 색을 바꾸는 비장의 수.</li>' +
            '<li>판의 색 배치와 연꽃은 <strong>판마다 달라요</strong>.</li></ul>',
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
  window.koiTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.pieces[0].some((k) => k.r !== 6);
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.KoiTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 물빛 정원의 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
