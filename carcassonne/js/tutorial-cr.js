// #07 카르카손 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 나(빨강) + AI 동쪽(파랑) 2명, 타일 뽑는 순서와 AI의 수를 정해 둔 연습 판을 실제 엔진으로 진행합니다.
(function () {
    'use strict';

    const STORAGE_KEY = 'boardgame-tutorial-carcassonne-v1';
    const ME = 0;

    // 연습 판 시나리오 (좌표: 오른쪽 +x, 위쪽 +y, 시작 타일 J(성곽 + 직선 도로)는 (0,0))
    //  턴0 나   : E(성곽 입구)를 180° 돌려 (0,1)에 → 시작 타일과 성곽 완성(4점) + 기사
    //  턴1 동쪽 : U(직선 도로)를 90° 돌려 (1,0)에 + 도둑
    //  턴2 나   : J(성벽과 직선 도로)를 (2,0)에 → 도로는 동쪽이 차지, 성곽에만 기사
    //  턴3 동쪽 : B(수도원)를 (0,-1)에 + 수도사
    const LOCK_BY_TURN = {
        0: { x: 0, y: 1, rot: 180 },
        2: { x: 2, y: 0, rot: 0 }
    };

    document.addEventListener('DOMContentLoaded', () => {
        const UI = window.CarcassonneUI;
        const PKG = window.CarcassonneEngine;
        if (!UI || !PKG || !window.BGTutorial) return;

        let saved = null; // 연습 중일 때만 값이 있다
        let skipObserver = null;

        const el = id => document.getElementById(id);
        const TILE = UI.tileSize || 84;
        const eng = () => UI.getEngine();
        const isMyPlacing = () => eng().currentPlayer === ME && eng().phase === 'place_tile';

        // ---------- 연습 판 만들기 ----------
        function buildPracticeEngine() {
            const E = PKG.CarcassonneEngine;
            const defs = PKG.TILE_DEFINITIONS;
            const g = new E({ seed: 20261201, numPlayers: 2 });

            // 72장 구성은 그대로 두고, 앞쪽 4장만 정해진 순서(E, U, J, B)로 뽑히게 한다
            const pool = g.tileDeck.slice();
            pool.push(defs.find(d => d.id === g.currentTile.typeId));
            const take = id => pool.splice(pool.findIndex(d => d.id === id), 1)[0];
            const [dE, dU, dJ, dB] = ['E', 'U', 'J', 'B'].map(take);
            g.tileDeck = pool.concat([dB, dJ, dU]); // 뒤에서부터 뽑는다: U, J, B
            g.currentTile = PKG.createTileInstance(dE, 0);
            g.phase = 'place_tile';
            g.players[0].name = '나 (빨강)';
            g.players[1].name = '동쪽 AI (파랑)';
            g.logs = [];

            // 내 차례에는 정해진 자리·방향만 놓을 수 있다 (하이라이트와 실제 배치 모두 같은 규칙을 쓴다)
            const origCan = g.canPlaceTileAt.bind(g);
            g.canPlaceTileAt = (x, y, t) => {
                if (g.currentPlayer === ME && g.phase === 'place_tile') {
                    const L = LOCK_BY_TURN[g.currentTurn];
                    if (L && (x !== L.x || y !== L.y || t.rotation !== L.rot)) return false;
                }
                return origCan(x, y, t);
            };
            return g;
        }

        // 동쪽 AI: 정해진 수만 둔다 (그 뒤는 놓을 수 있는 첫 자리)
        const scriptedAI = {
            chooseTilePlacement(g) {
                const t = g.currentTile.typeId;
                if (t === 'U') return { x: 1, y: 0, rotation: 90 };
                if (t === 'B') return { x: 0, y: -1, rotation: 0 };
                return g.getLegalPlacements(g.currentTile)[0] || null;
            },
            chooseMeeplePlacement(g, id, x, y) {
                const t = g.getTileAt(x, y);
                if (t.typeId === 'U') return { role: 'thief', featureIndex: 1 };
                if (t.typeId === 'B') return { role: 'monk', featureIndex: -1 };
                return null;
            }
        };

        // 미플 메뉴의 '배치 안 함'은 연습 중 막는다 (흐름이 항상 같도록)
        function lockSkipButtons() {
            document.querySelectorAll('#meeple-options-wrap .btn-skip').forEach(b => { b.disabled = true; });
        }

        // 연습 장면(x 0~2, y -1~1, 세 줄)을 보드 가운데에 둔다.
        // 좁은 화면에서는 말풍선·미플 메뉴·타일 도크가 아래쪽을 차지하므로 장면을 보드 맨 위로 올린다.
        function placeScene() {
            UI.centerOn(1, 0);
            const stage = el('board-container').getBoundingClientRect();
            const dock = document.querySelector('.current-tile-dock').getBoundingClientRect();
            let dy = 0;
            if (window.innerWidth <= 640) {
                dy = Math.min(0, 12 + 1.5 * TILE - stage.height / 2);
            } else {
                dy = -Math.max(0, stage.top + stage.height / 2 + 1.5 * TILE - (dock.top - 10));
            }
            if (dy) UI.centerOn(1, 0, 0, Math.round(dy));
        }

        function setup() {
            const g = eng();
            saved = { game: g };
            UI.setAutoPan(false); // 연습 장면은 직접 맞춰 둔 위치를 유지한다
            UI.loadGame(buildPracticeEngine(), [null, scriptedAI]);
            placeScene();
            const wrap = el('meeple-options-wrap');
            if (wrap && window.MutationObserver) {
                skipObserver = new MutationObserver(lockSkipButtons);
                skipObserver.observe(wrap, { childList: true });
            }
            ['rules-modal', 'game-over-modal'].forEach(id => el(id) && el(id).classList.remove('open'));
        }

        function teardown() {
            if (!saved) return;
            if (skipObserver) { skipObserver.disconnect(); skipObserver = null; }
            saved = null;
            UI.setAutoPan(true);
            UI.newGame();
        }

        // ---------- 목표 칸 찾기 (보드는 다시 그려지므로 매번 표시를 새로 단다) ----------
        function tileSel(x, y) {
            document.querySelectorAll('[data-crt]').forEach(n => n.removeAttribute('data-crt'));
            const wantL = x * TILE;
            const wantT = -y * TILE;
            const found = Array.from(document.querySelectorAll('#board-layer .board-tile')).find(n =>
                Math.round(parseFloat(n.style.left)) === wantL && Math.round(parseFloat(n.style.top) || 0) === (wantT || 0));
            if (!found) return null;
            found.setAttribute('data-crt', '1');
            return '[data-crt="1"]';
        }
        const hasTile = (x, y) => eng().getTileAt(x, y) !== null;
        const tileHasMeeple = (x, y) => { const t = eng().getTileAt(x, y); return Boolean(t && t.meeple); };

        const steps = [
            {
                title: '카르카손, 1분 만에 배우기',
                text: '<p>카르카손은 <strong>타일을 한 장씩 이어 붙여 지도를 만드는</strong> 게임이에요. 타일을 놓은 뒤 <strong>미플(일꾼)</strong>을 올려 도로·성곽·수도원을 차지하고 점수를 얻어요.</p>' +
                      '<p>이 연습은 나(빨강)와 AI 동쪽(파랑) 둘이서, 정해진 타일로 직접 몇 번 놓아 보는 판이에요.</p>' +
                      '<span class="bgt-note">실제 게임은 나 + AI 3명, 타일 72장이에요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>'
            },
            {
                target: '#board-layer .board-tile',
                title: '① 시작 타일과 색깔',
                text: '<p>가운데 타일이 <strong>시작 타일</strong>이에요. 변의 색으로 지형을 읽어요.</p>' +
                      '<p><strong>갈색 = 성곽</strong>, <strong>흰색 = 도로</strong>, <strong>초록 = 들판</strong>. 이 타일은 위쪽이 성곽이고, 왼쪽과 오른쪽을 잇는 직선 도로가 지나가요.</p>'
            },
            {
                target: '.current-tile-dock',
                title: '② 이번에 뽑은 타일',
                text: '<p>내 차례에는 타일 1장을 뽑아 이어 붙여요. 이번 타일은 <strong>한쪽 변만 성곽</strong>이에요.</p>' +
                      '<p><strong>놓는 규칙</strong>: 이미 놓인 타일과 맞닿는 변은 <strong>성곽은 성곽끼리, 도로는 도로끼리, 들판은 들판끼리</strong> 같아야 해요.</p>'
            },
            {
                target: ['#rotate-tile-btn', '#drawn-tile-preview'],
                mode: 'wait',
                title: '③ 타일 돌리기',
                text: '<p>시작 타일 위쪽의 성곽에 붙이려면 이 타일의 성곽이 <strong>아래</strong>를 봐야 해요. 지금은 위를 보고 있죠?</p>' +
                      '<span class="bgt-note">연습이라 놓을 수 있는 자리를 한 곳으로 줄여 뒀어요. 맞는 방향이 되면 노란 칸이 나타나요.</span>',
                hint: '<strong>↻ 90° 회전</strong>을 <strong>두 번</strong> 눌러 180°로 맞춰 보세요.',
                waitFor: () => UI.getRotation() === 180
            },
            {
                target: ['.legal-spot-cell', '#board-layer .board-tile'],
                mode: 'wait',
                title: '④ 타일 놓기',
                text: '<p>노란 점선의 <strong>+</strong> 칸이 지금 방향으로 놓을 수 있는 자리예요. 성곽 변끼리 맞닿게 시작 타일 위에 이어 붙여요.</p>',
                hint: '<strong>+</strong> 칸을 눌러 타일을 놓으세요.',
                waitFor: () => hasTile(0, 1)
            },
            {
                target: '#meeple-dialog',
                mode: 'wait',
                title: '⑤ 미플 올리기',
                text: '<p>타일을 놓은 <strong>직후</strong>, 방금 놓은 타일에 미플 <strong>1개</strong>를 올릴 수 있어요(선택). 성곽엔 <strong>기사</strong>, 도로엔 <strong>도둑</strong>, 수도원엔 <strong>수도사</strong>예요.</p>' +
                      '<p>이 성곽은 타일 2장으로 막혀 <strong>완성</strong>됐으니, 기사를 올리면 바로 점수가 나요.</p>',
                hint: '<strong>🏰 하단 성곽에 기사 배치</strong>를 누르세요.',
                onEnter: lockSkipButtons,
                waitFor: () => eng().players[ME].score > 0
            },
            {
                target: '#players-strip',
                title: '⑥ 성곽 완성! 점수와 미플 회수',
                text: () => '<p>성곽 타일 2장 &times; 2점 = <strong>' + eng().players[ME].score + '점</strong>을 받았어요.</p>' +
                            '<p>기사 미플은 <strong>내 손으로 돌아와서</strong> 다시 7개가 됐어요. 도로·성곽·수도원이 완성되면 <strong>즉시 점수</strong>를 받고 미플도 돌아와요.</p>' +
                            '<span class="bgt-note">미플은 7개뿐이라, 어디에 쓸지 아끼며 정해야 해요.</span>'
            },
            {
                target: () => tileSel(1, 0),
                title: '⑦ 동쪽의 차례',
                text: '<p>동쪽(파랑)이 <strong>직선 도로</strong> 타일을 시작 타일 오른쪽에 이어 붙였어요. 도로 변끼리 맞닿았죠.</p>' +
                      '<p>그리고 이 도로에 <strong>도둑 미플</strong>을 올렸어요. 시작 타일의 도로와도 이어진 <strong>하나의 도로</strong>라서, 이제 이 도로는 동쪽이 차지했어요.</p>'
            },
            {
                target: () => ['.legal-spot-cell', tileSel(1, 0)],
                mode: 'wait',
                title: '⑧ 내 두 번째 타일',
                text: () => isMyPlacing()
                    ? '<p>이번엔 <strong>성벽과 직선 도로</strong> 타일이에요. 동쪽 도로의 끝에 이어 붙여요. 도로 변끼리 맞으니 <strong>돌리지 않아도</strong> 돼요.</p>'
                    : '<p>동쪽이 두는 중이에요&hellip;</p>',
                hint: '<strong>+</strong> 칸을 눌러 타일을 놓으세요.',
                waitFor: () => hasTile(2, 0)
            },
            {
                target: '#meeple-dialog',
                mode: 'wait',
                title: '⑨ 차지한 구역엔 못 놓아요',
                text: '<p>메뉴에 <strong>도둑 버튼이 없어요</strong>. 이 타일의 도로가 동쪽 도둑이 있는 도로에 이어졌기 때문이에요.</p>' +
                      '<p>미플이 이미 있는 도로·성곽에는 타일로 <strong>이어져만 있어도</strong> 새 미플을 놓을 수 없어요(내 미플이어도 같아요). 성곽은 비어 있으니 기사는 가능해요.</p>',
                hint: '<strong>🏰 상단 성곽에 기사 배치</strong>를 누르세요.',
                onEnter: lockSkipButtons,
                waitFor: () => tileHasMeeple(2, 0)
            },
            {
                target: () => tileSel(0, -1),
                title: '⑩ 수도원',
                text: '<p>동쪽이 <strong>수도원</strong> 타일(⛪)을 시작 타일 아래에 놓고 <strong>수도사</strong>를 올렸어요.</p>' +
                      '<p>수도원은 <strong>주변 8칸이 모두 타일로 채워지면 9점</strong>(자기 칸 포함 9칸)이고 수도사도 돌아와요.</p>'
            },
            {
                title: '⑪ 점수 정리',
                text: '<ul style="margin:0;padding-left:18px">' +
                      '<li>🛣️ <strong>도로 완성</strong>: 타일 1장당 1점</li>' +
                      '<li>🏰 <strong>성곽 완성</strong>: 타일 1장당 2점 + 문장(🛡️) 1개당 2점</li>' +
                      '<li>⛪ <strong>수도원 완성</strong>: 9점</li>' +
                      '<li>완성되면 점수를 받고 <strong>미플이 돌아와요.</strong></li>' +
                      '<li>한 구역에 미플이 여럿이면 <strong>가장 많은 사람</strong>이 점수를 모두 가져가요. <strong>동점이면 모두</strong> 같은 점수를 받아요.</li>' +
                      '<li>떨어져 있던 두 구역에 따로 놓았다가 나중에 타일로 <strong>이어 붙이는 건</strong> 가능해요. 그때 다수결이 적용돼요.</li></ul>'
            },
            {
                title: '⑫ 게임 끝과 마무리',
                text: '<ul style="margin:0;padding-left:18px">' +
                      '<li>타일이 모두 떨어지면 끝나요. 아직 <strong>미완성</strong>인 구역에도 점수가 있어요.</li>' +
                      '<li>미완성 도로: 타일 1장당 1점</li>' +
                      '<li>미완성 성곽: 타일 1장당 1점 + 문장 1개당 1점</li>' +
                      '<li>미완성 수도원: 1점 + 둘러싼 타일 1장당 1점</li>' +
                      '<li>정식 규칙의 <strong>농부</strong>(들판 점령)는 이 웹판에는 아직 없어요.</li></ul>' +
                      '<span class="bgt-note">내 기사(상단 성곽)도 아직 열려 있어서, 끝까지 못 닫으면 1점이에요.</span>',
                nextLabel: '진짜 게임 시작'
            }
        ];

        const tutorial = window.BGTutorial.create({
            storageKey: STORAGE_KEY,
            steps,
            onStart: setup,
            onExit: teardown
        });
        window.crTutorial = tutorial;

        function launch() {
            if (tutorial.isActive()) return;
            const g = eng();
            const inProgress = g && g.currentTurn > 0 && g.phase !== 'game_over';
            if (inProgress && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
            document.querySelectorAll('.bgt-offer').forEach(n => n.remove());
            tutorial.start();
        }

        const btn = el('tutorial-btn');
        if (btn) btn.addEventListener('click', launch);

        window.CarcassonneTutorial = { start: launch, close: () => tutorial.exit() };

        if (new URLSearchParams(window.location.search).get('tutorial') === '1') {
            setTimeout(launch, 300);
        } else {
            window.BGTutorial.offer(tutorial, { text: '정해진 타일로 회전·배치·미플 올리기를 직접 해 보며 규칙을 1분 만에 배워 볼 수 있어요.' });
        }
    });
})();
