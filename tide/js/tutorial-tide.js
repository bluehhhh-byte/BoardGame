// 밀물 썰물 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 손패·덱을 정해 둔 연습 판을 실제 엔진/화면으로 진행한다.
//   ① 밀물·썰물 방향 ② 최소 2장 ③ 딱 10 되감기 ④ 부탁 표시 ⑤ 손 채우기·동료 차례 ⑥ 끝과 별점
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.TideEngine || !window.TideUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-tide-v1';
  const UI = window.TideUI, E = window.TideEngine;
  const game = () => UI.getGame();
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };
  const MY_HAND = [5, 10, 20, 45, 62, 72];
  const MATE_HAND = [30, 35, 50, 55, 58, 60];
  const MATE_SCRIPT = [{ type: 'play', card: 30, pile: 1 }, { type: 'play', card: 60, pile: 3 }, { type: 'end', mark: 1 }];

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
    const g = new E.TideGame({ seed: 18 });
    g.hands = [MY_HAND.slice(), MATE_HAND.slice()];
    const used = new Set([...MY_HAND, ...MATE_HAND]);
    const rest = [];
    for (let v = 2; v <= 79; v++) if (!used.has(v)) rest.push(v);
    let s = 18; // 고정 순서 섞기 (엔진의 섞기 함수는 내부 전용)
    for (let j = rest.length - 1; j > 0; j--) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const k = s % (j + 1); [rest[j], rest[k]] = [rest[k], rest[j]];
    }
    g.deck = rest;
    g.left = 78;
    g.isOver = false; g.won = false;
    return g;
  }

  function setup() {
    let n = 0;
    UI.setAIOverride((g) => {
      const want = MATE_SCRIPT[n];
      if (!want || g.turn !== 1) return null;
      const ok = g.legalMoves().some((m) => m.type === want.type && (want.type === 'end' ? m.mark === want.mark : m.card === want.card && m.pile === want.pile));
      if (!ok) return null;
      n++;
      return want;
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
  const playStep = (card, pile, title, text, hint) => ({
    target: '#piles', mode: 'wait', title, text, hint,
    onEnter: () => setLock([`#hand .card[data-c="${card}"]`, `#piles .pile[data-i="${pile}"]`]),
    waitFor: () => game().piles[pile] === card && idle(),
  });

  const steps = [
    {
      title: '밀물 썰물, 어떤 게임일까요?',
      text: '<p><strong>협동 게임</strong>이에요! 나와 AI 동료 <strong>해리</strong>가 한 팀으로 파도 카드 <strong>2~79</strong>를 모두 내려놓는 게 목표예요.</p>' +
            '<p>서로의 손패는 볼 수 없어요. 대신 <strong>부탁 표시</strong>로 마음을 전해요.</p>' +
            '<span class="bgt-note">정해진 몇 수만 직접 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#piles',
      title: '① 밀물 둘, 썰물 둘',
      text: '<p><strong>밀물</strong> 줄(↑)은 1에서 시작해 <strong>더 큰</strong> 카드만, <strong>썰물</strong> 줄(↓)은 80에서 시작해 <strong>더 작은</strong> 카드만 이어 놓아요.</p>' +
            '<p>숫자를 크게 건너뛸수록 그 사이 카드들은 갈 곳을 잃어요.</p>',
    },
    playStep(5, 0, '작게 오르기', '<p>밀물은 1이니 <strong>5</strong>는 딱 좋아요. 카드를 고르면 놓을 수 있는 줄이 빛나요.</p>', '<strong>5</strong> → 왼쪽 위 <strong>밀물</strong> 줄'),
    playStep(72, 2, '② 한 차례 최소 2장', '<p>한 차례엔 <strong>최소 2장</strong>을 내야 해요(덱이 비면 1장). 썰물은 80이니 <strong>72</strong>를 놓아요.</p>', '<strong>72</strong> → <strong>썰물</strong> 줄'),
    playStep(20, 0, '더 내도 돼요', '<p>2장을 냈으니 끝내도 되지만 더 낼 수도 있어요. <strong>20</strong>을 밀물에 올려 볼게요(15칸 건너뛰기 — 좀 아깝죠?).</p>', '<strong>20</strong> → 밀물 줄(지금 5)'),
    playStep(10, 0, '③ 딱 10 되감기', '<p>밀물 끝보다 <strong>정확히 10 작은</strong> 카드는 거꾸로 놓을 수 있어요(썰물은 정확히 10 큰 카드). 줄에 다시 숨통이 트여요!</p><p><strong>10</strong>을 밀물에 놓아 20을 되감아요.</p>', '<strong>10</strong> → 🌀 표시된 밀물 줄'),
    {
      target: '#mark-btn', mode: 'wait', title: '④ 부탁 표시',
      text: '<p>나는 <strong>62</strong>를 들고 있어요. 썰물(72)에 딱 좋죠. <strong>🚩 부탁 표시</strong>를 누르고 그 썰물 줄을 눌러 해리에게 "이 줄은 내가 이어 갈게"라고 알려요.</p>',
      hint: '<strong>🚩 부탁 표시</strong> → <strong>72</strong>인 썰물 줄',
      onEnter: () => setLock(['#mark-btn', '#piles .pile[data-i="2"]']),
      waitFor: () => UI.getMarkChoice() === 2,
      delay: 150,
    },
    {
      target: '#end-btn', mode: 'wait', title: '⑤ 차례 끝',
      text: '<p><strong>✔ 차례 끝</strong>을 누르면 표시가 남고, 손을 6장까지 채운 뒤 해리 차례가 돼요.</p>',
      hint: '<strong>✔ 차례 끝</strong>을 누르세요.',
      onEnter: () => setLock(['#end-btn']),
      waitFor: () => game().turn === 2 && game().current === 0 && idle(),
    },
    {
      target: '#mate',
      title: '해리가 부탁을 지켰어요',
      text: () => '<p>해리는 내가 부탁한 썰물은 건드리지 않고 다른 두 줄에 카드를 냈어요. 그리고 <strong>' + ['밀물 1', '밀물 2', '썰물 1', '썰물 2'][game().marks[1]] + '</strong>에 자기 부탁 표시를 남겼어요.</p>' +
            '<p>해리의 표시가 있는 줄에 큰 점프를 하면 해리 카드가 갈 곳을 잃을 수 있어요.</p>',
      delay: 300,
    },
    {
      title: '⑥ 끝과 별점',
      text: '<ul style="margin:0;padding-left:18px">' +
            '<li>최소 장수를 내기 전에 <strong>낼 카드가 없으면</strong> 게임 끝.</li>' +
            '<li>남은 카드가 적을수록 별이 많아요: 0장 ★5, 5장 이하 ★4, 10장 이하 ★3, 20장 이하 ★2.</li>' +
            '<li>되감기 기회는 <strong>아껴 두고</strong>, 건너뛰기는 작게!</li></ul>',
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
  window.tideTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && (g.turn > 0 || g.played > 0);
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.TideTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해진 몇 수를 직접 해 보며 밀물 썰물 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
