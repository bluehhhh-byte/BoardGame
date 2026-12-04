// 안개의 다이묘 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 판과 우물 뽑기를 정해 둔 연습 판(3계절)을 실제 엔진/화면으로 진행한다.
//   ① 지도·지방 ② 명령 놓기(징세·징병) ③ 진군과 안개 우물 전투 ④ 우물에 남는 병력 ⑤ 축성 ⑥ 진군 순서 ⑦ 결산과 지방 보너스
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.DaimyoEngine || !window.DaimyoUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-daimyo-v1';
  const UI = window.DaimyoUI, E = window.DaimyoEngine;
  const game = () => UI.getGame();
  const draft = () => UI.getDraft();
  const has = (pred) => draft().some(pred);
  const lock = { allowed: [] };
  const setLock = (list) => { lock.allowed = list || []; };

  function aiScript(g) {
    const p = g.current;
    if (p === 0) return null;
    if (g.round === 2 && p === 3 && g.owner[14] === 3) return { type: 'plan', orders: [{ prov: 14, kind: 'march', to: 13, n: 3 }] };
    const home = E.HOME[p].find((i) => g.owner[i] === p);
    return { type: 'plan', orders: home === undefined ? [] : [{ prov: home, kind: 'tax' }] };
  }

  function onClickCapture(e) {
    if (!tutorial.isActive() || !e.target.closest) return;
    if (e.target.closest('.bgt-root')) return;
    const ctl = e.target.closest('button, select, input, a, .prov');
    if (!ctl) return;
    if (lock.allowed.some((sel) => ctl.matches(sel))) return;
    e.stopPropagation();
    e.preventDefault();
  }

  // 우물 뽑기 대본: 전투마다 꺼낼 색 목록(우물에서 그 색을 골라 꺼냄). 대본이 끝나면 원래 무작위.
  const DRAWS = [[0, 0, 0, 0, 0, 4], [3, 3, 3, 4, 4], [0, 0, 0, 3]];
  function practiceGame() {
    const g = new E.DaimyoGame({ seed: 24 });
    g.troops[10] = 5;           // 장원: 내 큰 부대
    g.troops[14] = 4;           // 남천: 하야테
    g.well = [0, 0, 4, 4, 4];   // 지난 싸움에서 남은 내 병력 2 + 낭인 3
    g.reserve[0] = E.SUPPLY - 9 - 2; g.reserve[3] = E.SUPPLY - 8;
    let call = 0;
    g._drawWell = function (k) {
      const want = DRAWS[call++];
      if (!want || want.length !== k) return E.DaimyoGame.prototype._drawWell.call(this, k);
      const w = this.well.slice(), out = [];
      for (const c of want) { const j = w.indexOf(c); if (j < 0) return E.DaimyoGame.prototype._drawWell.call(this, k); out.push(w.splice(j, 1)[0]); }
      this.well = w;
      return out;
    };
    return g;
  }

  function setup() {
    UI.setAIOverride(aiScript);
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
  const prov = (i) => `#map .prov[data-i="${i}"]`;
  const tok = (k) => `#orders .tok[data-k="${k}"]`;
  const steps = [
    {
      title: '안개의 다이묘, 어떤 게임일까요?',
      text: '<p>안개 낀 섬 <strong>아키쓰</strong>에서 다이묘 넷이 구니(영지) 18곳을 두고 다퉈요. 나는 <strong>주홍</strong>, AI는 다케루(남색)·세이란(녹색)·하야테(자주).</p>' +
            '<p>계절마다 모두 <strong>몰래 명령</strong>을 놓고 <strong>한꺼번에 공개</strong>해요. 2년(6계절) 동안 구니·성·지방 1위로 점수를 모아요.</p>' +
            '<span class="bgt-note">연습 판 3계절을 직접 해 봐요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
    },
    {
      target: '#map', title: '① 지도와 지방',
      text: '<p>섬은 <strong>북·동·서·남</strong> 네 지방이에요. 나는 <strong>서쪽</strong>의 서산·장원·학야에서 시작해요.</p>' +
            '<p>원 안의 숫자는 <strong>병력</strong>, 회색 원은 주인 없는 <strong>중립</strong>(낭인이 지켜요). 구니끼리는 <strong>길</strong>로 이어진 이웃으로만 움직여요.</p>',
    },
    {
      target: '#map', mode: 'wait', title: '② 명령 놓기 — 징세·징병',
      text: '<p>내 구니를 누르고 아래 <strong>명령 토큰</strong>을 누르면 명령이 놓여요. 한 계절에 <strong>4개까지</strong>, 구니마다 1개.</p>' +
            '<p><strong>장원</strong>(가운데 5) → <strong>징세</strong>(금 +2), <strong>학야</strong>(아래 2) → <strong>징병</strong>(병력 +2)을 놓으세요.</p>',
      hint: '장원 → 징세, 학야 → 징병',
      onEnter: () => setLock([prov(10), prov(12), tok('tax'), tok('recruit')]),
      waitFor: () => has((o) => o.prov === 10 && o.kind === 'tax') && has((o) => o.prov === 12 && o.kind === 'recruit'),
    },
    {
      target: '#map', mode: 'wait', title: '③ 진군 — 바꿔 놓기',
      text: '<p>이런, 장원은 징세보다 <strong>진군</strong>이 좋겠어요. 같은 구니에 다른 토큰을 누르면 <strong>바뀌어요</strong>. 징세는 다음 계절에!</p>' +
            '<p><strong>장원</strong> → <strong>진군</strong> → 빛나는 이웃 <strong>월계</strong>(오른쪽 회색) → 병력 <strong>4</strong> 그대로 <strong>진군 명령</strong>.</p>',
      hint: '장원 → 진군 → 월계 → 진군 명령',
      onEnter: () => setLock([prov(10), prov(11), tok('march'), '#march-ok']),
      waitFor: () => has((o) => o.prov === 10 && o.kind === 'march' && o.to === 11 && o.n === 4) && !UI.getMarch(),
    },
    {
      target: '#well', mode: 'wait', title: '안개 우물 전투',
      text: '<p>전투가 나면 양쪽 병력을 모두 <strong>안개 우물</strong>에 넣고 <strong>합친 수만큼</strong> 무작위로 꺼내요. 꺼낸 내 색이 상대 색보다 <strong>많으면</strong> 승리!</p>' +
            '<p>우물엔 지난 싸움에서 남은 <strong>내 병력 2</strong>와 낭인 3이 이미 들어 있어요. 운이 내 편일지도? <strong>계획 확정</strong>을 누르세요.</p>',
      hint: '<strong>계획 확정</strong>',
      onEnter: () => setLock(['#confirm-btn']),
      waitFor: () => game().round === 2 && idle(),
    },
    {
      target: '#well', title: '④ 꺼내지 못한 병력은 우물에 남아요',
      text: '<p>4명을 보냈는데 <strong>5개</strong>가 내 색으로 나왔어요 — 우물에 남아 있던 내 병력이 함께 싸운 거예요. 월계 점령!</p>' +
            '<p>이번엔 내 병력 <strong>1</strong>이 꺼내지지 못해 우물에 <strong>남았어요</strong>. 다음 전투에서 누구 편으로든 다시 나올 수 있어요. 우물은 <strong>결산 때 비워져</strong> 병력이 주인에게 돌아가요.</p>',
    },
    {
      target: '#map', mode: 'wait', title: '⑤ 축성과 다시 진군',
      text: '<p>금이 4 있어요. <strong>축성</strong>(금 3)을 놓으면 그 구니에 <strong>성</strong>이 서요: 지킬 때 <strong>+2</strong>, 결산 때 <strong>+1점</strong>, 징세 <strong>+3</strong>.</p>' +
            '<p><strong>월계</strong> → <strong>축성</strong>, 그리고 <strong>학야</strong> → <strong>진군</strong> → <strong>묵림</strong>(오른쪽 회색) → 병력 <strong>3</strong> 그대로 <strong>진군 명령</strong>.</p>',
      hint: '월계 → 축성, 학야 → 진군 → 묵림',
      onEnter: () => setLock([prov(11), prov(12), prov(13), tok('build'), tok('march'), '#march-ok']),
      waitFor: () => has((o) => o.prov === 11 && o.kind === 'build') && has((o) => o.prov === 12 && o.kind === 'march' && o.to === 13 && o.n === 3) && !UI.getMarch(),
    },
    {
      target: '#round', mode: 'wait', title: '⑥ 진군 순서',
      text: '<p>위쪽 줄의 <strong>진군 순서</strong>를 보세요. 점수가 낮은 쪽, 같으면 <strong>구니가 적은 쪽</strong>이 먼저 진군해요(그래도 같으면 계절마다 제비뽑기). 나는 구니 4개로 가장 많아서 <strong>마지막</strong>이에요.</p>' +
            '<p>남쪽의 하야테도 묵림을 노릴지 몰라요… <strong>계획 확정</strong>!</p>',
      hint: '<strong>계획 확정</strong>',
      onEnter: () => setLock(['#confirm-btn']),
      waitFor: () => game().round === 3 && idle(),
    },
    {
      target: '#map', title: '먼저 움직인 하야테',
      text: '<p>하야테가 <strong>먼저</strong> 진군해 묵림을 빼앗았지만, 싸우느라 병력이 1만 남았어요. 뒤이어 내가 그 묵림을 <strong>다시 빼앗았어요</strong>!</p>' +
            '<p>먼저 움직이면 빈 곳을 차지하기 쉽고, 나중에 움직이면 지친 상대를 칠 수 있어요. 월계엔 <strong>성</strong>도 섰어요.</p>',
    },
    {
      target: '#confirm-btn', mode: 'wait', title: '⑦ 결산',
      text: '<p>세 번째 계절(가을)이 끝나면 <strong>결산</strong>: 구니 1점, 성 1점, 그리고 지방마다 구니가 가장 많은 다이묘 <strong>+3</strong>(동률이면 모두 +1).</p>' +
            '<p>이번 계절은 명령 없이 바로 <strong>계획 확정</strong>을 눌러 보세요.</p>',
      hint: '<strong>계획 확정</strong>',
      onEnter: () => setLock(['#confirm-btn']),
      waitFor: () => game().round === 4 && idle(),
    },
    {
      title: '이제 진짜 아키쓰로!',
      text: '<p>1년 결산: 구니 5 + 성 1 + 서 지방 1위 3 = <strong>9점</strong>! 다른 다이묘는 6점씩이에요.</p>' +
            '<ul style="margin:0;padding-left:18px">' +
            '<li>결산은 <strong>1년(3계절)마다</strong> 두 번, 2년째 가을 결산 뒤 끝</li>' +
            '<li>진군은 병력을 <strong>1 남기고</strong> 떠나요. 병력이 1뿐인 구니는 진군 못 해요</li>' +
            '<li>성은 방어 <strong>+2</strong> — 국경 구니에 지으면 든든해요</li>' +
            '<li>AI의 계획은 <strong>공개 전엔 아무도 몰라요</strong>. AI도 내 계획을 보지 않아요</li></ul>',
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
  else window.BGTutorial.offer(tutorial, { text: '정해 둔 3계절을 직접 해 보며 안개의 다이묘 규칙을 2분 만에 배워 볼 수 있어요.' });
})();
