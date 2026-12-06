// #24 쇼군 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 행동 순서와 탑 결과를 정해 둔 연습 판(3계절)을 실제 엔진/화면으로 진행한다.
//   ① 지도·가문·지방 ② 카드 놓기 ③ 진군 ④ 행동 순서 펼치기 ⑤ 안개 탑 ⑥ 축성 ⑦ 결산 + 진짜 판에서 더해지는 규칙(능력·목표·다회·외침)
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.DaimyoEngine || !window.DaimyoUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-shogun-v3';
  const UI = window.DaimyoUI, E = window.DaimyoEngine;
  const id = (n) => E.PROV.findIndex((p) => p.name === n);
  const P = { owari: id('오와리'), mino: id('미노'), mikawa: id('미카와'), omi: id('오미'), toto: id('도토미') };
  const game = () => UI.getGame();
  const draft = () => UI.getDraft();
  const has = (pred) => draft().some(pred);
  const lock = { allowed: [], provs: [] };
  const setLock = (list, provs) => { lock.allowed = list || []; lock.provs = provs || []; };

  // AI는 조용히 고향 한 곳에서 징세만 한다
  function aiScript(g) {
    const p = g.current;
    if (p === 0) return null;
    if (g.phase === 'bid') return { type: 'bid', gold: 0 };
    if (g.phase === 'pick') return { type: 'edict', edict: g.freeEdicts()[0] };
    const home = E.HOME[p].find((i) => g.owner[i] === p);
    return { type: 'plan', orders: home === undefined ? [] : [{ prov: home, kind: 'tax' }] };
  }

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root, .map-ctl, #score-modal, #tower-chip')) return;
    const ctl = e.target.closest('button, select, input, a');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) { setTimeout(() => window.dispatchEvent(new Event('resize')), 0); return; }
    e.stopPropagation();
    e.preventDefault();
  }

  // 탑 대본: 전투마다 나올 색(E.GRAY = 회색 낭인). 행동 순서 대본: 계절별.
  const DRAWS = [[0, E.GRAY, E.GRAY], [0, 0, 0, 0, 0]];
  const ORDER = { 1: ['recruit', 'tax', 'march', 'build'], 2: ['build', 'march', 'recruit', 'tax'] };
  function practiceGame() {
    const g = new E.DaimyoGame({ seed: 25, events: false });
    // 사건: 1계절 풍년, 나머지는 평온
    g.useEvents = true; g.eventDeck = ['harvest', null, null, null, null, null]; g.event = 'harvest';
    g.seasonLog = [{ type: 'season', round: 1, event: 'harvest', provs: [] }];
    g.troops[P.mino] = 3; g.reserve[0] -= 1; // 연습 판: 미노도 3으로 맞춰 진군을 보여 준다
    let call = 0;
    g._drawWell = function (k) {
      const want = DRAWS[call++];
      if (!want || want.length !== k) return E.DaimyoGame.prototype._drawWell.call(this, k);
      const w = this.well.slice(), out = [];
      for (const c of want) { const j = w.indexOf(c); if (j < 0) return E.DaimyoGame.prototype._drawWell.call(this, k); out.push(w.splice(j, 1)[0]); }
      this.well = w;
      return out;
    };
    g._kindOrder = function () { return ORDER[this.round] ? ORDER[this.round].slice() : E.DaimyoGame.prototype._kindOrder.call(this); };
    g.kindOrder = g._kindOrder(); // 첫 계절 순서판도 대본대로
    return g;
  }

  let watchTimer = 0;
  function setup() {
    UI.setAIOverride(aiScript);
    UI.startPractice(practiceGame(), { cam: [P.owari, P.mino, P.mikawa, P.omi, P.toto], hold: true });
    UI.setTapFilter((i) => !tutorial.isActive() || lock.provs.includes(i));
    setLock([]);
    document.addEventListener('click', onClickCapture, true);
    // 공개 연출(카드 뒤집기·탑) 동안엔 말풍선을 숨겨 화면을 다 보여 준다
    watchTimer = setInterval(() => document.body.classList.toggle('dm-tut-watch', UI.isBusy() && !UI.isAsking()), 100);
  }

  function teardown() {
    document.removeEventListener('click', onClickCapture, true);
    clearInterval(watchTimer);
    document.body.classList.remove('dm-tut-watch');
    UI.setAIOverride(null);
    UI.setTapFilter(null);
    setLock([]);
  }

  const idle = () => !UI.isBusy();
  const mk = (...ids) => ids.map((i) => `#marks .mk[data-i="${i}"]`);
  const card = (k) => `#hand .hc[data-k="${k}"]`;
  // 지금 눌러야 할 곳만 구멍으로: 구니 표식 → 손 카드 → (진군) 목적지 표식 → 병력 패널
  const focus = (from, to) => () => {
    const m = UI.getMarch();
    if (m && m.to !== null) return '#march-panel';
    if (m) return mk(to);
    if (UI.getSel() !== null || UI.getSelCard()) return '#hand';
    return mk(...from);
  };
  const edictCard = (k) => `#edicts .edict[data-k="${k}"]`;
  const courtFocus = (k) => () => (UI.isAsking() === 'bid' ? ['#edicts', '#ct-ctl'] : UI.isAsking() === 'pick' ? (k === undefined ? '#edicts' : edictCard(k)) : '#court');
  const planReady = (r) => game().round === r && game().phase === 'plan' && idle();
  const steps = [
    {
      title: '쇼군, 어떤 게임일까요?',
      text: '<p>1560년 무렵 전국시대 일본. 나는 <strong>오다 가문</strong>(주홍)이 되어 <strong>우에스기</strong>(남색)·<strong>모리</strong>(녹색)·<strong>시마즈</strong>(자주)와 천하를 다퉈요.</p>' +
            '<p>계절마다 <strong>사건</strong>이 일어나고, 금을 걸어 <strong>칙령</strong>(차례+특수 효과)을 차지한 뒤, 모두 <strong>몰래 행동 카드</strong>를 놓고 한꺼번에 공개해요. 어떤 행동이 먼저 일어날지는 <strong>그때 무작위로</strong> 펼쳐져요!</p>' +
            '<span class="bgt-note">연습 판 3계절을 직접 해 봐요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: ['#clans', '#map'], title: '① 지도와 가문',
      text: '<p>진짜 옛 일본의 <strong>구니</strong>(지방 영지) 38곳이에요. 칠해진 색이 주인, 베이지색은 주인 없는 <strong>중립</strong>(낭인 1명)이에요.</p>' +
            '<p>구니 위 <strong>나무 큐브</strong>가 병력이에요. 지도는 <strong>끌어서 이동</strong>, 두 손가락으로 <strong>확대</strong>할 수 있어요. 나는 오와리·미노·미카와에서 시작해요.</p>',
      onEnter: () => UI.focus([P.owari, P.mino, P.mikawa, P.omi, P.toto]),
    },
    {
      target: courtFocus(), mode: 'wait', title: '계절 사건과 칙령 공매',
      text: '<p>사건 <strong>🌾 풍년</strong>(징세 +1) 뒤엔 <strong>칙령 공매</strong>. 금을 몰래 걸고, 많이 건 가문부터 칙령(번호 = <strong>차례</strong>, 특수 효과)을 골라요. 건 금은 사라져요.</p>' +
            '<p><strong>+</strong> 한 번 → <strong>금 걸기</strong>!</p>',
      hint: '+ 한 번 → 금 걸기',
      onEnter: () => { setLock(['#bid-plus', '#bid-minus', '#bid-ok']); UI.beginSeason(); },
      waitFor: () => game().bids[0] === 1 && UI.isAsking() === 'pick',
    },
    {
      target: courtFocus(1), mode: 'wait', title: '칙령 고르기',
      text: '<p>다른 다이묘는 0금 — 내가 가장 많이 걸어서 <strong>먼저 고를 수 있어요</strong>.</p>' +
            '<p>풍년에 맞춰 <strong>② 상인 보호령</strong>(징세 금 +1, 즉시 금 +1)을 골라 보세요. 2번이니 이번 계절 차례는 <strong>두 번째</strong>예요.</p>',
      hint: '② 상인 보호령',
      onEnter: () => setLock([edictCard(1)]),
      waitFor: () => planReady(1) && game().edictOf[0] === 1,
    },
    {
      target: focus([P.owari, P.mikawa]), mode: 'wait', title: '② 행동 카드 놓기',
      text: '<p>내 구니를 누르고 아래 <strong>행동 카드</strong>를 누르면 그 구니에 카드가 놓여요(구니마다 1장, 계절마다 5장까지).</p>' +
            '<p><strong>오와리</strong> → <strong>징세</strong>(풍년·상인 보호령 덕에 금 <strong>+4</strong>), <strong>미카와</strong> → <strong>징병</strong>(병력 +2)을 놓으세요.</p>',
      hint: '오와리 → 징세, 미카와 → 징병',
      onEnter: () => setLock([card('tax'), card('recruit')], [P.owari, P.mikawa]),
      waitFor: () => has((o) => o.prov === P.owari && o.kind === 'tax') && has((o) => o.prov === P.mikawa && o.kind === 'recruit'),
    },
    {
      target: focus([P.mino], P.omi), mode: 'wait', title: '③ 진군 카드',
      text: '<p><strong>진군</strong>은 이웃 구니로 병력을 보내요. 남의 땅이나 중립이면 <strong>전투</strong>! 떠날 땐 1명을 남겨요. 내 구니를 하나 거치면 <strong>2칸</strong>까지도 갈 수 있어요.</p>' +
            '<p><strong>미노</strong> → <strong>진군</strong> → 빛나는 이웃 <strong>오미</strong>(왼쪽, 낭인 1) → 병력 <strong>2</strong> 그대로 <strong>진군 명령</strong>.</p>',
      hint: '미노 → 진군 → 오미 → 진군 명령',
      onEnter: () => setLock([card('march'), '#march-ok'], [P.mino, P.omi]),
      waitFor: () => has((o) => o.prov === P.mino && o.kind === 'march' && o.to === P.omi && o.n === 2) && !UI.getMarch(),
    },
    {
      target: ['.season', '#confirm-btn'], mode: 'wait', title: '④ 군령 순서판',
      text: '<p>위쪽 <strong>카드 4장</strong>이 이번 계절 행동 순서예요. <strong>앞 2장은 미리 보이고</strong>(징병 → 징세), 뒤 2장은 안개에 가려 있다가 공개 때 뒤집혀요. 펼쳐지는 순서대로 그 행동을 모두가 실행해요.</p>' +
            '<p>같은 행동끼리는 가문 그림의 <strong>번호 순</strong>(점수 낮은 쪽 먼저). 공개 중엔 아래 <strong>세력 저울</strong>이 경제·군사·문화 몫을 실시간으로 보여 줘요. <strong>계획 확정</strong>!</p>',
      hint: '<strong>계획 확정</strong> → 공개 연출 감상',
      onEnter: () => setLock(['#confirm-btn']),
      waitFor: () => game().round === 2 && (idle() || !!UI.isAsking()),
    },
    {
      target: '#tower-chip', title: '⑤ 안개 탑 — 졌어요!',
      text: '<p>2명 대 낭인 1명이었지만, 탑 속에 원래 있던 <strong>회색 큐브</strong>가 섞여 나와 1 : 2로 졌어요.</p>' +
            '<p>탑에는 넣은 수만큼만 나와서, 내 큐브 <strong>1개는 탑 속에 걸려 남았어요</strong>. 걸린 큐브는 다음 전투에서 <strong>누구 편으로든</strong> 다시 나올 수 있어요. 왼쪽 아래 <strong>탑</strong> 칩에서 속을 볼 수 있어요.</p>',
    },
    {
      target: courtFocus(3), mode: 'wait', title: '두 번째 공매',
      text: '<p>이번엔 <strong>0금</strong> 그대로 <strong>금 걸기</strong>. 모두 0금이면 <strong>지난 계절 차례</strong>가 앞선 쪽이 먼저 골라요.</p>' +
            '<p>내 차례가 오면 <strong>④ 축성 지원령</strong>(축성 금 −1)을 고르세요. 이번 계절엔 성을 쌓을 거예요.</p>',
      hint: '금 걸기 → ④ 축성 지원령',
      onEnter: () => setLock(['#bid-ok', edictCard(3)]),
      waitFor: () => planReady(2) && game().edictOf[0] === 3,
    },
    {
      target: focus([P.owari, P.mikawa], P.toto), mode: 'wait', title: '⑥ 축성과 다시 진군',
      text: '<p>금이 넉넉해요. <strong>축성</strong>(축성 지원령 덕에 금 <strong>2</strong>)을 놓으면 <strong>성</strong>이 서요: 지킬 때 +2, 결산 +1점, 징세 +1. 행동 순서상 징세보다 먼저 나와도 금이 있으면 안전!</p>' +
            '<p><strong>오와리</strong> → <strong>축성</strong>, <strong>미카와</strong> → <strong>진군</strong> → <strong>도토미</strong>(오른쪽) → 병력 <strong>4</strong> 그대로 <strong>진군 명령</strong>.</p>',
      hint: '오와리 → 축성, 미카와 → 진군 → 도토미',
      onEnter: () => { setLock([card('build'), card('march'), '#march-ok'], [P.owari, P.mikawa, P.toto]); UI.focus([P.owari, P.mikawa, P.toto]); },
      waitFor: () => has((o) => o.prov === P.owari && o.kind === 'build') && has((o) => o.prov === P.mikawa && o.kind === 'march' && o.to === P.toto && o.n === 4) && !UI.getMarch(),
    },
    {
      target: '#confirm-btn', mode: 'wait', title: '확정!',
      text: '<p>탑에 걸려 있던 내 큐브가 이번엔 도와줄까요? <strong>계획 확정</strong>!</p>',
      hint: '<strong>계획 확정</strong>',
      onEnter: () => setLock(['#confirm-btn']),
      waitFor: () => game().round === 3 && (idle() || !!UI.isAsking()),
    },
    {
      target: () => mk(P.toto), title: '걸린 큐브가 돌아왔어요',
      text: '<p>4명을 보냈는데 오다 큐브가 <strong>5개</strong> 나왔어요 — 지난번 탑에 걸려 있던 큐브가 함께 싸운 거예요. 도토미 점령!</p>' +
            '<p>오와리엔 <strong>성</strong>도 섰어요. 탑은 운이지만, 걸려 있는 큐브 수를 보면 <strong>흐름을 읽을</strong> 수 있어요.</p>',
      onEnter: () => UI.focus([P.owari, P.mikawa, P.toto]),
    },
    {
      target: courtFocus(), mode: 'wait', title: '세 번째 공매',
      text: '<p>지난 계절 나는 4번째였어요. 모두 0금이면 또 마지막에 남은 칙령을 받게 돼요. <strong>+</strong>로 <strong>1금</strong>을 걸어 먼저 고른 뒤, <strong>아무 칙령이나</strong> 골라 보세요.</p>',
      hint: '+ → 금 걸기 → 칙령 하나',
      onEnter: () => setLock(['#bid-plus', '#bid-minus', '#bid-ok', '#edicts .edict']),
      waitFor: () => planReady(3),
    },
    {
      target: '#confirm-btn', mode: 'wait', title: '⑦ 결산',
      text: '<p>가을(3계절)이 끝나면 <strong>결산</strong>: 구니 1점, 성 1점, 그리고 <strong>지방</strong>(7곳)마다 구니가 가장 많은 다이묘 <strong>+3</strong>(동률이면 각 +1).</p>' +
            '<p>이번엔 카드 없이 <strong>계획 확정</strong> → 결산 화면에서 <strong>계속</strong>을 누르세요.</p>',
      hint: '<strong>계획 확정</strong> → <strong>계속</strong>',
      onEnter: () => setLock(['#confirm-btn']),
      waitFor: () => game().round === 4 && (idle() || !!UI.isAsking()),
    },
    {
      title: '진짜 판에서 더해지는 것들',
      text: () => '<p>연습 판은 기본 규칙만 썼어요. 진짜 판에선 네 가지가 더해져요. 처음 나올 때 한 번씩 설명이 떠요.</p>' +
        '<ul style="margin:0;padding-left:18px">' +
        '<li><strong>⚜ 가문 능력</strong>: 가문마다 타고난 능력 하나(징세 +1, 수성 +2 같은)</li>' +
        `<li><strong>🎯 비밀 목표</strong>: 해마다 몰래 받는 목표 카드. 그해 결산 때 이루면 <strong>+${E.GOAL_PTS}점</strong></li>` +
        `<li><strong>🍵 다회</strong>: 성 있는 구니에 축성 카드 → 금 ${E.TEA_COST}으로 <strong>승점 +${E.TEA_PTS}</strong></li>` +
        '<li><strong>🏴‍☠️ 외침</strong>: 왜구·잇키가 가문 구니를 쳐요. <strong>1등을 더 자주</strong> 노려요</li></ul>' +
        '<p style="margin-top:6px">땅만 넓히기보다 목표·다회로 점수를 벌고, 앞서 나가면 외침을 조심하세요.</p>',
    },
    {
      title: '이제 진짜 천하로!',
      text: () => {
        const s = game().scores;
        return `<p>1년 결산: 오다 <strong>${s[0]}점</strong>(구니 4 + 성 1 + 도카이 1위 3), 다른 가문 ${s[1]}·${s[2]}·${s[3]}점.</p>` +
          '<p style="margin:4px 0">칙령 공매는 <strong>금 vs 차례·효과</strong>의 거래예요. 먼저 움직이고 싶은 계절엔 금을 걸어요.</p>' +
          '<ul style="margin:0;padding-left:18px">' +
          '<li>결산은 <strong>1년(3계절)마다</strong> 두 번, 2년째 가을 뒤 끝</li>' +
          '<li>행동 순서는 매 계절 새로 뽑아요. <strong>앞 2장만 미리 보이고</strong> 뒤 2장은 공개 때 — 짙은 안개 땐 1장만 보여요</li>' +
          '<li>탑엔 큐브가 <strong>걸려 남아요</strong>. 결산 때 비워져 주인에게 돌아가요</li>' +
          '<li>위쪽 <strong>📈</strong>(또는 세력 저울)을 누르면 경제·군사·문화 <strong>시세 그래프</strong>와 등락을 볼 수 있어요</li>' +
          '<li>시작 화면의 <strong>AI끼리 관전하기</strong>로 AI 넷의 판을 구경할 수 있어요</li></ul>';
      },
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
  window.daimyoTutorial = tutorial;

  function launch() {
    if (tutorial.isActive()) return;
    const g = UI.getGame();
    const inProgress = g && !g.isOver && g.round > 1;
    if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
    document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
    tutorial.start();
  }
  window.DaimyoTutorial = { start: launch };
  document.querySelectorAll('.tutorial-launch').forEach((b) => b.addEventListener('click', launch));

  if (new URLSearchParams(window.location.search).get('tutorial') === '1') launch();
  else window.BGTutorial.offer(tutorial, { text: '정해 둔 3계절을 직접 해 보며 쇼군 규칙을 2분 만에 배워 볼 수 있어요.' });
})();
