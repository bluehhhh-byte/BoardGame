// #03 라이어스 다이스 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 나 + AI 2명, 주사위 눈과 AI의 입찰을 정해 둔 한 라운드를 실제 엔진으로 진행합니다.
(function () {
    'use strict';

    const STORAGE_KEY = 'boardgame-tutorial-liars-dice-v1';
    const ME = 0;
    // 정해진 주사위: 나 [1,3,3,5,6] / 보어 [2,3,4,4,6] / 리타 [2,5,5,6,6]
    //  → 3은 (3,3,3,1) 4개, 4는 (4,4,1) 3개
    const DICE_SCRIPT = [1, 3, 3, 5, 6, 2, 3, 4, 4, 6, 2, 5, 5, 6, 6];

    document.addEventListener('DOMContentLoaded', () => {
        const game = window.game;
        const LD = window.LiarsDiceGame;
        if (!game || !LD || !window.BGTutorial) return;

        const lock = { onlyBid: null, noBid: false };
        let saved = null;

        const el = id => document.getElementById(id);
        function openModal(id) { el(id).classList.add('open'); }
        function closeModal(id) { el(id).classList.remove('open'); }
        const me = () => game.players[ME];
        const isMyTurn = () => game.state === 'BIDDING' && game.activePlayerIndex === ME;

        // 연습용 AI: 직전 입찰자가 나이면 수량+1, 그다음 AI는 같은 수량에서 눈만 올린다
        function scriptedChoose(g, player) {
            const prev = g.currentBid;
            if (!prev) return { type: 'CHALLENGE' };
            if (player.id === 1 && g.isValidBidFor(1, prev.quantity + 1, prev.face)) {
                return { type: 'BID', quantity: prev.quantity + 1, face: prev.face };
            }
            if (player.id === 2 && g.isValidBidFor(2, prev.quantity, prev.face + 1)) {
                return { type: 'BID', quantity: prev.quantity, face: prev.face + 1 };
            }
            return { type: 'CHALLENGE' };
        }

        function setup() {
            saved = { choose: window.ldAI.chooseAction, speed: window.gameSpeed };
            window.ldAI.chooseAction = scriptedChoose;
            window.gameSpeed = 'normal';

            const origBid = game.placeBid.bind(game);
            game.placeBid = (id, q, f) => {
                if (id === ME) {
                    if (lock.noBid) return false;
                    if (lock.onlyBid && (q !== lock.onlyBid.q || f !== lock.onlyBid.f)) return false;
                }
                return origBid(id, q, f);
            };

            ['setup-modal', 'rules-modal', 'reveal-modal', 'game-over-modal'].forEach(closeModal);
            el('log-drawer').classList.remove('open');
            el('game-log-list').innerHTML = '';

            // 시작할 때만 주사위 눈을 정해진 값으로 굴린다
            const realRandom = Math.random;
            let i = 0;
            Math.random = () => ((DICE_SCRIPT[i++ % DICE_SCRIPT.length] - 1) + 0.5) / 6;
            lock.onlyBid = { q: 4, f: 3 };
            lock.noBid = false;
            try {
                game.startNewGame({
                    seats: [
                        { name: '플레이어 (나)', isHuman: true },
                        { name: '선원 보어', isHuman: false, personality: 'calculator' },
                        { name: '밀수꾼 리타', isHuman: false, personality: 'bluffer' }
                    ],
                    useCalza: false
                });
            } finally {
                Math.random = realRandom;
            }
        }

        function teardown() {
            if (!saved) return;
            window.ldAI.chooseAction = saved.choose;
            window.gameSpeed = saved.speed;
            delete game.placeBid;
            lock.onlyBid = null;
            lock.noBid = false;
            game.clearTimers();
            game.state = 'LOBBY';
            saved = null;
        }

        function lastBidText() {
            const b = game.currentBid;
            if (!b) return '';
            const who = game.players[b.playerId];
            return '<strong>' + who.name + '</strong>의 <strong>' + b.quantity + ' × ' + b.face + '</strong>';
        }

        const steps = [
            {
                title: '라이어스 다이스, 1분 만에 배우기',
                text: '<p>컵 속 주사위를 <strong>나만 볼 수 있는</strong> 블러핑 게임이에요.</p>' +
                      '<p>테이블 전체에 &ldquo;<strong>이 눈이 이만큼 있다</strong>&rdquo;고 주장하고, 못 믿겠으면 <strong>&ldquo;거짓말!&rdquo;</strong>을 외쳐요. 틀린 쪽이 주사위를 잃고, <strong>마지막까지 남은 사람이 우승!</strong></p>' +
                      '<span class="bgt-note">나 + AI 2명, 한 라운드만 직접 해 볼게요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>'
            },
            {
                target: '#my-dice',
                title: '① 내 컵 속 주사위',
                text: '<p>이게 <strong>내 주사위 5개</strong>예요. 나만 볼 수 있어요.</p>' +
                      '<p>내 주사위: <strong>1, 3, 3, 5, 6</strong></p>'
            },
            {
                target: '#opponents-strip',
                title: '② 상대 컵은 비밀',
                text: '<p>상대 주사위는 <strong>몇 개인지만</strong> 알 수 있고, 눈은 몰라요. 모두 합쳐 <strong>15개</strong>가 테이블에 있어요.</p>' +
                      '<p>내 주사위와 입찰 기록으로 상대가 뭘 갖고 있을지 추리하는 게임이에요.</p>'
            },
            {
                target: ['#my-dice', '#wild-note'],
                title: '③ 1은 만능!',
                text: '<p><strong>1(에이스)은 만능</strong>이에요. 2~6을 셀 때 1도 그 눈으로 쳐요.</p>' +
                      '<p>내 컵에는 <strong>3이 2개 + 만능 1이 1개 = 3을 3개</strong> 가진 셈이에요.</p>'
            },
            {
                target: '#bid-controls',
                mode: 'wait',
                title: '④ 첫 입찰하기',
                text: '<p>내가 가진 3이 3개, 나머지 10개 주사위에서 3(또는 1)이 평균 3개쯤 더 나와요. 그러니 <strong>&ldquo;3이 4개 이상&rdquo;</strong>은 꽤 안전한 주장이에요.</p>',
                hint: '수량을 <strong>4</strong>로 올리고 눈은 <strong>3</strong>을 고른 뒤 입찰하세요.',
                onEnter: () => { lock.onlyBid = { q: 4, f: 3 }; lock.noBid = false; },
                waitFor: () => {
                    const done = game.bidHistory.some(h => h.type === 'BID' && h.playerId === ME);
                    if (done) lock.noBid = true;
                    return done;
                }
            },
            {
                target: '#opponents-strip',
                mode: 'wait',
                title: '상대가 올려요',
                text: '<p>다음 사람은 <strong>수량을 올리거나</strong>, <strong>같은 수량에서 더 높은 눈</strong>으로 올려야 해요. 못 믿겠으면 도전!</p>',
                hint: '잠시만 기다려 주세요.',
                delay: 700,
                waitFor: () => isMyTurn() && game.currentBid && game.currentBid.playerId !== ME
            },
            {
                target: ['#bid-board', '#probability-meter'],
                title: '⑤ 이 주장, 믿을까?',
                text: () => {
                    const b = game.currentBid;
                    if (!b) return '<p>입찰을 기다리는 중이에요…</p>';
                    const p = Math.round(LD.bidTruthProbability(me().dice, game.getTotalDice(), b.quantity, b.face) * 100);
                    const mine = LD.countFace(me().dice, b.face);
                    return '<p>마지막 주장은 ' + lastBidText() + '예요.</p>' +
                           '<p>내 컵에는 ' + b.face + '이(가) 만능 포함 <strong>' + mine + '개</strong>뿐이에요. 나머지 10개에서 <strong>' + Math.max(0, b.quantity - mine) + '개 이상</strong>이 나와야 하는데, 그럴 확률은 <strong>약 ' + p + '%</strong>예요.</p>' +
                           '<span class="bgt-note">위의 막대가 이 확률을 실시간으로 보여 줘요. (상단 &lsquo;확률 힌트&rsquo; 버튼으로 끌 수 있어요)</span>';
                },
                onEnter: () => { lock.noBid = true; lock.onlyBid = null; }
            },
            {
                target: '#challenge-btn',
                mode: 'wait',
                title: '⑥ 거짓말!',
                text: '<p>확률이 낮은 주장이라면 <strong>&ldquo;거짓말!&rdquo;</strong>을 외쳐 도전할 수 있어요. 도전하면 모든 컵을 열어요.</p>' +
                      '<p>주장이 <strong>맞으면 도전한 사람</strong>이, <strong>틀리면 입찰한 사람</strong>이 주사위 1개를 잃어요.</p>',
                hint: '&lsquo;거짓말!&rsquo; 버튼을 눌러 보세요.',
                waitFor: () => game.state === 'REVEAL'
            },
            {
                target: '#reveal-table',
                title: '컵 공개!',
                text: () => {
                    const r = game.lastReveal;
                    if (!r) return '<p>컵을 여는 중이에요…</p>';
                    const loser = r.loserId !== null ? game.players[r.loserId] : null;
                    return '<p>모든 주사위를 열어 보니 ' + r.bid.face + '(만능 1 포함)은 <strong>' + r.count + '개</strong>예요. 주장은 ' + r.bid.quantity + '개였죠.</p>' +
                           '<p>' + (r.success ? '<strong>도전 성공!</strong> 주장이 거짓이었어요.' : '<strong>도전 실패!</strong> 주장이 사실이었어요.') +
                           (loser ? ' <strong>' + loser.name + '</strong>이(가) 주사위 1개를 잃어요.' : '') + '</p>' +
                           '<span class="bgt-note">밝게 빛나는 주사위가 센 주사위예요. 1(만능)도 함께 세어져요. 진 사람이 다음 라운드를 시작해요.</span>';
                }
            },
            {
                title: '⑦ 알아두면 좋은 규칙',
                text: '<ul style="margin:0;padding-left:18px">' +
                      '<li><strong>1을 직접 부를 때</strong>는 직전 수량의 <strong>절반(올림)</strong>이면 돼요. (5개 → 3개)</li>' +
                      '<li><strong>1에서 다른 눈으로</strong> 바꿀 땐 <strong>수량 ×2 + 1</strong> 이상이어야 해요.</li>' +
                      '<li>첫 입찰은 1로 시작할 수 없어요. (주사위가 1개 남았을 땐 가능)</li>' +
                      '<li>옵션 <strong>&lsquo;정확히!&rsquo;</strong>를 켜면 직전 입찰이 딱 맞는다고 외칠 수 있어요. 맞히면 주사위 1개 회복!</li></ul>'
            },
            {
                title: '핵심 정리',
                text: '<ul style="margin:0;padding-left:18px">' +
                      '<li>내 컵은 나만 봐요. <strong>전체 주사위</strong>에 대해 주장해요.</li>' +
                      '<li>다음 사람은 <strong>올리거나</strong> <strong>&ldquo;거짓말!&rdquo;</strong>.</li>' +
                      '<li><strong>1은 만능</strong>이라 생각보다 많이 나와요.</li>' +
                      '<li>틀린 쪽이 주사위를 잃고, <strong>마지막 1명이 우승!</strong></li></ul>',
                nextLabel: '진짜 게임 시작'
            }
        ];

        const tutorial = window.BGTutorial.create({
            storageKey: STORAGE_KEY,
            steps,
            onStart: setup,
            onExit: () => {
                teardown();
                ['reveal-modal', 'game-over-modal'].forEach(closeModal);
                openModal('setup-modal');
            }
        });
        window.ldTutorial = tutorial;

        function launch() {
            if (tutorial.isActive()) return;
            const inProgress = game.players && game.players.length > 0 && game.state !== 'LOBBY' && game.state !== 'GAME_OVER';
            if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
            document.querySelectorAll('.bgt-offer').forEach(n => n.remove());
            tutorial.start();
        }

        ['tutorial-btn', 'tutorial-setup-btn'].forEach(id => {
            const b = el(id);
            if (b) b.addEventListener('click', launch);
        });

        window.BGTutorial.offer(tutorial, { text: '정해진 한 라운드를 직접 해 보며 규칙을 1분 만에 배워 볼 수 있어요.' });
    });
})();
