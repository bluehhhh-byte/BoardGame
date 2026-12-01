// #04 스플렌더 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 나 + AI 1명(2인 판). 카드 배치와 AI의 행동을 정해 둔 연습 판을 실제 엔진·화면 위에서 진행합니다.
(function () {
    'use strict';

    const STORAGE_KEY = 'boardgame-tutorial-splendor-v1';
    const ME = 0;
    const BUY_ID = 'c1_39';      // 에메랄드 1 + 루비 2 → 오닉스 보너스
    const RESERVE_ID = 'c3_02';  // 3단계 카드 (오닉스 7, 4점)

    // 연습 판 시작 때 내가 이미 가진 카드 8장 (다이아 +3, 사파이어 +3, 오닉스 +2)
    const OWNED = ['c1_01', 'c1_02', 'c1_03', 'c1_09', 'c1_10', 'c1_11', 'c1_33', 'c1_34'];
    const MARKET = {
        1: [BUY_ID, 'c1_07', 'c1_36', 'c1_16'],
        2: ['c2_28', 'c2_06', 'c2_12', 'c2_22'],
        3: [RESERVE_ID, 'c3_01', 'c3_04', 'c3_06']
    };
    const NOBLE_IDS = ['n10', 'n1', 'n3'];
    // AI가 집을 보석 (순서대로). 루비는 건드리지 않아 내가 루비 2개를 집을 수 있게 한다.
    const AI_PICKS = [
        ['diamond', 'sapphire', 'onyx'],
        ['diamond', 'sapphire', 'onyx'],
        ['emerald', 'ruby', 'onyx']
    ];

    const lock = { gems: null, buy: null, reserve: null, show: null };
    let saved = null;
    let styleEl = null;
    let tutorial = null;

    const el = id => document.getElementById(id);
    const ui = () => window.SplendorUI;
    const game = () => ui().getGame();
    const me = () => game().players[ME];

    function buildGame() {
        const E = window.SplendorEngine;
        const g = new E.SplendorGame({
            playerCount: 2,
            playerNames: ['나 (플레이어)', 'AI 알렉스'],
            seed: 20240601
        });
        const pool = {};
        [1, 2, 3].forEach(t => g.decks[t].concat(g.market[t]).forEach(c => { pool[c.id] = c; }));
        const take = id => { const c = pool[id]; delete pool[id]; return c; };

        const p = g.players[ME];
        OWNED.forEach(id => {
            const c = take(id);
            p.cards.push(c);
            p.bonuses[c.bonus] += 1;
            p.vp += c.vp;
        });
        [1, 2, 3].forEach(t => { g.market[t] = MARKET[t].map(take); });
        const rest = { 1: [], 2: [], 3: [] };
        Object.keys(pool).forEach(id => rest[pool[id].tier].push(pool[id]));
        [1, 2, 3].forEach(t => { g.decks[t] = rest[t].sort((a, b) => (a.id < b.id ? 1 : -1)); });
        g.nobles = NOBLE_IDS.map(id => Object.assign({}, E.NOBLES_MASTER.find(n => n.id === id)));
        g.log = [];
        g.recordLog('연습 판 시작!');

        // 잘못된 행동은 엔진 단계에서도 막는다 (화면 클릭 차단과 이중 안전장치)
        const o3 = g.take3Different.bind(g);
        const o2 = g.take2Same.bind(g);
        const ob = g.buyCard.bind(g);
        const or = g.reserveCard.bind(g);
        g.take3Different = gems => {
            if (g.currentPlayerIndex === ME && (!lock.gems || gems.length !== 3 || !gems.every(x => lock.gems.includes(x)))) return;
            return o3(gems);
        };
        g.take2Same = gem => {
            if (g.currentPlayerIndex === ME && (!lock.gems || lock.gems.length !== 1 || lock.gems[0] !== gem)) return;
            return o2(gem);
        };
        g.buyCard = (tier, id, fromReserved) => {
            if (g.currentPlayerIndex === ME && id !== lock.buy) return;
            return ob(tier, id, fromReserved);
        };
        g.reserveCard = (tier, id) => {
            if (g.currentPlayerIndex === ME && id !== lock.reserve) return;
            return or(tier, id);
        };
        return g;
    }

    function scriptedPick(g) {
        const acts = g.getLegalActions();
        const want = AI_PICKS[aiTurn];
        aiTurn += 1;
        if (want) {
            const m = acts.find(a => a.type === 'take_diff' && want.every(x => a.gems.includes(x)));
            if (m) return m;
        }
        return acts.find(a => a.type === 'take_diff') || acts[0] || null;
    }
    let aiTurn = 0;

    // 클릭 차단: 연습 판이 정해진 대로 흘러가도록 허용된 행동만 통과시킨다
    function block(e) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
    }
    function guard(e) {
        if (!tutorial || !tutorial.isActive()) return;
        const t = e.target;
        if (!t || !t.closest) return;
        const gemBtn = t.closest('#bank-tokens .gem-token-btn');
        if (gemBtn) {
            if (!(lock.gems && lock.gems.includes(gemBtn.dataset.gem))) block(e);
            return;
        }
        const buy = t.closest('.btn-card-buy');
        if (buy) { if (buy.dataset.id !== lock.buy) block(e); return; }
        const res = t.closest('.btn-card-res');
        if (res) { if (res.dataset.id !== lock.reserve) block(e); return; }
        if (t.closest('.btn-buy-reserved')) { block(e); return; }
        if (t.closest('#btn-take-tokens') && !lock.gems) block(e);
    }

    // 대상 카드를 테두리로 강조하고, 지금 누르지 않을 버튼은 흐리게 만든다
    function applyCardStyle() {
        if (!styleEl) return;
        if (!lock.show) { styleEl.textContent = ''; return; }
        const sel = '.dev-card[data-id="' + lock.show + '"]';
        const dim = lock.show === lock.buy ? '.btn-card-res' : '.btn-card-buy';
        styleEl.textContent =
            sel + ' ' + dim + '{opacity:.3;pointer-events:none;}' +
            sel + '{outline:2px solid #fde68a;outline-offset:1px;}';
    }

    function setup() {
        const SP = window.SplendorAI;
        saved = { pick: SP.pickAction, speed: ui().getSpeed() };
        aiTurn = 0;
        SP.pickAction = scriptedPick;
        ui().setSpeed(500);
        lock.gems = null; lock.buy = null; lock.reserve = null; lock.show = null;

        styleEl = document.createElement('style');
        styleEl.id = 'sp-tut-style';
        document.head.appendChild(styleEl);
        document.addEventListener('click', guard, true);

        el('setup-modal').classList.remove('open');
        el('rules-modal').classList.remove('open');
        el('log-drawer').classList.remove('open');
        ui().adopt(buildGame());
    }

    function teardown() {
        if (!saved) return;
        window.SplendorAI.pickAction = saved.pick;
        ui().setSpeed(saved.speed);
        document.removeEventListener('click', guard, true);
        if (styleEl) { styleEl.remove(); styleEl = null; }
        lock.gems = null; lock.buy = null; lock.reserve = null; lock.show = null;
        saved = null;
        ui().stopAi();
        ui().newGame(4); // 연습 판은 버리고 새 판 상태로 돌아간다
    }

    function setLock(gems, buy, reserve) {
        lock.gems = gems; lock.buy = buy || null; lock.reserve = reserve || null;
        lock.show = buy || reserve || null;
        applyCardStyle();
    }
    const clearLock = () => setLock(null, null, null);

    const steps = [
        {
            title: '스플렌더, 1분 만에 배우기',
            text: '<p>보석 토큰을 모아 <strong>개발 카드</strong>를 사고, 카드로 점점 싸게 사는 <strong>엔진 빌딩</strong> 게임이에요. <strong>15점</strong>에 먼저 닿는 쪽이 이겨요.</p>' +
                  '<p>내 차례에는 <strong>딱 한 가지</strong>만 해요: 서로 다른 보석 3개 / 같은 보석 2개 / 카드 구매 / 카드 예약.</p>' +
                  '<span class="bgt-note">나 + AI 1명(2인 판)으로 정해 둔 연습 판을 직접 해 볼게요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>'
        },
        {
            target: '.nobles-bar',
            title: '① 귀족 후원자',
            text: '<p>위쪽 <strong>귀족 타일</strong>은 각각 <strong>+3점</strong>이에요. 타일의 숫자는 필요한 <strong>보너스(카드) 개수</strong>예요.</p>' +
                  '<p>조건을 채우면 <strong>내 차례가 끝날 때 자동으로</strong> 찾아와요. 지금은 &ldquo;오닉스·다이아·사파이어 각 3&rdquo; 타일을 노려 볼게요.</p>'
        },
        {
            target: '.my-dashboard',
            title: '② 내 현황',
            text: '<p>연습 판이라 나는 이미 <strong>카드 8장</strong>이 있어요. 그래서 <strong>영구 할인 보너스</strong>가 다이아 +3, 사파이어 +3, 오닉스 +2예요.</p>' +
                  '<p>보너스 1개는 그 색 비용을 <strong>영원히 1개씩 깎아 줘요</strong>. 토큰은 아직 0개, 점수는 0/15예요.</p>'
        },
        {
            target: '.token-bank-panel',
            mode: 'wait',
            title: '③ 서로 다른 보석 3개',
            text: '<p>보석 공급처에서 <strong>서로 다른 색 3개</strong>를 하나씩 가져올 수 있어요. (황금은 못 집어요)</p>',
            hint: '<strong>다이아 · 사파이어 · 에메랄드</strong>를 눌러 고른 뒤 &lsquo;토큰 가져오기&rsquo;를 누르세요.',
            onEnter: () => setLock(['diamond', 'sapphire', 'emerald']),
            onLeave: clearLock,
            waitFor: () => game().getTotalTokens(me()) >= 3
        },
        {
            target: '.token-bank-panel',
            mode: 'wait',
            title: '④ 같은 보석 2개',
            text: '<p>한 색 <strong>2개</strong>를 집는 방법도 있어요. 단, 그 색이 공급처에 <strong>4개 이상</strong> 남아 있을 때만 가능해요.</p>' +
                  '<p>지금은 루비만 4개 남아 있어요. 다이아·사파이어처럼 3개 이하로 줄어든 색은 2개 집기가 안 돼요.</p>',
            hint: '내 차례가 되면 <strong>루비를 두 번</strong> 눌러 2개를 고른 뒤 &lsquo;토큰 가져오기&rsquo;를 누르세요.',
            onEnter: () => setLock(['ruby']),
            onLeave: clearLock,
            waitFor: () => me().tokens.ruby >= 2
        },
        {
            target: '#my-tokens-wrap',
            title: '⑤ 토큰은 최대 10개',
            text: () => '<p>지금 내 토큰은 <strong>' + game().getTotalTokens(me()) + '개</strong>예요. 황금(조커)까지 합쳐 <strong>최대 10개</strong>까지만 가질 수 있어요.</p>' +
                  '<p>차례가 끝났을 때 10개를 넘으면 초과분을 은행에 돌려줘야 해요. (이 게임은 자동으로 돌려보내요. 공식 규칙에서는 직접 골라요.)</p>' +
                  '<span class="bgt-note">그래서 쌓아 두기만 하지 말고, 때맞춰 카드를 사는 게 중요해요.</span>'
        },
        {
            target: () => '.dev-card[data-id="' + BUY_ID + '"]',
            mode: 'wait',
            title: '⑥ 카드 구매',
            text: '<p>이 카드의 비용은 <strong>에메랄드 1 + 루비 2</strong>예요. 내 토큰과 딱 맞아요! 구매하면 토큰은 은행으로 돌아가요.</p>' +
                  '<p>카드 위쪽의 <strong>◆ 흑(오닉스)</strong>이 이 카드의 영구 보너스예요.</p>',
            hint: '카드의 <strong>구매</strong> 버튼을 누르세요. (내 차례가 될 때까지 잠깐 기다려 주세요)',
            onEnter: () => setLock(null, BUY_ID, null),
            onLeave: clearLock,
            waitFor: () => me().cards.length >= OWNED.length + 1
        },
        {
            target: '.my-dashboard',
            title: '⑦ 영구 할인과 귀족 방문',
            text: () => {
                const p = me();
                const noble = p.nobles.length > 0;
                return '<p>오닉스 보너스가 <strong>+' + p.bonuses.onyx + '</strong>이 됐어요. 이제 시장의 오닉스 비용이 <strong>영구히 ' + p.bonuses.onyx + '개씩</strong> 깎여요. (예: 오닉스 3개짜리 카드는 지금 공짜예요)</p>' +
                       (noble
                           ? '<p>그 덕에 귀족(오닉스·다이아·사파이어 각 3) 조건을 채워 <strong>귀족이 방문</strong>했어요! <strong>+3점</strong>으로 점수는 <strong>' + p.vp + '점</strong>이에요.</p>'
                           : '<p>귀족은 조건을 채운 차례의 끝에 방문해요.</p>');
            }
        },
        {
            target: () => '.dev-card[data-id="' + RESERVE_ID + '"]',
            mode: 'wait',
            title: '⑧ 카드 예약',
            text: '<p>당장 못 사는 비싼 카드는 <strong>예약</strong>해 둘 수 있어요. 예약한 카드는 <strong>나만 살 수 있고</strong>, 보너스로 <strong>황금 토큰 1개</strong>를 받아요.</p>' +
                  '<p>황금은 <strong>아무 색 대신</strong> 쓸 수 있는 조커예요. 예약은 최대 3장까지예요.</p>',
            hint: '3단계 카드의 <strong>예약</strong> 버튼을 누르세요. (내 차례가 될 때까지 잠깐 기다려 주세요)',
            onEnter: () => setLock(null, null, RESERVE_ID),
            onLeave: clearLock,
            waitFor: () => me().reservedCards.length >= 1
        },
        {
            target: ['#my-tokens-wrap', '#my-reserved-wrap'],
            title: '⑨ 예약 결과',
            text: () => '<p>예약한 카드가 내 보관함에 들어왔고, 황금 토큰을 <strong>' + me().tokens.gold + '개</strong> 받았어요.</p>' +
                  '<p>예약 카드는 나중에 토큰이 모이면(황금 포함) 보관함의 <strong>구매</strong> 버튼으로 살 수 있어요.</p>'
        },
        {
            title: '⑩ 게임 끝과 동점 규칙',
            text: '<ul style="margin:0;padding-left:18px">' +
                  '<li>누군가 <strong>15점 이상</strong>이 되면, 그 <strong>라운드를 끝까지</strong> 마저 해요. (모든 사람이 같은 차례 수가 되도록)</li>' +
                  '<li>가장 높은 점수가 우승! 점수가 같으면 <strong>구매한 개발 카드가 가장 적은 사람</strong>이 이겨요.</li>' +
                  '<li>점수는 카드 점수 + 귀족 +3점이에요.</li></ul>'
        },
        {
            title: '핵심 정리',
            text: '<ul style="margin:0;padding-left:18px">' +
                  '<li>차례에 <strong>한 가지</strong>: 3색 / 같은 색 2개(4개 이상일 때) / 구매 / 예약.</li>' +
                  '<li>토큰은 <strong>최대 10개</strong>.</li>' +
                  '<li>카드는 <strong>영구 할인</strong>이 되고, 모으면 <strong>귀족(+3점)</strong>이 와요.</li>' +
                  '<li><strong>15점</strong>에서 라운드를 마치고 끝, 동점이면 <strong>카드가 적은 쪽</strong> 승리!</li></ul>',
            nextLabel: '진짜 게임 시작'
        }
    ];

    function create() {
        if (tutorial) return tutorial;
        tutorial = window.BGTutorial.create({
            storageKey: STORAGE_KEY,
            steps,
            onStart: setup,
            onExit: () => {
                teardown();
                el('setup-modal').classList.add('open');
            }
        });
        return tutorial;
    }

    function launch() {
        if (!window.BGTutorial || !window.SplendorUI || !window.SplendorEngine) return;
        const t = create();
        if (t.isActive()) return;
        const g = game();
        const inProgress = g && !g.isGameOver && g.log.length > 1;
        if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
        document.querySelectorAll('.bgt-offer').forEach(n => n.remove());
        t.start();
    }

    window.SplendorTutorial = { start: launch };

    function wire() {
        ['tutorial-btn', 'tutorial-setup-btn'].forEach(id => {
            const b = el(id);
            if (b) b.addEventListener('click', launch);
        });
        if (window.BGTutorial) {
            window.BGTutorial.offer(create(), { text: '정해진 연습 판을 직접 해 보며 스플렌더 규칙을 1분 만에 배워 볼 수 있어요.' });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', wire);
    } else {
        wire();
    }
})();
