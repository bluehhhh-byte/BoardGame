// 군도 쟁탈 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 손패·주머니·보너스를 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 두 섬 사이 해협에 5 → 두 섬 모두에 계산 ② 왼쪽 해협에 3 ③ 마지막 해협을 채워 섬 결판 + 진주
//   ④ 옆 섬도 6으로 결판 → 등대: 한 번 더
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.IsleEngine || !window.IsleUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-isle-v1';
  const UI = window.IsleUI, E = window.IsleEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  // 섬 0 = 왼쪽 위(해협 위 0, 아래 4, 왼 20, 오른 21), 섬 1 = 그 오른쪽(위 1, 아래 5, 왼 21, 오른 22)
  const MY_HAND = [5, 3], MY_DRAWS = [2, 6];
  const AI_HAND = [2, 4], AI_DRAWS = [3];
  const AI_SCRIPT = [{ edge: 0, v: 2 }, { edge: 1, v: 4 }, { edge: 22, v: 3 }];

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root')) return;
    const ctl = e.target.closest('button, select, input, a');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) return;
    e.stopPropagation();
    e.preventDefault();
  }

  function bagWith(hand, draws) {
    const rest = E.TILESET.slice();
    for (const x of [...hand, ...draws]) rest.splice(rest.indexOf(x), 1);
    return [...rest, ...draws.slice().reverse()]; // pop()이 draws[0]부터 나온다
  }
  function swapBonus(g, i, kind) {
    if (g.bonus[i] === kind) return;
    const j = g.bonus.findIndex((b, k) => b === kind && k !== 0 && k !== 1);
    [g.bonus[i], g.bonus[j]] = [g.bonus[j], g.bonus[i]];
  }
  function practiceGame() {
    const g = new E.IsleGame({ seed: 14 });
    g.hands = [MY_HAND.slice(), AI_HAND.slice()];
    g.bags = [bagWith(MY_HAND, MY_DRAWS), bagWith(AI_HAND, AI_DRAWS)];
    swapBonus(g, 0, 'pearl');
    swapBonus(g, 1, 'light');
    return g;
  }

  function setup() {
    let aiTurn = 0;
    UI.setAIOverride((g) => {
      const want = AI_SCRIPT[aiTurn];
      if (!want) return null;
      const m = g.legalMoves().find((x) => x.edge === want.edge && x.v === want.v);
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

  const mine = (k, v) => { const t = game().edges[k]; return !!t && t.p === 0 && t.v === v && !UI.isBusy(); };
  const pickStep = (v, title, text, hint) => ({
    target: '#my-hand', mode: 'wait', title, text, hint,
    onEnter: () => setLock([`#my-hand .tile[data-v="${v}"]`]),
    waitFor: () => UI.getSel() === v && !UI.isBusy(),
    delay: 150,
  });
  const placeStep = (k, v, title, text, hint) => ({
    target: '#board', mode: 'wait', title, text, hint,
    onEnter: () => setLock([`#board .strait[data-e="${k}"]`, '#my-hand .tile']),
    waitFor: () => mine(k, v),
  });

  const steps = [
    {
      title: '군도 쟁탈, 어떤 게임일까요?',
      text: '<p>4×4로 늘어선 <strong>열여섯 섬</strong>을 두고 <strong>산호 함대</strong>(나)와 <strong>청람 함대</strong>(상대)가 겨뤄요.</p>' +
            '<p>섬 둘레 바닷길(<strong>해협</strong>)에 숫자 <strong>깃발 타일</strong>을 꽂고, 섬이 둘러싸이면 합이 큰 쪽이 섬을 차지해요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#board',
      title: '① 섬과 해협',
      text: '<p>섬마다 <strong>네 변</strong>이 해협이에요. 섬 구석의 그림은 그 섬을 <strong>완성한 사람</strong>이 받는 보너스예요.</p>' +
            '<ul style="margin:6px 0 0;padding-left:18px"><li><strong>진주</strong>: +1점</li><li><strong>등대</strong>: 한 번 더 두기</li><li><strong>폭풍</strong>: 없음</li></ul>',
    },
    pickStep(5, '② 깃발 고르기', '<p>손에는 늘 <strong>깃발 2개</strong>. 하나를 꽂으면 주머니에서 하나를 보충해요. <strong>5</strong>를 골라 보세요.</p>', '<strong>5</strong> 깃발을 누르세요.'),
    placeStep(21, 5, '두 섬 사이 해협', '<p>왼쪽 위 두 섬 <strong>사이</strong> 해협에 꽂아 볼게요. 섬과 섬 사이 해협은 <strong>양쪽 섬 모두</strong>에 계산돼요!</p>', '왼쪽 위 두 섬 <strong>사이의 빛나는 해협</strong>을 누르세요.'),
    {
      target: '#board',
      title: '한 번에 두 섬에 힘을',
      text: '<p>두 섬 모두에 <strong>내 합 5</strong>가 생겼어요(섬 위 작은 숫자: 붉은색 = 나, 푸른색 = 상대).</p>' +
            '<p>상대는 왼쪽 위 섬의 위 해협에 <strong>2</strong>를 꽂았어요.</p>',
      delay: 900,
    },
    pickStep(3, '③ 섬 둘러싸기', '<p>왼쪽 위 섬은 해협이 두 칸 남았어요. <strong>3</strong>을 고르세요.</p>', '<strong>3</strong> 깃발을 누르세요.'),
    placeStep(20, 3, '왼쪽 해협에', '<p>왼쪽 위 섬의 <strong>왼쪽</strong> 해협(판 가장자리)에 꽂아요. 가장자리 해협은 섬 하나에만 계산돼요.</p>', '왼쪽 위 섬 <strong>왼쪽의 빛나는 해협</strong>을 누르세요.'),
    pickStep(2, '④ 마지막 해협 = 결판', '<p>이제 왼쪽 위 섬은 <strong>아래 해협 하나</strong>만 남았어요. 네 변이 다 차는 순간 <strong>합이 큰 쪽</strong>이 섬을 차지해요. <strong>2</strong>를 고르세요.</p>', '<strong>2</strong> 깃발을 누르세요.'),
    placeStep(4, 2, '섬을 완성해요', '<p>내 합 5+3+2 = <strong>10</strong>, 상대 <strong>2</strong>. 마지막 해협을 채우면 섬이 내 것! 게다가 이 섬의 보너스는 <strong>진주</strong>예요.</p>', '왼쪽 위 섬 <strong>아래의 빛나는 해협</strong>을 누르세요.'),
    {
      target: '#my-side',
      title: '섬 + 진주!',
      text: () => '<p>섬을 차지하고, 완성한 보너스로 <strong>진주 +1</strong>. 지금 내 점수 <strong>' + game().scores()[0].total + '점</strong>.</p>' +
            '<p>보너스는 섬 주인이 아니라 <strong>마지막 해협을 채운 사람</strong>이 받아요. 상대에게 완성 기회를 넘기지 않는 것도 전략이에요.</p>',
      delay: 1600,
    },
    {
      target: '#board',
      title: '옆 섬은 상대가 앞서요',
      text: () => { const s = game().islandSums(1); return '<p>오른쪽 옆 섬은 상대가 4와 3을 꽂아 <strong>' + s[1] + '</strong>, 나는 처음 꽂은 5뿐이에요. 남은 해협은 <strong>아래 하나</strong>.</p>' +
            '<p>방금 보충한 <strong>6</strong>이면 뒤집을 수 있어요. 이 섬의 보너스는 <strong>등대</strong>!</p>'; },
      delay: 900,
    },
    pickStep(6, '⑤ 큰 수로 역전', '<p><strong>6</strong>을 고르세요.</p>', '<strong>6</strong> 깃발을 누르세요.'),
    placeStep(5, 6, '역전 + 등대', '<p>내 합 5+6 = <strong>11</strong> 대 상대 <strong>7</strong>. 마지막 해협을 채워 섬을 빼앗아요.</p>', '오른쪽 옆 섬 <strong>아래의 빛나는 해협</strong>을 누르세요.'),
    {
      target: '#board',
      title: '등대: 한 번 더!',
      text: '<p>섬을 차지했고, <strong>등대</strong> 보너스로 <strong>내 차례가 한 번 더</strong> 이어져요.</p>' +
            '<p>여러 섬에 걸친 해협에 큰 수를 쓰고, 마지막 해협을 채우는 <strong>타이밍</strong>을 노리세요.</p>',
      delay: 1600,
    },
    {
      title: '⑥ 게임의 끝',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>각자 깃발 20개, 해협 40칸이 <strong>모두 차면</strong> 끝.</li>' +
            '<li>점수 = <strong>차지한 섬 + 진주</strong>. 같으면 섬 수로.</li>' +
            '<li>섬의 합이 <strong>같으면</strong> 아무도 못 가져요.</li>' +
            '<li>주머니에 <strong>남은 숫자 표</strong>는 서로 공개 — 상대가 낼 수 있는 수를 읽으세요.</li></ul>',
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
  window.isleTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.turn > 0;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.IsleTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 군도 쟁탈의 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
