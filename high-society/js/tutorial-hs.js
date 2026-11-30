// #02 하이 소사이어티 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 3명(나 + AI 2명), 카드 4장짜리 연습 판을 실제 엔진으로 진행합니다. AI는 정해진 대로만 움직입니다.
(function () {
    'use strict';

    const STORAGE_KEY = 'boardgame-tutorial-high-society-v1';
    const ME = 0;

    document.addEventListener('DOMContentLoaded', () => {
        const game = window.game;
        if (!game || !window.BGTutorial) return;

        const lock = { noBid: false, noPass: false };
        let saved = null; // 연습 중 임시로 바꾼 것들 (종료 시 복원)
        let lastSettled = null;

        const fmt = n => Number(n || 0).toLocaleString('en-US') + ' F';
        const me = () => game.players[ME];

        function openModal(id) { document.getElementById(id).classList.add('open'); }
        function closeModal(id) { document.getElementById(id).classList.remove('open'); }

        // 연습용 AI: 정해진 규칙대로만 행동해서 매번 같은 흐름이 되도록 한다
        function scriptedChoose(g, player) {
            if (g.state === 'AVOID_AUCTION') return { type: 'PASS' };
            if (g.currentCard && g.currentCard.kind === 'prestige' && player.id === 1) {
                if (g.highestBid < 8000 && player.hand.includes(8000)) {
                    return { type: 'BID', cards: [8000] };
                }
            }
            return { type: 'PASS' };
        }

        function setup() {
            saved = {
                choose: window.hsAI.chooseAction,
                onSettled: window.onHSAuctionSettled,
                speed: window.gameSpeed
            };
            lastSettled = null;
            window.hsAI.chooseAction = scriptedChoose;
            window.gameSpeed = 'normal';

            const prevSettled = saved.onSettled;
            window.onHSAuctionSettled = (info, g) => {
                lastSettled = { name: info.recipient.name, id: info.recipient.id, card: info.card, paid: info.paidAmount };
                if (typeof prevSettled === 'function') prevSettled(info, g);
            };

            const origBid = game.placeBid.bind(game);
            const origPass = game.passTurn.bind(game);
            game.placeBid = (id, cards) => (lock.noBid && id === ME) ? false : origBid(id, cards);
            game.passTurn = id => (lock.noPass && id === ME) ? false : origPass(id);

            ['setup-modal', 'rules-modal', 'game-over-modal', 'fauxpas-modal'].forEach(closeModal);
            document.getElementById('log-drawer').classList.remove('open');
            document.getElementById('game-log-list').innerHTML = '';

            const byId = {};
            window.HS_STATUS_DECK.forEach(c => { byId[c.id] = { ...c }; });
            lock.noBid = false;
            lock.noPass = true;
            game.startNewGame({
                seats: [
                    { name: '플레이어 (나)', isHuman: true },
                    { name: '마담 보몽', isHuman: false, personality: 'showoff' },
                    { name: '모로 백작', isHuman: false, personality: 'survivor' }
                ],
                customDeck: [byId['lux-7'], byId['disgrace-passe'], byId['prestige-1'], byId['disgrace-scandale']]
            });
            // 연습용: 종료 카드가 이미 2장 공개된 것으로 치고, 이 판의 마지막 경매가 3번째 종료 카드가 되게 한다
            game.triggersRevealed = 2;
            if (typeof window.onHSStateChange === 'function') window.onHSStateChange(game);
        }

        function teardown() {
            if (!saved) return;
            window.hsAI.chooseAction = saved.choose;
            window.onHSAuctionSettled = saved.onSettled;
            window.gameSpeed = saved.speed;
            delete game.placeBid;
            delete game.passTurn;
            lock.noBid = false;
            lock.noPass = false;
            game.clearTimers();
            game.state = 'LOBBY';
            saved = null;
        }

        function myScoreLine() {
            const sc = game.computePlayerScore(me());
            const parts = ['명품 합 ' + sc.rawLuxury];
            if (sc.hasPasse) parts.push('Passé −5');
            if (sc.prestigeCount > 0) parts.push('명예 ×' + Math.pow(2, sc.prestigeCount));
            if (sc.hasScandale) parts.push('Scandale ÷2');
            return parts.join(' → ') + ' = <strong>' + sc.finalScore + '점</strong>';
        }

        function cardIs(id) { return game.currentCard && game.currentCard.id === id; }
        function settledPassed(id) {
            return game.state === 'GAME_OVER' || (game.currentCard && game.currentCard.id !== id);
        }

        const steps = [
            {
                title: '하이 소사이어티, 1분 만에 배우기',
                text: '<p>경매로 <strong>명품 카드</strong>를 사 모아 점수를 높이는 게임이에요.</p>' +
                      '<p>단, 게임이 끝났을 때 <strong>남은 돈이 가장 적은 사람은 점수가 아무리 높아도 탈락</strong>해요. 돈을 쓰되, 너무 많이 쓰면 안 되죠.</p>' +
                      '<span class="bgt-note">나 + AI 2명, 카드 4장짜리 연습 판을 직접 해 볼게요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>'
            },
            {
                target: '#easel-card',
                title: '① 경매에 나온 카드',
                text: '<p>가운데 카드가 지금 경매 중인 카드예요.</p>' +
                      '<p><strong>명품 VII</strong>는 가지면 <strong>+7점</strong>. 명품은 1~10까지 있고, 숫자가 곧 점수예요.</p>'
            },
            {
                target: '#franc-fan',
                title: '② 내 돈 11장',
                text: '<p>모두가 똑같이 <strong>1,000F ~ 25,000F 지폐 11장</strong>(합계 106,000F)으로 시작해요.</p>' +
                      '<p><strong>거스름돈이 없어요.</strong> 낙찰되면 낸 지폐는 그대로 사라지니, 어떤 지폐를 낼지가 중요해요.</p>'
            },
            {
                target: ['#franc-fan', '#bid-btn'],
                mode: 'wait',
                title: '③ 입찰해 보기',
                text: '<p>지폐를 골라 <strong>최고가보다 큰 금액</strong>을 걸어요. 다음 사람은 이미 낸 지폐에 <strong>더 얹어서</strong> 최고가를 넘겨야 해요.</p>' +
                      '<p>못 이기겠으면 &lsquo;패스&rsquo;: 낸 돈을 전부 돌려받고 이 카드는 포기해요.</p>',
                hint: '3,000F 지폐를 누르고 &lsquo;입찰 확정&rsquo;을 눌러 보세요.',
                onEnter: () => { lock.noPass = true; lock.noBid = false; },
                waitFor: () => {
                    const done = game.bidHistory.some(h => h.type === 'BID' && h.playerId === ME) || settledPassed('lux-7');
                    if (done) { lock.noBid = true; lock.noPass = true; }
                    return done;
                }
            },
            {
                target: '#opponents-strip',
                mode: 'wait',
                title: '상대가 결정하는 중…',
                text: '<p>이제 AI들 차례예요. 모두 패스하고 <strong>마지막까지 남은 사람</strong>이 카드를 가져가요.</p>',
                hint: '잠시만 기다려 주세요.',
                delay: 900,
                waitFor: () => settledPassed('lux-7')
            },
            {
                target: '#last-auction-toast',
                title: '낙찰!',
                text: () => {
                    const s = lastSettled;
                    const who = s ? (s.id === ME ? '<strong>내가</strong>' : '<strong>' + s.name + '</strong>이(가)') : '누군가';
                    return '<p>' + who + ' 명품을 가져갔어요' + (s ? ' (' + (s.paid > 0 ? fmt(s.paid) + ' 지불' : '무상') + ')' : '') + '.</p>' +
                           '<p><strong>낙찰자가 낸 돈은 사라지고</strong>, 패스한 사람은 돈을 돌려받아요. 이긴 사람이 <strong>다음 카드 경매를 먼저 시작</strong>해요.</p>';
                }
            },
            {
                target: '#my-formula-math',
                title: '내 점수는 이렇게 계산돼요',
                text: () => '<p>' + myScoreLine() + '</p><p>가진 명품의 합이 기본 점수예요. 아래 칸에서 내 카드도 볼 수 있어요.</p>'
            },
            {
                target: ['#easel-card', '#auction-mode-banner'],
                title: '④ 불명예 카드 = 거꾸로 경매!',
                text: '<p>이번엔 <strong>Passé(유행 지남)</strong>, 점수 <strong>−5</strong>를 주는 나쁜 카드예요.</p>' +
                      '<p>모두가 이 카드를 <strong>피하려고</strong> 입찰하고, <strong>가장 먼저 패스한 사람이 공짜로 떠안아요.</strong> 입찰했던 나머지는 낸 돈을 모두 잃어요!</p>' +
                      '<span class="bgt-note">불명예 카드는 Faux Pas(명품 1장 폐기), Passé(−5점), Scandale(점수 ÷2) 세 가지예요.</span>',
                onEnter: () => { lock.noBid = true; lock.noPass = false; }
            },
            {
                target: '#pass-btn',
                mode: 'wait',
                title: '먼저 패스하면?',
                text: '<p>이번엔 <strong>패스</strong>를 눌러 보세요. 낸 돈이 없으니 <strong>돈은 그대로</strong>, 대신 Passé(−5점)를 받아요.</p>' +
                      '<p>돈을 지키는 대신 점수를 잃는 선택이에요. 점수가 낮아도 <strong>돈이 많으면 탈락은 피할 수 있어요.</strong></p>',
                hint: '&lsquo;패스&rsquo; 버튼을 눌러 보세요.',
                waitFor: () => {
                    const done = settledPassed('disgrace-passe');
                    // 더블클릭으로 다음 경매까지 패스해 버리지 않도록, 끝난 직후엔 내 입력을 잠근다
                    if (done) { lock.noBid = true; lock.noPass = true; }
                    return done;
                }
            },
            {
                target: '#my-formula-math',
                title: 'Passé를 받으면',
                text: () => '<p>' + myScoreLine() + '</p><p>불명예 카드는 이렇게 점수를 깎아요. 대신 내 돈은 그대로 <strong>' + fmt(game.getRemainingCash(me())) + '</strong>이에요.</p>',
                onEnter: () => { lock.noBid = false; lock.noPass = false; }
            },
            {
                target: '#easel-card',
                title: '⑤ 명예(×2) 카드',
                text: '<p><strong>명예 ×2</strong>는 내 점수를 <strong>2배</strong>로 만들어요. 명품을 많이 모은 사람에게 특히 강력해요.</p>' +
                      '<p>한 장 더 가질 때마다 한 번 더 2배! (두 장이면 ×4, 세 장이면 ×8)</p>'
            },
            {
                target: '#trigger-seals',
                title: '⑥ 게임이 끝나는 순간',
                text: '<p><strong>명예 ×2 세 장과 Scandale 한 장</strong>, 이 네 장이 &lsquo;종료 카드&rsquo;예요.</p>' +
                      '<p><strong>네 번째가 공개되는 순간 경매 없이 즉시 종료!</strong> 언제 끝날지 알 수 없으니 돈을 아껴야 해요.</p>' +
                      '<span class="bgt-note">연습이라 이미 2장이 공개된 상태예요. 이번 카드가 3번째, 다음 카드가 4번째라서 이게 마지막 경매예요.</span>'
            },
            {
                target: ['#franc-fan', '#hand-dock .hand-actions'],
                mode: 'wait',
                title: '마지막 경매, 마음대로!',
                text: '<p>명예 ×2를 갖고 싶으면 입찰, 돈을 아끼고 싶으면 패스. 정답은 없어요.</p>' +
                      '<p>AI &lsquo;마담 보몽&rsquo;은 8,000F까지 걸어 볼 거예요.</p>',
                hint: '입찰하거나 패스해서 경매를 끝내 보세요.',
                delay: 1200,
                waitFor: () => game.state === 'GAME_OVER'
            },
            {
                target: '#podium-container',
                title: '⑦ 종료와 탈락',
                text: () => {
                    if (game.state !== 'GAME_OVER') return '<p>결과를 계산하는 중이에요…</p>';
                    const ranking = game.getFinalRanking();
                    const out = ranking.filter(r => r.castOut).map(r => r.player.name);
                    const win = ranking.find(r => !r.castOut);
                    return '<p>종료 카드 <strong>Scandale</strong>가 공개되어 경매 없이 끝났어요.</p>' +
                           '<p>남은 돈이 <strong>가장 적은 ' + out.join(', ') + '</strong>은(는) 점수와 상관없이 <strong>탈락</strong>해요.</p>' +
                           '<p>탈락하지 않은 사람 중 점수가 가장 높은 <strong>' + (win ? win.player.name : '없음') + '</strong>이(가) 우승!</p>' +
                           '<span class="bgt-note">점수는 명품 합 → Passé −5 → 명예 ×2 → Scandale ÷2 순서로 계산해요. 동점이면 돈이 더 많은 쪽이 이겨요.</span>';
                }
            },
            {
                title: '핵심 정리',
                text: '<ul style="margin:0;padding-left:18px">' +
                      '<li>일반 경매: <strong>끝까지 남은 사람</strong>이 카드를 갖고 낸 돈을 잃어요.</li>' +
                      '<li>불명예 경매: <strong>먼저 패스</strong>하면 카드를 받고, 나머지는 돈을 잃어요.</li>' +
                      '<li>종료 카드 4장 중 <strong>네 번째</strong>가 나오면 즉시 종료.</li>' +
                      '<li><strong>돈이 가장 적은 사람은 탈락!</strong> 점수만큼 돈 관리도 중요해요.</li></ul>',
                nextLabel: '진짜 게임 시작'
            }
        ];

        const tutorial = window.BGTutorial.create({
            storageKey: STORAGE_KEY,
            steps,
            onStart: setup,
            onExit: () => {
                teardown();
                ['game-over-modal', 'fauxpas-modal'].forEach(closeModal);
                openModal('setup-modal');
            }
        });
        window.hsTutorial = tutorial;

        function launch() {
            if (tutorial.isActive()) return;
            const inProgress = game.players && game.players.length > 0 && game.state !== 'LOBBY' && game.state !== 'GAME_OVER';
            if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
            document.querySelectorAll('.bgt-offer').forEach(el => el.remove());
            tutorial.start();
        }

        ['tutorial-btn', 'tutorial-setup-btn'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('click', launch);
        });

        if (new URLSearchParams(window.location.search).get('tutorial') === '1') {
            setTimeout(launch, 300);
        } else {
            window.BGTutorial.offer(tutorial, { text: '카드 4장짜리 연습 판으로 규칙을 1분 만에 배워 볼 수 있어요.' });
        }
    });
})();
