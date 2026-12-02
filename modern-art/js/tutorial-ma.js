// #05 모던아트 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 나 + AI 2명, 손패와 AI의 입찰을 정해 둔 한 라운드를 실제 엔진/화면으로 진행합니다.
(function () {
    'use strict';
    if (typeof document === 'undefined' || !window.BGTutorial || !window.ModernArtEngine) return;

    const STORAGE_KEY = 'boardgame-tutorial-modern-art-v1';
    const ENG = window.ModernArtEngine;
    const ME = 0;
    const MY_BID = 10000;        // 일주 경매에서 입찰 칸에 미리 채워 두는 금액
    const MIN_BID = 9000;        // 이 금액 미만이면 경매사(알렉스)가 $8,000로 가져가므로 연습에서는 막는다
    const ARTIST_KO = { lite: '라이트 메탈', yoko: '요코', christin: '크리스틴 P', karl: '칼 지터', krypto: '크립토' };
    const TYPE_KO = { open: '공개 경매', once: '일주 경매', sealed: '비공개 경매', fixed: '고정가 경매', double: '더블 경매' };

    // 연습 판 AI의 입찰 한도: BIDS[경매사 번호][AI 번호]
    //  0번(나)의 공개 경매: 알렉스 $25,000 / 베아트리스 $20,000까지
    //  1번(알렉스)의 일주 경매: 베아트리스 $6,000, 알렉스 본인 $8,000
    //  2번(베아트리스)의 고정가 경매: 베아트리스가 $12,000를 제시
    const BIDS = {
        0: { 1: 25000, 2: 20000 },
        1: { 1: 8000, 2: 6000 },
        2: { 1: 10000, 2: 12000 }
    };

    const lock = { cards: [], buttons: [], minBid: 0 };
    const state = { sales: [], prefilled: false, cards: {} };
    let saved = null;

    const el = id => document.getElementById(id);
    const ui = () => window.ModernArtUI;
    const game = () => ui().getGame();
    const money = n => '$' + n.toLocaleString();
    const artistName = id => ARTIST_KO[id];

    function setLock(cards, buttons, minBid) {
        lock.cards = cards || [];
        lock.buttons = buttons || [];
        lock.minBid = minBid || 0;
    }

    // 정해진 손패와 출품 현황으로 시작하는 3인 연습 판 (실제 엔진 인스턴스)
    function buildPracticeGame() {
        const g = new ENG.ModernArtGame({
            playerCount: 3,
            seed: 20240501,
            playerNames: ['나 (플레이어)', 'AI 알렉스', 'AI 베아트리스']
        });
        g.manualSeats.add(0);
        const pool = g.deck.concat(...g.players.map(p => p.hand));
        const used = new Set();
        const take = (artist, type) => {
            const c = pool.find(x => x.artist === artist && x.type === type && !used.has(x.id));
            used.add(c.id);
            return c;
        };
        state.cards = {
            first: take('krypto', 'open'),      // 내가 처음 내놓을 그림 (공개 경매)
            fifth: take('krypto', 'once'),      // 크립토의 5번째 그림
            alex: take('karl', 'once'),         // 알렉스의 일주 경매
            bea: take('karl', 'fixed')          // 베아트리스의 고정가 경매
        };
        g.players[0].hand = [state.cards.first, state.cards.fifth, take('yoko', 'double'), take('lite', 'fixed'), take('christin', 'sealed')];
        g.players[1].hand = [state.cards.alex, take('lite', 'open')];
        g.players[2].hand = [take('christin', 'open'), state.cards.bea];
        g.deck = pool.filter(c => !used.has(c.id));
        // 라운드 중반에서 시작: 이미 크립토 3점, 칼 지터 2점, 요코 1점이 출품된 상태
        g.roundPlayed = { lite: 0, yoko: 1, christin: 0, karl: 2, krypto: 3 };
        g.log = [];
        g.recordLog('연습 판 시작: 라운드 중반 (크립토 3점 · 칼 지터 2점 · 요코 1점 출품됨).');

        const origResolve = g.resolveAuction.bind(g);
        g.resolveAuction = (winnerId, price) => {
            const a = g.currentAuction;
            if (a) state.sales.push({ auctioneerId: a.auctioneerId, winnerId, price, artist: a.artist, type: a.type });
            return origResolve(winnerId, price);
        };
        return g;
    }

    function setup() {
        const AI = window.ModernArtAI;
        saved = { pick: AI.pickCardToAuction, bid: AI.getBidDecision, speed: ui().getSpeed() };
        state.sales = [];
        state.prefilled = false;
        setLock([], []);

        AI.pickCardToAuction = (g, idx) => {
            const want = idx === 1 ? state.cards.alex : idx === 2 ? state.cards.bea : null;
            const hand = g.players[idx].hand;
            return hand.find(c => want && c.id === want.id) || hand[0] || null;
        };
        AI.getBidDecision = (g, idx) => {
            const a = g.currentAuction;
            return a && BIDS[a.auctioneerId] ? (BIDS[a.auctioneerId][idx] || 0) : 0;
        };

        ['setup-modal', 'rules-modal', 'victory-modal'].forEach(id => el(id).classList.remove('open'));
        el('log-drawer').classList.remove('open');
        ui().setSpeed(350);
        ui().setGame(buildPracticeGame());
        ui().renderAll();
        document.addEventListener('click', onClickCapture, true);
    }

    function teardown() {
        document.removeEventListener('click', onClickCapture, true);
        if (saved) {
            window.ModernArtAI.pickCardToAuction = saved.pick;
            window.ModernArtAI.getBidDecision = saved.bid;
            ui().setSpeed(saved.speed);
            saved = null;
        }
        setLock([], []);
        ui().clearTimers();
    }

    // 연습 중에는 지금 단계에서 허용한 행동만 통과시킨다 (흐름을 항상 같게 유지)
    function block(e) {
        e.stopPropagation();
        e.preventDefault();
    }
    function onClickCapture(e) {
        if (!tutorial.isActive() || !e.target.closest) return;
        if (e.target.closest('.bgt-root')) return;
        const card = e.target.closest('.hand-card-item');
        if (card) {
            if (lock.cards.indexOf(card.dataset.id) === -1) block(e);
            return;
        }
        const btn = e.target.closest('#auction-active-stage button');
        if (!btn) return;
        if (lock.buttons.indexOf(btn.id) === -1) return block(e);
        if (btn.id === 'btn-submit-bid' && ui().getBidInput() < lock.minBid) block(e);
    }

    function auctionLine() {
        const a = game().currentAuction;
        if (!a) return '';
        return '<strong>' + game().players[a.auctioneerId].name + '</strong>가 <strong>' + artistName(a.artist) + '</strong> 그림을 ' +
            '<strong>' + TYPE_KO[a.type] + '</strong>로 올렸어요.';
    }
    const waitingText = '<p>다음 경매사가 그림을 고르고 있어요…</p>';

    const steps = [
        {
            title: '모던아트, 1분 만에 배우기',
            text: '<p>화가 5명의 그림을 <strong>경매</strong>로 사고팔아, <strong>4라운드가 끝났을 때 현금이 가장 많은 사람</strong>이 우승해요. 모두 <strong>$100,000</strong>로 시작해요.</p>' +
                  '<p>나 + AI 2명으로 경매를 직접 해 볼게요. AI의 입찰은 미리 정해져 있어요.</p>' +
                  '<span class="bgt-note">언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
            onEnter: () => setLock([], [])
        },
        {
            target: '#price-board-grid',
            title: '① 화가 시세판',
            text: '<p>화가는 5명이에요. 칸마다 <strong>이번 라운드 출품 수</strong>와 <strong>누적 시세</strong>가 보여요. 연습 판은 크립토 3점, 칼 지터 2점, 요코 1점이 이미 출품된 상태로 시작해요.</p>' +
                  '<p><strong>어떤 화가의 5번째 그림이 나오면 라운드가 즉시 끝나요.</strong> 그때 가장 많이 출품된 화가부터 <strong>1위 +$30k, 2위 +$20k, 3위 +$10k</strong>가 시세에 더해지고, 시세는 다음 라운드에도 <strong>계속 누적</strong>돼요.</p>'
        },
        {
            target: '#my-hand-row',
            title: '② 경매 방식 5가지',
            text: '<p>그림 카드마다 <strong>경매 방식</strong>이 적혀 있어요. 내 손패에 다 있어요. (옆으로 밀어 보세요.)</p>' +
                  '<ul style="margin:0;padding-left:18px">' +
                  '<li><strong>공개</strong>: 누구나 자유롭게 호가, 최고가가 낙찰.</li>' +
                  '<li><strong>일주</strong>: 경매사 다음 사람부터 한 바퀴, 각자 딱 한 번만 입찰 또는 패스. 경매사는 마지막.</li>' +
                  '<li><strong>비공개</strong>: 모두 금액을 몰래 정해 동시에 공개, 최고가가 낙찰.</li>' +
                  '<li><strong>고정가</strong>: 경매사가 가격을 정하고 돌아가며 사거나 패스. 아무도 안 사면 경매사가 그 가격에 사요.</li>' +
                  '<li><strong>더블</strong>: 같은 화가 그림 2점을 묶어 경매 (방식은 두 번째 그림을 따라요).</li></ul>'
        },
        {
            target: () => '.hand-card-item[data-id="' + state.cards.first.id + '"]',
            mode: 'wait',
            title: '③ 내 차례: 그림 내놓기',
            text: '<p>내 차례에는 손패의 그림 한 장을 골라 <strong>경매에 올려요</strong>. 이 카드는 <strong>크립토</strong>의 <strong>공개 경매</strong>예요.</p>' +
                  '<p>크립토는 이미 3점 나왔으니 이게 <strong>4번째</strong>예요.</p>',
            hint: '빛나는 <strong>크립토 · 공개 경매</strong> 카드를 눌러 출품하세요.',
            onEnter: () => setLock([state.cards.first.id], []),
            waitFor: () => Boolean(game().currentAuction && game().currentAuction.auctioneerId === ME)
        },
        {
            target: () => (game().currentAuction ? ['#current-high-bid', '.bid-control-box'] : '#auction-active-stage'),
            mode: 'wait',
            title: '④ 남이 사게 하세요',
            text: '<p>그림을 내놓은 나는 <strong>경매사(파는 쪽)</strong>예요. 다른 사람이 낙찰받으면 대금은 <strong>전부 경매사(나)</strong>에게 와요.</p>' +
                  '<p>내가 직접 사면 돈을 <strong>은행에 내야</strong> 해서 이득이 없어요. 그래서 나는 입찰하지 않고 AI들이 서로 올리게 둬요.</p>',
            hint: '<strong>패스 (경매 마감)</strong>을 눌러 AI들의 입찰을 받아 보세요.',
            onEnter: () => setLock([], ['btn-pass-bid']),
            waitFor: () => state.sales.length >= 1
        },
        {
            target: '#my-money-val',
            title: '⑤ 돈은 경매사에게',
            text: () => {
                const s = state.sales[0];
                if (!s) return '<p>정산 중이에요…</p>';
                return '<p>AI들이 서로 올린 끝에 <strong>' + game().players[s.winnerId].name + '</strong>가 <strong>' + money(s.price) + '</strong>에 낙찰받았어요. 그 돈은 경매사인 <strong>나</strong>에게 들어왔어요. 내 현금: <strong>' + money(game().players[ME].money) + '</strong>.</p>' +
                       '<span class="bgt-note">경매사가 자기 그림을 직접 낙찰받으면 대금은 은행으로 가요.</span>';
            },
            onEnter: () => setLock([], [])
        },
        {
            target: () => (game().currentAuction ? ['#current-high-bid', '.bid-control-box'] : '#opponents-strip'),
            mode: 'wait',
            title: '⑥ 일주 경매: 한 번뿐인 기회',
            text: () => {
                if (!game().currentAuction) return waitingText;
                const a = game().currentAuction;
                return '<p>' + auctionLine() + ' 경매사 다음 사람(베아트리스)이 먼저 <strong>' + money(a.highestBid) + '</strong>을 불렀고, 이제 <strong>나</strong>에게 딱 <strong>한 번</strong> 기회가 왔어요. 경매사(알렉스)는 마지막에 결정해요.</p>' +
                       '<p>낙찰받으면 대금은 <strong>경매사 알렉스</strong>에게 가요. 입찰 금액을 <strong>' + money(MY_BID) + '</strong>로 미리 맞춰 뒀어요. (연습에서는 ' + money(MIN_BID) + ' 이상만 가능해요.)</p>';
            },
            hint: '<strong>입찰하기</strong>를 누르세요.',
            onEnter: () => {
                state.prefilled = false;
                setLock([], ['btn-bid-step-up', 'btn-bid-step-up5', 'btn-bid-step-down', 'btn-bid-step-down5', 'btn-submit-bid'], MIN_BID);
            },
            waitFor: () => {
                const a = game().currentAuction;
                if (a && !state.prefilled && a.auctioneerId === 1) {
                    ui().setBidInput(MY_BID);
                    state.prefilled = true;
                }
                return state.sales.length >= 2;
            }
        },
        {
            target: ['#my-gallery-row', '#my-money-val'],
            title: '⑦ 소장품이 늘었어요',
            text: () => {
                const s = state.sales[1];
                if (!s) return '<p>정산 중이에요…</p>';
                return '<p>경매사 알렉스도 나보다 높게 부르지 못해서, 내가 <strong>' + money(s.price) + '</strong>에 <strong>' + artistName(s.artist) + '</strong> 그림을 낙찰받았어요. 대금은 알렉스에게 갔고, 내 현금은 <strong>' + money(game().players[ME].money) + '</strong>.</p>' +
                       '<p>낙찰받은 그림은 <strong>소장품</strong>이 되고, <strong>라운드가 끝날 때 미술관에 팔려요</strong>. 값은 그때의 시세로 정해져요.</p>';
            },
            onEnter: () => setLock([], [])
        },
        {
            target: () => (game().currentAuction ? ['#current-high-bid', '.bid-actions-row'] : '#opponents-strip'),
            mode: 'wait',
            title: '⑧ 고정가 경매: 살까 말까',
            text: () => {
                const a = game().currentAuction;
                if (!a) return waitingText;
                return '<p>' + auctionLine() + ' 경매사가 가격을 <strong>' + money(a.fixedPrice) + '</strong>로 정했고, 나는 <strong>사거나 패스</strong>할 수 있어요. 내가 패스하면 다음 사람에게 넘어가고, 아무도 안 사면 경매사가 그 가격에 직접 사요.</p>' +
                       '<p>칼 지터는 벌써 3점 나왔고 이게 <strong>4번째</strong>예요. 인기 화가가 될 테니 사 두면 이득일 거예요.</p>';
            },
            hint: '<strong>즉시 구매</strong> 버튼을 누르세요.',
            onEnter: () => setLock([], ['btn-buy-fixed']),
            waitFor: () => state.sales.length >= 3
        },
        {
            target: () => '.hand-card-item[data-id="' + state.cards.fifth.id + '"]',
            mode: 'wait',
            title: '⑨ 5번째 그림 = 라운드 끝',
            text: () => '<p>이제 크립토가 <strong>' + game().roundPlayed.krypto + '점</strong> 나왔어요. 한 장 더 내면 <strong>5번째</strong>예요!</p>' +
                        '<p>5번째 그림은 <strong>경매 없이 버려지고</strong>, 그 즉시 라운드가 끝나요. (출품 수에는 포함돼요.)</p>',
            hint: '빛나는 <strong>크립토</strong> 카드를 눌러 출품하세요.',
            onEnter: () => setLock([state.cards.fifth.id], []),
            waitFor: () => game().round === 2
        },
        {
            target: '#price-board-grid',
            title: '⑩ 순위와 시세',
            text: () => {
                const g = game();
                const ranked = ENG.ARTISTS.filter(a => g.roundValues[a.id][0] > 0)
                    .sort((a, b) => g.roundValues[b.id][0] - g.roundValues[a.id][0]);
                const list = ranked.map((a, i) => (i + 1) + '위 <strong>' + ARTIST_KO[a.id] + '</strong> +$' + g.roundValues[a.id][0] + 'k').join(', ');
                return '<p>1라운드 결과: ' + list + '. 나머지 화가는 시세가 오르지 않아요.</p>' +
                       '<p>시세는 각 칸의 <strong>R1</strong>에 기록되고 <strong>다음 라운드로 이어져요</strong>. 예를 들어 크립토가 2라운드에도 1위면 시세는 $30k + $30k = <strong>$60k</strong>!</p>';
            },
            onEnter: () => setLock([], [])
        },
        {
            target: ['#my-money-val', '#my-gallery-row'],
            title: '⑪ 미술관 매각',
            text: () => {
                const g = game();
                const karl = g.getArtistCumulativePrice('karl') * 1000;
                const paid = state.sales.filter(s => s.winnerId === ME).reduce((sum, s) => sum + s.price, 0);
                return '<p>라운드가 끝나며 소장품이 <strong>미술관에 팔렸어요</strong>. 내 칼 지터 그림 2점은 시세 <strong>' + money(karl) + '</strong>씩에 팔렸어요. 둘을 합쳐 <strong>' + money(paid) + '</strong>에 샀으니 이익이 났죠! 현금: <strong>' + money(g.players[ME].money) + '</strong>.</p>' +
                       '<p><strong>3위 안에 못 든 화가의 그림은 한 푼도 못 받아요.</strong> 팔린 소장품은 사라지고, 손패에 남은 카드는 다음 라운드로 이어져요.</p>';
            }
        },
        {
            title: '핵심 정리',
            text: '<ul style="margin:0;padding-left:18px">' +
                  '<li>내 차례엔 그림 한 장을 <strong>경매</strong>에 올려요. 방식은 카드에 적혀 있어요.</li>' +
                  '<li>낙찰 대금은 <strong>경매사에게</strong>, 경매사 본인이 사면 <strong>은행으로</strong>.</li>' +
                  '<li>화가의 <strong>5번째 그림</strong>이 나오면 그 라운드 끝 (그 그림은 경매 안 함).</li>' +
                  '<li>출품 <strong>1·2·3위 화가</strong>가 +$30k/+$20k/+$10k, 시세는 <strong>누적</strong>.</li>' +
                  '<li><strong>4라운드 후 현금이 가장 많은 사람</strong>이 우승!</li></ul>',
            nextLabel: '진짜 게임 시작'
        }
    ];

    // 목표를 달성한 순간 잠금을 풀어 두어, 다음 단계로 넘어가는 동안 다른 행동이 끼어들지 못하게 한다
    steps.forEach(s => {
        if (typeof s.waitFor !== 'function') return;
        const inner = s.waitFor;
        s.waitFor = api => {
            const done = inner(api);
            if (done) setLock([], []);
            return done;
        };
    });

    const tutorial = window.BGTutorial.create({
        storageKey: STORAGE_KEY,
        steps,
        onStart: setup,
        onExit: () => {
            teardown();
            el('victory-modal').classList.remove('open');
            ui().newGame(4);
            ui().openSetup();
        }
    });
    window.maTutorial = tutorial;

    function launch() {
        if (tutorial.isActive()) return;
        const g = ui() && ui().getGame();
        // 아직 아무 경매도 시작하지 않은 새 판이면 확인 없이 바로 시작
        const untouched = g && !g.currentAuction && g.round === 1 &&
            Object.keys(g.roundPlayed).every(k => g.roundPlayed[k] === 0) && g.players.every(p => p.money === 100000);
        const inProgress = g && !g.isGameOver && !untouched && !el('setup-modal').classList.contains('open');
        if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
        document.querySelectorAll('.bgt-offer').forEach(n => n.remove());
        tutorial.start();
    }

    window.ModernArtTutorial = { start: launch };

    const btn = el('tutorial-btn');
    if (btn) btn.addEventListener('click', launch);

    window.BGTutorial.offer(tutorial, { text: '정해진 한 라운드를 직접 해 보며 경매 규칙을 1분 만에 배워 볼 수 있어요.' });
})();
