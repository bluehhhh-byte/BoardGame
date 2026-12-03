// Triad — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 연습 상대가 정해진 대로만 내는 3라운드를 실제 엔진/화면으로 진행하며 삼각 상성을 직접 체험한다.
//   1라운드: 상대 전부 공격 → 내가 방어   (방어 > 공격)
//   2라운드: 상대 전부 투자 → 내가 공격   (공격 > 투자)
//   3라운드: 상대 전부 방어 → 내가 투자   (투자 > 방어)
(function () {
    'use strict';
    if (typeof document === 'undefined' || !window.BGTutorial || !window.TriadEngine || !window.TriadUI) return;

    const STORAGE_KEY = 'boardgame-tutorial-triad-v1';
    const UI = window.TriadUI;
    const A = (a, d, i) => ({ a, d, i });
    const SCRIPT = [A(5, 0, 0), A(0, 0, 5), A(0, 6, 0)]; // 연습 상대의 라운드별 배분 (3라운드에는 투자로 소득이 6이 된 상태)

    const lock = { allowed: [] };
    let prevInfo = 'full';
    const el = (id) => document.getElementById(id);
    const game = () => UI.getGame();
    const setLock = (list) => { lock.allowed = list || []; };

    // 연습 중에는 지금 단계에서 허용한 버튼만 통과시킨다(흐름을 항상 같게 유지)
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
        UI.setOpponentOverride({
            name: '연습 상대',
            choose: (g) => {
                const E = g.effectiveIncome(1);
                const al = SCRIPT[g.history.length];
                return al && al.a + al.d + al.i === E ? al : A(0, E, 0);
            },
        });
        UI.startPractice(new window.TriadEngine.TriadGame({ seed: 7, events: false }));
        UI.setHint(false);
        prevInfo = UI.getInfoMode();
        UI.setInfoMode('full');
        setLock([]);
        document.addEventListener('click', onClickCapture, true);
    }

    function teardown() {
        document.removeEventListener('click', onClickCapture, true);
        UI.setOpponentOverride(null);
        UI.setInfoMode(prevInfo);
        setLock([]);
    }

    const prevRound = () => UI.next();
    const h = (k) => game().history[k];

    const steps = [
        {
            title: '트라이어드, 어떤 게임일까요?',
            text: '<p>두 사람이 <strong>자원 5</strong>를 <strong>공격 · 방어 · 투자</strong> 세 칸에 <strong>몰래 나눠 놓고, 동시에 공개</strong>하는 게임이에요.</p>' +
                  '<p>상대 <strong>체력을 먼저 0으로</strong> 만들면 이겨요. 가위바위보처럼 <strong>상대가 뭘 낼지 읽는</strong> 재미가 있어요.</p>' +
                  '<span class="bgt-note">연습 판 3라운드만 해 보면 다 이해돼요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
            onEnter: () => setLock([]),
        },
        {
            target: '.duel',
            title: '① 위쪽은 현재 상태예요',
            text: '<p><strong>체력 16</strong>: 0이 되면 져요. 상대 체력이 줄어드는 게 목표예요.</p>' +
                  '<p><strong>자원 5</strong>: 이번 라운드에 나눠 쓸 점수예요.</p>' +
                  '<p><strong>투자 이월</strong>: 투자를 4번 모으면 자원이 +1 늘어나요. 한 번 늘면 계속 유지돼요.</p>',
        },
        {
            target: '.steppers',
            title: '② 세 칸에 나눠 놓아요',
            text: '<ul style="margin:0;padding-left:18px">' +
                  '<li><strong style="color:#ff9aa0">공격</strong>: 상대에게 주는 피해. 상대 방어보다 <strong>넘친 만큼</strong> 들어가요.</li>' +
                  '<li><strong style="color:#93c0ff">방어</strong>: 상대의 공격을 막아요. 막힌 공격의 <strong>75%는 튕겨서</strong> 공격한 사람이 다쳐요!</li>' +
                  '<li><strong style="color:#86e9ac">투자</strong>: 자원을 키워요. 하지만 이번 라운드엔 아무것도 막지 못해요.</li></ul>' +
                  '<p style="margin-top:8px">세 칸의 합은 <strong>자원 전부</strong>(5)여야 하고, 상대에게는 안 보여요.</p>',
        },
        {
            target: '#panel-alloc',
            mode: 'wait',
            title: '③ 상대가 공격만 한다면?',
            text: '<p>이번 라운드에 연습 상대가 자원 5를 <strong>전부 공격</strong>에 쓴다고 미리 알려 줄게요. (진짜 게임에서는 몰라요!)</p>' +
                  '<p>어떻게 해야 안 다칠까요? <strong>방어</strong>로 막으면 돼요.</p>',
            hint: '<strong>방어 올인</strong>을 누르고, <strong>확정하고 동시에 공개</strong>를 눌러요.',
            onEnter: () => setLock(['.presets [data-p="d"]', '#commit']),
            waitFor: () => game().history.length >= 1,
        },
        {
            target: '#panel-reveal',
            title: '막으면 튕겨요! 🛡️',
            text: () => {
                const r = h(0);
                if (!r) return '<p>정산 중이에요…</p>';
                return '<p>상대의 공격 <strong>' + r.allocs[1].a + '점</strong>이 내 방어 <strong>' + r.allocs[0].d + '점</strong>에 <strong>전부 막혔어요</strong>. 나는 피해 <strong>' + r.damage[0] + '점</strong>!</p>' +
                       '<p>막힌 공격의 75%인 <strong>' + r.damage[1] + '점</strong>은 튕겨서 <strong>공격한 상대의 체력</strong>이 깎였어요.</p>' +
                       '<p>정리: <strong>방어는 공격을 이겨요.</strong></p>';
            },
            onEnter: () => setLock([]),
        },
        {
            target: '#panel-alloc',
            mode: 'wait',
            title: '④ 이번엔 상대가 전부 투자한다면?',
            text: '<p>이번 라운드에 연습 상대가 자원 5를 <strong>전부 투자</strong>해요. 방어도 공격도 없어요!</p>' +
                  '<p>이럴 땐 <strong>공격</strong>이 정답이에요. 막을 방어가 없으니까요.</p>',
            hint: '<strong>공격 올인</strong>을 누르고, <strong>확정하고 동시에 공개</strong>를 눌러요.',
            onEnter: () => { prevRound(); setLock(['.presets [data-p="a"]', '#commit']); },
            waitFor: () => game().history.length >= 2,
        },
        {
            target: '#panel-reveal',
            title: '공격이 그대로 들어갔어요! ⚔️',
            text: () => {
                const r = h(1);
                if (!r) return '<p>정산 중이에요…</p>';
                return '<p>내 공격 <strong>' + r.allocs[0].a + '점</strong>을 막을 방어가 없어서 <strong>' + r.damage[1] + '점</strong>이 그대로 들어갔어요.</p>' +
                       '<p>상대는 투자로 자원이 <strong>+' + r.gain[1] + '</strong> 늘었지만 (지금 ' + game().players[1].income + '점), 체력을 많이 잃었어요.</p>' +
                       '<p>정리: <strong>공격은 투자를 이겨요.</strong></p>';
            },
            onEnter: () => setLock([]),
        },
        {
            target: '#panel-alloc',
            mode: 'wait',
            title: '⑤ 마지막! 상대가 방어만 한다면?',
            text: '<p>이번 라운드에 연습 상대는 <strong>방어만</strong> 해요. 공격은 하나도 안 해요.</p>' +
                  '<p>내가 공격하면 전부 막히고 <strong>튕겨서 내가 다쳐요</strong>. 이럴 땐 <strong>투자</strong>로 자원을 키우는 게 정답이에요.</p>',
            hint: '<strong>투자 올인</strong>을 누르고, <strong>확정하고 동시에 공개</strong>를 눌러요.',
            onEnter: () => { prevRound(); setLock(['.presets [data-p="i"]', '#commit']); },
            waitFor: () => game().history.length >= 3,
        },
        {
            target: '#panel-reveal',
            title: '안전하게 성장했어요! 🌱',
            text: () => {
                const r = h(2);
                if (!r) return '<p>정산 중이에요…</p>';
                return '<p>상대가 공격하지 않아서 나는 피해 <strong>' + r.damage[0] + '점</strong>, 자원은 <strong>+' + r.gain[0] + '</strong> 늘어 지금 <strong>' + game().players[0].income + '점</strong>이에요.</p>' +
                       '<p>정리: <strong>투자는 방어를 이겨요.</strong></p>' +
                       '<p style="margin-top:8px"><strong>방어 → 공격 → 투자 → 방어</strong> 순서로 이겨요. 가위바위보처럼 빙글빙글 돌아요!</p>';
            },
            onEnter: () => setLock([]),
        },
        {
            target: '#history',
            title: '⑥ 공개 기록으로 상대를 읽어요',
            text: '<p>라운드가 끝날 때마다 <strong>양쪽 배분이 전부 공개</strong>돼서 이 표에 남아요.</p>' +
                  '<p>상대가 같은 걸 계속 내면 <strong>다음에도 낼 가능성</strong>이 높아요. 그걸 읽고 <strong>이기는 쪽으로 맞받아치는 것</strong>이 이 게임의 재미예요.</p>' +
                  '<p>연습에서는 숫자를 전부 보여 줬지만, <strong>실전의 기본은 &lsquo;태그만&rsquo;</strong>이에요. 상대 배분이 &ldquo;공격 위주&rdquo; 같은 태그로만 남아요. (위쪽 &lsquo;공개 기록&rsquo;에서 숫자 전부로 바꿀 수 있어요.)</p>' +
                  '<p>반대로 <strong>내 버릇도 읽혀요</strong>. 가끔은 일부러 바꿔 보세요!</p>',
        },
        {
            title: '핵심 정리',
            text: '<ul style="margin:0;padding-left:18px">' +
                  '<li>자원을 <strong>공격·방어·투자</strong>에 <strong>몰래 나누고 동시에 공개</strong>.</li>' +
                  '<li><strong>방어 &gt; 공격 &gt; 투자 &gt; 방어</strong> (빙글빙글 돌아요).</li>' +
                  '<li>막힌 공격은 <strong>75%가 튕겨서</strong> 공격한 쪽이 다쳐요.</li>' +
                  '<li>투자 4번 = 자원 +1. 늘어난 자원은 계속 유지돼요.</li>' +
                  '<li>상대 체력을 먼저 <strong>0</strong>으로 만들면 승리! 10라운드가 끝나면 체력이 높은 쪽이 이겨요.</li>' +
                  '<li>실전에서는 <strong>무작위 상대</strong>나 <strong>사람과 번갈아 두기</strong>로 시작하고, 아래의 상성 도표를 참고하세요.</li></ul>',
            nextLabel: '진짜 게임 시작',
        },
    ];

    // 목표를 달성한 순간 잠금을 풀어 두어, 다음 단계로 넘어가는 동안 다른 행동이 끼어들지 못하게 한다
    steps.forEach((s) => {
        if (typeof s.waitFor !== 'function') return;
        const inner = s.waitFor;
        s.waitFor = (api) => { const done = inner(api); if (done) setLock([]); return done; };
    });

    const tutorial = window.BGTutorial.create({
        storageKey: STORAGE_KEY,
        steps,
        onStart: setup,
        onExit: () => {
            teardown();
            UI.newGame();
            UI.setHint(true);
        },
    });
    window.triadTutorial = tutorial;

    function launch() {
        if (tutorial.isActive()) return;
        const g = UI.getGame();
        const inProgress = g && !g.isOver && g.history.length > 0;
        if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
        document.querySelectorAll('.bgt-offer').forEach((n) => n.remove());
        tutorial.start();
    }
    window.TriadTutorial = { start: launch };

    const btn = el('tutorial-btn');
    if (btn) btn.addEventListener('click', launch);

    window.BGTutorial.offer(tutorial, { text: '정해진 3라운드를 직접 해 보며 트라이어드의 규칙과 삼각 상성을 1분 만에 배워 볼 수 있어요.' });
})();
