// 장미전쟁 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 손패를 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① → Ⅱ 로 첫 장미   ② ↗ Ⅰ 로 이어 붙이기(2칸 = 4점)   ③ ↘ Ⅰ + 영웅으로 상대 장미 뒤집기(3칸 = 9점)   ④ 카드 뽑기
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.RoseEngine || !window.RoseUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-rose-king-v1';
  const UI = window.RoseUI, E = window.RoseEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  // 카드 id = 방향×3 + (칸 수 − 1). 방향 0↑ 1↗ 2→ 3↘ 4↓ 5↙ 6← 7↖
  const id = (dir, n) => dir * 3 + n - 1;
  const MY_HAND = [id(2, 2), id(1, 1), id(3, 1), id(0, 1), id(4, 3)];
  const AI_HAND = [id(6, 1), id(6, 2), id(4, 1), id(5, 1), id(7, 1)];
  const AI_SCRIPT = [id(6, 1), id(6, 2), id(4, 1)];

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
    const g = new E.RoseGame({ seed: 5 });
    const all = E.makeCards();
    const byId = (k) => all.find((c) => c.id === k);
    g.hands = [MY_HAND.map(byId), AI_HAND.map(byId)];
    const used = new Set([...MY_HAND, ...AI_HAND]);
    g.deck = g._shuffle(all.filter((c) => !used.has(c.id))); // 남은 14장
    g.discard = [];
    return g;
  }

  function setup() {
    let aiTurn = 0;
    UI.setAIOverride((g) => {
      const k = AI_SCRIPT[aiTurn];
      if (k === undefined) return null;
      const m = g.legalMoves().find((x) => x.type === 'play' && x.cardId === k);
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

  const myCard = (k) => `#my-hand .pcard[data-id="${k}"]`;
  const pickStep = (k, title, text, hint) => ({
    target: '#my-hand', mode: 'wait', title, text, hint,
    onEnter: () => setLock([myCard(k)]),
    waitFor: () => UI.getSel() === k && !UI.isBusy(),
    delay: 200,
  });
  const playStep = (title, text, hint, done) => ({
    target: '#play-btn', mode: 'wait', title, text, hint,
    onEnter: () => setLock(['#play-btn']),
    waitFor: done,
  });
  const stone = (r, c) => game().board[r][c];

  const steps = [
    {
      title: '장미전쟁, 어떤 게임일까요?',
      text: '<p>빨간 장미(나)와 흰 장미(상대)가 <strong>9×9 영토</strong>를 두고 다투는 2인 게임이에요.</p>' +
            '<p>카드를 내서 <strong>왕관</strong>을 움직이고, 왕관이 멈춘 칸에 <strong>내 장미</strong>를 심어요. 이어진 영토가 클수록 점수가 크게 올라요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#my-hand',
      title: '① 카드 읽는 법',
      text: '<p>카드마다 <strong>화살표(방향)</strong>와 <strong>숫자 Ⅰ·Ⅱ·Ⅲ(칸 수)</strong>가 있어요.</p>' +
            '<p>카드를 내면 왕관이 그 방향으로 <strong>정확히 그 칸 수만큼</strong> 움직여요. 덜 갈 수도, 판 밖으로 나갈 수도 없어요.</p>' +
            '<p>위쪽의 <strong>상대 카드도 모두 보여요</strong>. 상대가 다음에 어디로 갈 수 있는지 읽을 수 있어요.</p>',
    },
    pickStep(id(2, 2), '② 첫 장미 심기', '<p><strong>→ Ⅱ</strong> 카드를 골라 보세요. 왕관에서 오른쪽 두 칸이 <strong>초록으로 빛나요</strong>(지나가는 칸은 금색).</p>', '<strong>→ Ⅱ</strong> 카드를 누르세요.'),
    playStep('여기에 심어요', '<p>도착 칸은 <strong>비어 있어야</strong> 해요. 버튼을 누르면 그 칸에 내 장미를 심고 왕관이 그 위에 올라가요.</p>', '<strong>여기에 장미 심기</strong>를 누르세요.', () => stone(4, 6) === 0),
    {
      target: '.board-wrap',
      title: '상대도 심었어요',
      text: '<p>흰 장미가 <strong>← Ⅰ</strong>을 내서 내 장미 바로 왼쪽에 심었어요. 왕관은 마지막에 심은 칸에 있어요.</p>' +
            '<p>왕관은 <strong>둘이 같이 쓰는</strong> 말이에요. 내가 옮긴 자리에서 상대가 이어서 움직여요.</p>',
      delay: 900,
    },
    pickStep(id(1, 1), '③ 이어 붙이기', '<p><strong>↗ Ⅰ</strong>을 내면 내 첫 장미 <strong>바로 위</strong>에 심어져요. 변으로 맞닿은 장미는 하나의 영토예요.</p>', '<strong>↗ Ⅰ</strong> 카드를 누르세요.'),
    playStep('영토 점수 = 칸 수²', '<p>영토 점수는 <strong>칸 수 × 칸 수</strong>: 1칸 1점, 2칸 4점, 3칸 9점…</p>', '<strong>여기에 장미 심기</strong>를 누르세요.', () => stone(3, 6) === 0),
    pickStep(id(3, 1), '④ 영웅으로 빼앗기', '<p>상대가 왕관을 왼쪽으로 옮겼어요. <strong>↘ Ⅰ</strong>의 도착 칸에는 <strong>흰 장미</strong>가 있어요. 보라 테두리 카드는 <strong>영웅</strong>이 필요하다는 뜻이에요.</p>', '<strong>↘ Ⅰ</strong> 카드를 누르세요.'),
    playStep('⚔ 영웅 카드 사용', '<p><strong>영웅 카드</strong>(한 판에 4번)를 함께 쓰면 상대 장미를 <strong>뒤집어 내 것</strong>으로 만들어요.</p>', '<strong>⚔ 영웅으로 뒤집기</strong>를 누르세요.', () => stone(4, 5) === 0 && game().heroes[0] === 3),
    {
      target: '.board-wrap',
      title: '영토가 3칸이 됐어요',
      text: () => {
        const s = game().scores()[0];
        return '<p>뒤집은 장미가 내 두 장미와 이어져 <strong>3칸 영토 = 9점</strong>이 됐어요. 지금 내 점수 <strong>' + s.total + '점</strong>.</p>' +
               '<p>흩어진 1칸 여러 개보다 <strong>큰 덩어리 하나</strong>가 훨씬 강해요. 상대의 큰 영토를 끊는 데 영웅을 쓰는 것도 좋아요.</p>';
      },
      delay: 900,
    },
    {
      target: '.actions',
      mode: 'wait',
      title: '⑤ 카드 뽑기',
      text: '<p>카드를 다 쓰면 둘 곳이 줄어요. 손이 <strong>5장보다 적으면</strong> 내 차례에 카드를 한 장 뽑을 수 있어요(대신 장미는 못 심어요).</p>',
      hint: '<strong>카드 뽑기</strong>를 누르세요.',
      onEnter: () => setLock(['#draw-btn']),
      waitFor: () => game().hands[0].length >= 3,
    },
    {
      title: '⑥ 게임의 끝',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>장미 <strong>52개</strong>가 모두 놓이면 끝.</li>' +
            '<li>또는 두 사람 모두 <strong>5장을 들고도</strong> 낼 카드가 없으면 끝.</li>' +
            '<li>낼 수 있는 게 없으면 <strong>차례를 건너뛰고</strong> 상대가 계속 둬요.</li></ul>' +
            '<p>점수는 영토마다 <strong>칸 수의 제곱</strong>을 더해요. 대각선은 이어지지 않아요. 동점이면 가장 큰 영토, 그다음 장미 수로 가려요.</p>',
    },
    {
      title: '핵심 정리',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>카드 = <strong>방향 + 칸 수</strong>. 왕관을 옮기고 도착한 빈칸에 장미.</li>' +
            '<li><strong>이어 붙여</strong> 큰 영토를 만드세요(칸 수²).</li>' +
            '<li><strong>영웅 4번</strong>: 상대 장미를 뒤집어 빼앗기.</li>' +
            '<li>모든 카드가 공개돼요. <strong>상대가 왕관을 어디로 옮길 수 있는지</strong> 읽으세요.</li></ul>',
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
  window.roseTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.RoseTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 장미전쟁의 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
