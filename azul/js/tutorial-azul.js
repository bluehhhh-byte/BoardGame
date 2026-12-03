// 아줄 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 공장 2개만 채운 짧은 연습 라운드를 실제 엔진/화면으로 진행한다.
//   ① 공장에서 파랑 2개 → 2번 줄 완성 (나머지는 가운데로)
//   ② 가운데에서 노랑 → 1번 줄 완성 + 시작 마커(바닥 −1)
//   ③ 가운데에서 흰색 → 5번 줄(미완성은 다음 라운드로 남음) → 라운드 끝, 벽 타일링 점수
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.AzulEngine || !window.AzulUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-azul-v1';
  const UI = window.AzulUI, E = window.AzulEngine;
  const game = () => UI.getGame();
  const me = () => game().players[0];
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };

  // 연습 상대가 둘 수(차례 순서대로)
  const AI_SCRIPT = [
    { source: 1, color: 3, line: 2 },          // 공장 2의 검정 3개 → 3번 줄
    { source: 'center', color: 2, line: 0 },   // 가운데 빨강 1개 → 1번 줄
  ];

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root')) return;
    const ctl = e.target.closest('button, select, input, a, [role="button"]');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) return;
    e.stopPropagation();
    e.preventDefault();
  }

  function practiceGame() {
    const g = new E.AzulGame({ players: 2, seed: 11, startPlayer: 0 });
    // 공장 2개만 쓰는 짧은 라운드: 나머지 타일은 뚜껑으로 보내 총 개수는 그대로 둔다
    for (const f of g.factories) { g.lid.push(...f); f.length = 0; }
    const take = (color) => { const i = g.bag.indexOf(color); if (i >= 0) g.bag.splice(i, 1); else g.lid.splice(g.lid.indexOf(color), 1); return color; };
    g.factories[0].push(take(0), take(0), take(1), take(2));
    g.factories[1].push(take(3), take(3), take(3), take(4));
    return g;
  }

  function setup() {
    let aiTurn = 0;
    UI.setAIOverride((g) => {
      const m = AI_SCRIPT[aiTurn];
      if (!m) return null;
      const ok = g.legalMoves().some((x) => x.source === m.source && x.color === m.color && x.line === m.line);
      if (!ok) return null;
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

  const steps = [
    {
      title: '아줄, 어떤 게임일까요?',
      text: '<p>포르투갈 궁전의 벽을 <strong>타일로 꾸미는</strong> 게임이에요.</p>' +
            '<p>가운데에서 타일을 가져와 <strong>내 판의 줄을 채우고</strong>, 라운드가 끝나면 다 찬 줄의 타일이 <strong>벽</strong>으로 옮겨지며 점수를 얻어요.</p>' +
            '<span class="bgt-note">짧은 연습 라운드 하나만 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '.market',
      title: '① 공장과 가운데',
      text: '<p>동그란 접시가 <strong>공장</strong>이에요. 라운드마다 공장마다 타일 4개가 놓여요.</p>' +
            '<p>아래 점선 칸은 <strong>가운데</strong>예요. 공장에서 남은 타일이 이리로 모여요. 하얀 <strong>1</strong> 조각은 <strong>시작 마커</strong>예요.</p>' +
            '<span class="bgt-note">연습이라 공장 2개만 채웠어요.</span>',
    },
    {
      target: '.me',
      title: '② 내 판',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>왼쪽 <strong>계단 줄</strong>: 1칸~5칸. 한 줄에는 <strong>한 색만</strong> 놓여요.</li>' +
            '<li>오른쪽 <strong>벽</strong>: 흐리게 보이는 색 자리에 타일이 붙어요.</li>' +
            '<li>아래 <strong>바닥</strong>: 놓을 곳이 없어 떨어진 타일. 숫자만큼 <strong>감점</strong>이에요.</li></ul>',
    },
    {
      target: '.market',
      mode: 'wait',
      title: '③ 한 색을 몽땅 가져와요',
      text: '<p>첫 번째 공장의 <strong>파란 타일</strong>을 누르면 그 공장의 <strong>파랑 2개를 모두</strong> 집어요.</p>',
      hint: '첫 번째 공장의 <strong>파란 타일</strong>을 누르세요.',
      onEnter: () => setLock(['.factory[data-source="0"] .tile.c0']),
      waitFor: () => { const s = UI.getSel(); return !!s && s.source === 0 && s.color === 0; },
      delay: 200,
    },
    {
      target: '.me',
      mode: 'wait',
      title: '2칸짜리 줄에 놓기',
      text: '<p>놓을 수 있는 줄이 <strong>노란 테두리</strong>로 보여요. 파랑 2개는 <strong>위에서 두 번째 줄(2칸)</strong>에 놓으면 딱 맞게 다 차요.</p>',
      hint: '<strong>위에서 두 번째 줄</strong>을 누르세요.',
      onEnter: () => setLock(['#lines .line:nth-child(2)']),
      waitFor: () => me().lines[1].count === 2,
    },
    {
      target: '.market',
      title: '남은 타일은 가운데로',
      text: '<p>공장에 있던 <strong>노랑·빨강</strong>은 가운데로 밀려났어요.</p>' +
            '<p>상대도 방금 두 번째 공장에서 검정을 가져가서, 흰색 1개가 가운데로 왔어요.</p>' +
            '<p><strong>내가 남긴 타일을 상대가 가져갈 수 있다</strong>는 걸 늘 생각하세요.</p>',
      delay: 900,
    },
    {
      target: '.market',
      mode: 'wait',
      title: '④ 가운데에서 가져오기',
      text: '<p>이번엔 가운데의 <strong>노랑</strong>을 집어요. 그 라운드에 <strong>가운데에서 처음 가져간 사람</strong>은 시작 마커도 같이 받아요.</p>',
      hint: '가운데의 <strong>노란 타일</strong>을 누르세요.',
      onEnter: () => setLock(['#center .tile.c1']),
      waitFor: () => { const s = UI.getSel(); return !!s && s.source === 'center' && s.color === 1; },
      delay: 200,
    },
    {
      target: '.me',
      mode: 'wait',
      title: '1칸짜리 줄에 놓기',
      text: '<p>노랑 1개를 <strong>맨 위 줄(1칸)</strong>에 놓아요.</p>',
      hint: '<strong>맨 위 줄</strong>을 누르세요.',
      onEnter: () => setLock(['#lines .line:nth-child(1)']),
      waitFor: () => me().lines[0].count === 1,
    },
    {
      target: '#floor',
      title: '시작 마커는 바닥으로 (−1)',
      text: '<p>시작 마커가 <strong>바닥 첫 칸</strong>에 놓였어요. 라운드가 끝나면 <strong>−1점</strong>이에요.</p>' +
            '<p>대신 다음 라운드에 <strong>먼저 시작</strong>해요. 줄이 넘쳐 떨어진 타일도 여기로 와요(−1, −1, −2, −2, −2, −3, −3).</p>',
    },
    {
      target: '.market',
      mode: 'wait',
      title: '⑤ 마지막 타일',
      text: '<p>가운데에 남은 <strong>흰색</strong>을 집어요. 타일이 모두 사라지면 라운드가 끝나요.</p>',
      hint: '가운데의 <strong>흰 타일</strong>을 누르세요.',
      onEnter: () => setLock(['#center .tile.c4']),
      waitFor: () => { const s = UI.getSel(); return !!s && s.source === 'center' && s.color === 4; },
      delay: 200,
    },
    {
      target: '.me',
      mode: 'wait',
      title: '다 못 채운 줄은 남아요',
      text: '<p><strong>맨 아래 줄(5칸)</strong>에 놓아 봐요. 1칸만 차지만 괜찮아요. 다 못 찬 줄은 <strong>다음 라운드까지 그대로</strong> 남아요.</p>',
      hint: '<strong>맨 아래 줄</strong>을 누르세요.',
      onEnter: () => setLock(['#lines .line:nth-child(5)']),
      waitFor: () => game().round >= 2 && !UI.isBusy() && document.getElementById('toast').hidden,
      delay: 300,
    },
    {
      target: '.me',
      title: '⑥ 벽 타일링 점수',
      text: () => '<p>다 찬 줄의 타일 1개가 <strong>벽의 같은 색 자리</strong>로 옮겨졌어요.</p>' +
            '<ul style="margin:0;padding-left:18px">' +
            '<li>맨 위 노랑: 혼자 떨어져 있어 <strong>1점</strong></li>' +
            '<li>두 번째 줄 파랑: 바로 위 노랑과 <strong>세로로 이어져 2점</strong></li>' +
            '<li>시작 마커: <strong>−1점</strong></li></ul>' +
            '<p>지금 내 점수 <strong>' + me().score + '점</strong>. 가로·세로로 <strong>길게 이어질수록</strong> 크게 얻어요.</p>',
    },
    {
      title: '⑦ 게임의 끝과 보너스',
      text: '<p>누군가 벽의 <strong>가로 한 줄 5칸</strong>을 다 채우면 그 라운드로 게임이 끝나요.</p>' +
            '<ul style="margin:0;padding-left:18px">' +
            '<li>완성한 <strong>가로줄</strong>마다 +2</li>' +
            '<li>완성한 <strong>세로줄</strong>마다 +7</li>' +
            '<li>한 <strong>색 5개</strong>를 모두 붙이면 +10</li></ul>' +
            '<p>점수는 0 아래로 내려가지 않아요. 동점이면 가로줄이 더 많은 사람이 이겨요.</p>',
    },
    {
      title: '핵심 정리',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>공장 하나 또는 가운데에서 <strong>한 색을 몽땅</strong>.</li>' +
            '<li>줄 하나에 <strong>한 색만</strong>, 벽에 이미 있는 색은 그 줄에 못 놓아요.</li>' +
            '<li>넘친 타일은 <strong>바닥(감점)</strong>. 많이 가져오는 게 늘 좋은 건 아니에요.</li>' +
            '<li>벽에서 <strong>이어 붙일수록</strong> 점수가 커져요.</li></ul>',
      nextLabel: '진짜 게임 시작',
    },
  ];

  // 목표를 달성한 순간 잠금을 풀어, 다음 단계로 넘어가는 동안 다른 행동이 끼어들지 못하게 한다
  steps.forEach((s) => {
    if (typeof s.waitFor !== 'function') return;
    const inner = s.waitFor;
    s.waitFor = (api) => { const done = inner(api); if (done) setLock([]); return done; };
  });

  const tutorial = window.BGTutorial.create({
    storageKey: STORAGE_KEY,
    steps,
    onStart: setup,
    onExit: () => { teardown(); UI.showSetup(); },
  });
  window.azulTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.round > 1;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.AzulTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '짧은 연습 라운드 하나로 아줄의 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
