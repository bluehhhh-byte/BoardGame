// 정원사의 시간 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 바위·조각 순서를 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 앞 3개 중 조각 고르기 ② 회전해서 놓기 ③ 뒤에 있는 사람이 둔다 ④ 쉬기 + 수확 ⑤ 새싹 화분 ⑥ 점수
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.GardenEngine || !window.GardenUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-garden-v1';
  const UI = window.GardenUI, E = window.GardenEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  // 링: 7(ㄴ자 4칸·꽃1) 0 8 11(상대가 삼) 21(꽃2·시간6) ...
  const RING_HEAD = [7, 0, 8, 11, 21, 3];
  const ROCKS = [2, 20, 37];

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
    const g = new E.GardenGame({ seed: 16 });
    g.rocks = ROCKS.slice();
    g.boards = [0, 1].map(() => { const b = Array(64).fill(null); for (const i of ROCKS) b[i] = E.ROCK; return b; });
    g.ring = RING_HEAD.concat(g.ring.filter((id) => !RING_HEAD.includes(id)));
    g.pos = 0;
    return g;
  }

  function setup() {
    const script = [{ type: 'buy', id: 11 }, { type: 'rest' }];
    let n = 0;
    UI.setAIOverride((g) => {
      const want = script[n];
      if (!want) return null;
      const ms = g.legalMoves();
      const m = want.type === 'rest' ? ms.find((x) => x.type === 'rest')
        : ms.find((x) => x.type === 'buy' && g.choices()[x.k].id === want.id);
      if (!m) return null;
      n++;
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

  const idle = () => game().current === 0 && !UI.isBusy();
  const anchorIs = (r, c) => { const a = UI.getAnchor(); return !!a && a[0] === r && a[1] === c; };
  const pickStep = (title, text) => ({
    target: '#ring', mode: 'wait', title, text, hint: '맨 왼쪽 조각을 누르세요.',
    onEnter: () => setLock(['#ring .piece[data-k="0"]']),
    waitFor: () => UI.getSelK() === 0, delay: 150,
  });
  const anchorStep = (i, title, text, hint) => ({
    target: '#garden', mode: 'wait', title, text, hint,
    onEnter: () => setLock([`#garden .cell[data-i="${i}"]`]),
    waitFor: () => anchorIs(Math.floor(i / 8), i % 8), delay: 150,
  });

  const steps = [
    {
      title: '정원사의 시간, 어떤 게임일까요?',
      text: '<p><strong>아침 정원</strong>(나)과 <strong>저녁 정원</strong>(상대)이 한 철 동안 정원을 가꿔요.</p>' +
            '<p>여러 모양의 <strong>화단 조각</strong>을 사서 내 8×8 정원을 채워요. 철이 끝나면 <strong>씨앗 − 빈칸×2</strong>가 큰 쪽이 이겨요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#track',
      title: '① 시간 트랙',
      text: '<p>위의 줄이 <strong>시간 트랙</strong>(0~40)이에요. 조각을 사면 그 조각의 <strong>시간</strong>만큼 말이 나아가요.</p>' +
            '<p>언제나 <strong>뒤에 있는 사람</strong>이 둬요. 그래서 한 사람이 여러 번 연달아 두기도 해요. 둘 다 40에 닿으면 끝!</p>',
    },
    pickStep('② 앞 3개 중에서', '<p>고를 수 있는 조각은 정원사 말 앞의 <strong>3개</strong>뿐이에요. 아래 숫자는 <strong>씨앗(값)·시간·꽃</strong>이에요.</p><p>맨 왼쪽 <strong>ㄴ자 조각</strong>(씨앗 4, 시간 2, 꽃 1)을 골라 보세요.</p>'),
    {
      target: '#rot-btn', mode: 'wait', title: '③ 돌려 보기',
      text: '<p>조각은 <strong>회전·뒤집기</strong>가 자유예요. <strong>↻ 회전</strong>을 한 번 눌러 보세요.</p>',
      hint: '<strong>↻ 회전</strong>을 누르세요.',
      onEnter: () => setLock(['#rot-btn']),
      waitFor: () => UI.getOrient() === 1, delay: 150,
    },
    anchorStep(40, '자리 고르기', '<p>정원 칸을 누르면 그 칸을 <strong>왼쪽 위</strong>로 미리보기가 나와요. 왼쪽 아래 구석을 노려 볼게요.</p>', '왼쪽 아래, <strong>빛나는 칸</strong>을 누르세요.'),
    {
      target: '#place-btn', mode: 'wait', title: '🌱 심기',
      text: '<p>초록 미리보기면 놓을 수 있어요(빨강이면 바위나 다른 조각과 겹친 것). <strong>🌱 심기</strong>!</p>',
      hint: '<strong>🌱 심기</strong>를 누르세요.',
      onEnter: () => setLock(['#place-btn']),
      waitFor: () => game().boards[0][40] === 7 && game().time[1] === 5 && idle(),
    },
    {
      target: '#track',
      title: '상대가 앞서 갔어요',
      text: () => '<p>나는 씨앗 4개를 내고 시간 2칸. 상대는 큰 조각을 사서 <strong>' + game().time[1] + '칸</strong>까지 갔어요.</p>' +
            '<p>내가 뒤에 있으니 <strong>또 내 차례</strong>예요. 그런데 씨앗이 <strong>' + game().seeds[0] + '개</strong>뿐이네요.</p>',
      delay: 400,
    },
    {
      target: '#rest-btn', mode: 'wait', title: '④ 쉬기',
      text: '<p><strong>⏳ 쉬기</strong>를 하면 상대 말 <strong>바로 앞 칸</strong>까지 가면서, 움직인 칸 수만큼 <strong>씨앗</strong>을 받아요.</p>',
      hint: '<strong>⏳ 쉬기</strong>를 누르세요.',
      onEnter: () => setLock(['#rest-btn']),
      waitFor: () => game().time[0] === 6 && game().time[1] === 7 && idle(),
    },
    {
      target: '#my-side',
      title: '수확!',
      text: () => '<p>4칸을 쉬어 씨앗 +4. 게다가 트랙의 <strong>꽃 표시 칸(5)</strong>을 지나며 <strong>수확</strong>: 내 정원의 <strong>꽃 수</strong>만큼 씨앗을 더 받았어요. 지금 씨앗 <strong>' + game().seeds[0] + '개</strong>.</p>' +
            '<p>꽃이 있는 조각을 일찍 사 둘수록 수확이 커져요.</p>',
      delay: 400,
    },
    pickStep('⑤ 새싹 화분 노리기', '<p>트랙의 <strong>새싹 칸</strong>(12)에 먼저 닿으면 <strong>1칸짜리 새싹 화분</strong>을 받아요. 맨 왼쪽 조각(시간 6)이면 딱 12에 닿아요. 골라 보세요.</p>'),
    anchorStep(45, '오른쪽 아래에', '<p>이번엔 회전 없이 오른쪽 아래에 놓아 볼게요.</p>', '오른쪽 아래, <strong>빛나는 칸</strong>을 누르세요.'),
    {
      target: '#place-btn', mode: 'wait', title: '심고 12칸으로',
      text: '<p><strong>🌱 심기</strong>를 누르면 시간 6칸을 가서 수확 칸(10)과 새싹 칸(12)을 지나요.</p>',
      hint: '<strong>🌱 심기</strong>를 누르세요.',
      onEnter: () => setLock(['#place-btn']),
      waitFor: () => game().pending[0] === 1 && idle(),
      delay: 1200,
    },
    {
      target: '#garden', mode: 'wait', title: '새싹 화분 놓기',
      text: '<p>새싹 화분은 <strong>아무 빈칸</strong>에나 놓을 수 있어요. 조각으로 메우기 어려운 <strong>외딴 빈칸</strong>에 쓰면 좋아요.</p>',
      hint: '정원의 <strong>빈칸 하나</strong>를 누르세요.',
      onEnter: () => setLock(['#garden .cell']),
      waitFor: () => game().pending[0] === 0 && game().boards[0].includes(E.PATCH),
    },
    {
      title: '⑥ 점수와 끝',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>둘 다 시간 40에 닿으면 끝. <strong>점수 = 씨앗 − 빈칸×2</strong>.</li>' +
            '<li>가로줄 <strong>3개</strong>를 먼저 가득 채우면 <strong>꽃길 보너스 +5</strong>(바위도 찬 칸).</li>' +
            '<li>점수가 같으면 <strong>먼저 40에 닿은</strong> 정원이 이겨요.</li>' +
            '<li>싸고 꽃 많은 조각은 일찍, 시간이 긴 조각은 상대 위치를 보며!</li></ul>',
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
  window.gardenTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.GardenTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 정원사의 시간 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
