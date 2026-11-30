// #01 라스베가스 — 인게임 튜토리얼 (공용 엔진: tutorial.js)
// 나 + AI 1명, 주사위 3개씩, 1라운드짜리 연습 판을 실제 엔진으로 진행합니다.
// 주사위 눈과 AI의 선택을 정해 두어서 동점 상쇄가 반드시 한 번 일어납니다.
(function () {
    'use strict';

    const STORAGE_KEY = 'boardgame-tutorial-las-vegas-v1';
    const ME = 0;
    const AI = 1;
    // 굴림 순서별 정해진 눈 (남은 주사위 수만큼 앞에서부터 사용)
    const SCRIPT = { 0: [[2, 2, 5], [4, 4]], 1: [[2, 2, 5], [6, 6]] };

    document.addEventListener('DOMContentLoaded', () => {
        const game = window.game;
        if (!game || !window.BGTutorial) return;

        let saved = null;
        let rollCount = { 0: 0, 1: 0 };

        const fmt = n => '$' + Number(n || 0).toLocaleString('en-US');
        const el = id => document.getElementById(id);
        const modalOpen = id => el(id).classList.contains('open');
        function closeModal(id) { el(id).classList.remove('open'); }
        function openModal(id) { el(id).classList.add('open'); }

        // 연습용 AI: 내가 놓은 카지노와 같은 번호가 나오면 거기에 놓아 동점을 만든다. 아니면 가장 많은 눈
        function scriptedChoose(g, player, roll) {
            const groups = g.getRollGroups(roll);
            const nums = Object.keys(groups).map(Number).sort((a, b) => a - b);
            const mimic = nums.find(n => (g.casinos[n - 1].dice[ME] || 0) > 0);
            if (mimic) return mimic;
            return nums.slice().sort((a, b) => groups[b].totalCount - groups[a].totalCount || b - a)[0];
        }

        function setup() {
            saved = { choose: window.aiEngine.chooseBestNumber, speed: window.gameSpeed };
            window.aiEngine.chooseBestNumber = scriptedChoose;
            window.gameSpeed = 'normal';
            rollCount = { 0: 0, 1: 0 };

            const origRoll = game.rollActivePlayerDice;
            game.rollActivePlayerDice = function () {
                const p = this.getActivePlayer();
                const seq = SCRIPT[p.id] || [[1]];
                const vals = seq[Math.min(rollCount[p.id] || 0, seq.length - 1)];
                rollCount[p.id] = (rollCount[p.id] || 0) + 1;
                const realRandom = Math.random;
                let i = 0;
                Math.random = () => ((vals[i++ % vals.length] - 1) + 0.5) / 6;
                try {
                    return origRoll.call(this);
                } finally {
                    Math.random = realRandom;
                }
            };

            ['setup-modal', 'rules-modal', 'settlement-modal', 'game-over-modal'].forEach(closeModal);
            el('log-drawer').classList.remove('open');
            el('game-log-list').innerHTML = '';

            game.startNewGame({
                seats: [
                    { name: '플레이어 (나)', isHuman: true, personality: 'human' },
                    { name: 'AI 에이스', isHuman: false, personality: 'aggressive' }
                ],
                useNeutralDice: false
            });
            // 연습용: 주사위 3개, 1라운드만
            game.totalRounds = 1;
            game.players.forEach(p => { p.diceTotal = 3; p.diceRemaining = 3; });
            if (typeof window.onStateChange === 'function') window.onStateChange(game);
        }

        function teardown() {
            if (!saved) return;
            window.aiEngine.chooseBestNumber = saved.choose;
            window.gameSpeed = saved.speed;
            delete game.rollActivePlayerDice;
            game.clearTimers();
            game.totalRounds = 4;
            game.state = 'LOBBY';
            saved = null;
        }

        function myTurnToRoll() {
            const p = game.getActivePlayer();
            return game.state === 'WAITING_ROLL' && p && p.isHuman;
        }

        function tieCasinos() {
            return game.casinos.filter(c => (c.dice[ME] || 0) > 0 && (c.dice[ME] || 0) === (c.dice[AI] || 0));
        }

        const steps = [
            {
                title: '라스베가스, 1분 만에 배우기',
                text: '<p>주사위를 카지노에 놓아서 <strong>지폐(상금)</strong>를 모으는 게임이에요. 4라운드 동안 돈을 가장 많이 번 사람이 우승!</p>' +
                      '<span class="bgt-note">연습에서는 주사위 3개짜리 1라운드만 해 볼게요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>'
            },
            {
                target: '#casinos-grid',
                title: '① 6개의 카지노',
                text: '<p>카지노마다 <strong>번호(1~6)</strong>와 <strong>지폐 더미</strong>가 있어요.</p>' +
                      '<p>내 주사위를 놓아서 그 카지노의 지폐를 가져오는 거예요. 주사위를 <strong>가장 많이 놓은 사람이 가장 큰 지폐</strong>를 가져가요.</p>'
            },
            {
                target: '#roll-btn',
                mode: 'wait',
                title: '② 주사위 굴리기',
                text: '<p>내 차례에는 <strong>가진 주사위를 전부 한꺼번에</strong> 굴려요.</p>',
                hint: '&lsquo;주사위 굴리기&rsquo; 버튼을 눌러 보세요. (Space 키도 돼요)',
                waitFor: () => game.state === 'WAITING_SELECT'
            },
            {
                target: '#dice-rolled-container',
                mode: 'wait',
                title: '③ 숫자 하나만 골라서 놓기',
                text: () => {
                    const roll = game.currentRoll.own.length ? game.currentRoll.own : [];
                    return '<p>나온 눈: <strong>' + (roll.length ? roll.join(', ') : '…') + '</strong></p>' +
                           '<p>이 중 <strong>숫자 하나</strong>를 고르면, 그 숫자가 나온 주사위를 <strong>전부</strong> 같은 번호 카지노에 놓아요. (2가 두 개면 두 개 다 카지노 #2로!)</p>' +
                           '<span class="bgt-note">버튼 아래 표시는 &lsquo;놓으면 어떻게 될지&rsquo; 예상이에요. 숫자 키(1~6)로도 고를 수 있어요.</span>';
                },
                hint: '숫자 버튼 하나를 눌러 놓아 보세요. (2를 추천해요!)',
                waitFor: () => game.state !== 'WAITING_SELECT'
            },
            {
                target: '#players-strip',
                mode: 'wait',
                title: '에이스 차례',
                text: '<p>AI도 똑같이 굴리고, 숫자 하나를 골라 놓아요. 지금 어디에 놓는지 잘 보세요.</p>',
                hint: '잠시만 기다려 주세요.',
                delay: 700,
                waitFor: () => myTurnToRoll() || game.state === 'SETTLING'
            },
            {
                // 동점이 난 카지노 한 곳만 강조 (없으면 전체 보드)
                target: () => {
                    const c = tieCasinos()[0];
                    return c ? '#casinos-grid > .casino-mat:nth-child(' + c.number + ')' : '#casinos-grid';
                },
                title: '④ 핵심 규칙: 동점 상쇄!',
                text: () => {
                    const ties = tieCasinos();
                    if (ties.length === 0) {
                        return '<p>정산할 때 <strong>같은 개수의 주사위를 놓은 사람끼리는 모두 탈락</strong>해요.</p>';
                    }
                    const c = ties[0];
                    return '<p>카지노 <strong>#' + c.number + '</strong>를 보세요. 나도 에이스도 주사위를 <strong>' + c.dice[ME] + '개씩</strong> 놓았어요.</p>' +
                           '<p><strong>같은 개수는 서로 상쇄</strong>되어 정산 때 <strong>둘 다 탈락</strong>해요. 아무도 그 카지노의 지폐를 못 가져가요!</p>' +
                           '<span class="bgt-note">그래서 상대보다 많이 놓거나, 상대와 겹치지 않는 카지노에 놓는 게 중요해요.</span>';
                }
            },
            {
                target: '#roll-btn',
                mode: 'wait',
                title: '⑤ 남은 주사위 다시 굴리기',
                text: () => '<p>이미 놓은 주사위는 그대로 두고, <strong>남은 주사위만</strong> 다시 굴려요. 이번엔 <strong>' + game.getTotalDiceRemaining(game.players[ME]) + '개</strong>가 남았어요.</p>',
                hint: '다시 굴려 보세요.',
                waitFor: () => game.state === 'WAITING_SELECT'
            },
            {
                target: '#dice-rolled-container',
                mode: 'wait',
                title: '⑥ 이번엔 겹치지 않게!',
                text: () => '<p>나온 눈: <strong>' + game.currentRoll.own.join(', ') + '</strong></p>' +
                            '<p>이번에는 상대와 겹치지 않는 카지노에 놓아서 <strong>혼자 차지</strong>해 보세요. 혼자 놓으면 동점이 없으니 가장 큰 지폐를 가져가요.</p>',
                hint: '숫자 버튼을 눌러 놓아 보세요.',
                waitFor: () => game.state !== 'WAITING_SELECT'
            },
            {
                target: '#players-strip',
                mode: 'wait',
                title: '마지막 주사위',
                text: '<p>에이스가 남은 주사위를 놓으면 <strong>모든 주사위가 다 놓인 거예요.</strong> 곧 정산이 시작돼요.</p>',
                hint: '잠시만 기다려 주세요.',
                delay: 900,
                waitFor: () => modalOpen('settlement-modal')
            },
            {
                target: '#settlement-content',
                title: '⑦ 카지노 정산',
                text: '<p>카지노마다 차례로 결과가 공개돼요.</p>' +
                      '<p><strong>1) 같은 개수끼리 동점 상쇄 → 탈락</strong><br><strong>2) 남은 주사위가 많은 순서대로 큰 지폐부터</strong> 가져가요.</p>' +
                      '<p>동점으로 탈락한 카지노는 지폐를 아무도 못 가져가고, 혼자 놓은 카지노는 내가 1등이에요.</p>'
            },
            {
                target: '#next-round-btn',
                mode: 'wait',
                title: '결과 확인하기',
                text: '<p>카지노 결과가 모두 공개되면 아래 버튼이 켜져요. 잠시만 기다려 주세요.</p>',
                hint: '&lsquo;최종 순위 확인&rsquo; 버튼을 눌러 보세요.',
                waitFor: () => modalOpen('game-over-modal')
            },
            {
                target: '#podium-container',
                title: '⑧ 최종 순위',
                text: () => {
                    if (game.state !== 'GAME_OVER') return '<p>결과를 계산하는 중이에요…</p>';
                    const r = game.getFinalRanking();
                    const mine = game.players[ME];
                    return '<p>이번 연습에서 내가 번 돈은 <strong>' + fmt(mine.cash) + '</strong>, 에이스는 <strong>' + fmt(game.players[AI].cash) + '</strong>예요.</p>' +
                           '<p>1위는 <strong>' + r[0].name + '</strong>! 진짜 게임은 이걸 <strong>4라운드</strong> 반복하고, 돈이 가장 많은 사람이 우승해요.</p>';
                }
            },
            {
                title: '핵심 정리',
                text: '<ul style="margin:0;padding-left:18px">' +
                      '<li>내 차례: 남은 주사위를 <strong>전부 굴리고</strong>, <strong>숫자 하나</strong>를 골라 그 눈의 주사위를 <strong>전부</strong> 같은 번호 카지노에.</li>' +
                      '<li>정산: <strong>같은 개수는 동점 상쇄로 탈락</strong>, 남은 사람은 개수 순으로 큰 지폐부터.</li>' +
                      '<li>2~4인 게임에는 <strong>흰색 중립 주사위</strong>도 섞여요. 누구 것도 아니지만 같은 번호에 놓이면 개수에 포함되고, 중립이 이기면 그 지폐는 아무도 못 가져가요.</li></ul>',
                nextLabel: '진짜 게임 시작'
            }
        ];

        const tutorial = window.BGTutorial.create({
            storageKey: STORAGE_KEY,
            steps,
            onStart: setup,
            onExit: () => {
                teardown();
                ['settlement-modal', 'game-over-modal'].forEach(closeModal);
                openModal('setup-modal');
            }
        });
        window.lvTutorial = tutorial;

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

        if (new URLSearchParams(window.location.search).get('tutorial') === '1') {
            setTimeout(launch, 300);
        } else {
            window.BGTutorial.offer(tutorial, { text: '주사위 3개짜리 연습 판으로 규칙을 1분 만에 배워 볼 수 있어요.' });
        }
    });
})();
