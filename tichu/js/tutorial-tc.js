// #06 티츄 — 인게임 튜토리얼 (공용 엔진: ../js/tutorial.js)
// 정해 둔 카드 배분과 연습용 AI 3명으로, 실제 엔진 위에서 한 판의 핵심(선언·교환·참새 소원·페어·패스·폭탄·개)을 직접 해 봅니다.
(function () {
    'use strict';

    const STORAGE_KEY = 'boardgame-tutorial-tichu-v1';
    const ME = 0;

    // 카드 표기: 무늬(j 옥, s 검, p 탑, t 별) + 숫자(2~10, J Q K A) / 특수패는 MJ(참새) DOG(개) PH(봉황) DR(용)
    // 처음 8장(그랜드 티츄 선언 시점) + 나머지 6장. 순서: 나(남) / 동 / 북(파트너) / 서
    const DEAL = {
        first8: [
            ['j3', 't2', 'p4', 's6', 'p9', 'jQ', 'sK', 'j8'],
            ['DR', 'jA', 'sA', 'pA', 'tK', 'j10', 'sQ', 'pQ'],
            ['jK', 'jJ', 'sJ', 'p10', 't10', 'tA', 'j4', 's4'],
            ['pK', 'tQ', 'pJ', 'tJ', 's10', 'j9', 't7', 'p6']
        ],
        extra6: [
            ['MJ', 'DOG', 's8', 'p8', 't8', 't9'],
            ['j7', 's7', 'p5', 's9', 'j2', 'p2'],
            ['PH', 'j5', 'j6', 'p7', 's3', 't5'],
            ['s2', 'p3', 't3', 't4', 's5', 't6']
        ]
    };
    // 카드 교환 (왼쪽 상대 / 파트너 / 오른쪽 상대)
    const PASS_SCRIPT = {
        0: { toLeft: 't2', toPartner: 'sK', toRight: 'j3' },
        1: { toLeft: 'p2', toPartner: 'pA', toRight: 's7' },
        2: { toLeft: 's3', toPartner: 'PH', toRight: 'j4' },
        3: { toLeft: 't3', toPartner: 'pK', toRight: 't4' }
    };

    const SUIT_OF = { j: 'jade', s: 'sword', p: 'pagoda', t: 'star' };
    const RANK_OF = { A: 14, K: 13, Q: 12, J: 11 };
    const SPECIAL_OF = { MJ: 'mahjong', DOG: 'dog', PH: 'phoenix', DR: 'dragon' };

    function matchCard(card, code) {
        if (SPECIAL_OF[code]) return card.special === SPECIAL_OF[code];
        return card.special === null && card.suit === SUIT_OF[code[0]] &&
            card.rank === (RANK_OF[code.slice(1)] || Number(code.slice(1)));
    }

    function buildDeal(engine) {
        engine.startRound(); // 카드 56장 생성 (id 부여)
        const pool = engine.hands.reduce((a, h) => a.concat(h), []).concat(engine.remainingDeck);
        const take = code => {
            const i = pool.findIndex(c => matchCard(c, code));
            if (i < 0) throw new Error('tutorial deal: ' + code);
            return pool.splice(i, 1)[0];
        };
        engine.hands = DEAL.first8.map(list => list.map(take));
        engine.remainingDeck = DEAL.extra6.reduce((a, list) => a.concat(list.map(take)), []);
        for (let i = 0; i < 4; i++) engine.sortHand(i);
    }

    document.addEventListener('DOMContentLoaded', () => {
        const UI = window.TichuUI;
        const Pkg = window.TichuEngine;
        if (!UI || !Pkg || !window.BGTutorial) return;
        const { TichuEngine } = Pkg;

        const lock = { codes: null, allowPass: false };
        let saved = null;
        let toastEl = null;
        let toastTimer = null;

        const el = id => document.getElementById(id);
        const eng = () => UI.getEngine();
        const findCard = (pid, code) => eng().hands[pid].find(c => matchCard(c, code));
        const hasCard = (pid, code) => Boolean(findCard(pid, code));
        function idsOf(engine, pid, codes) {
            const cards = codes.map(code => engine.hands[pid].find(c => matchCard(c, code)));
            return cards.every(Boolean) ? cards.map(c => c.id) : null;
        }
        const myTurn = () => eng().phase === 'play' && eng().currentPlayer === ME;
        function teamTrickPoints(team) {
            const e = eng();
            let sum = 0;
            for (let i = 0; i < 4; i++) {
                if (e.players[i].team === team) sum += e.playerTricks[i].reduce((s, c) => s + c.points, 0);
            }
            return sum;
        }

        // ---------- 안내 토스트 (연습 중 alert 대체) ----------
        function toast(msg) {
            if (!toastEl) {
                toastEl = document.createElement('div');
                toastEl.className = 'tc-tut-toast';
                toastEl.setAttribute('role', 'status');
                document.body.appendChild(toastEl);
            }
            toastEl.textContent = msg;
            toastEl.classList.add('show');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
        }

        // ---------- 연습용 AI ----------
        const PASS_ACTION = () => ({ cardIds: [], wishRank: null });

        function lowestSingle(engine, pid) {
            const cards = engine.hands[pid].filter(c => c.special !== 'dog');
            cards.sort((a, b) => a.rank - b.rank);
            return { cardIds: [(cards[0] || engine.hands[pid][0]).id], wishRank: null };
        }

        function scriptedAction(engine, pid) {
            const top = engine.topCombo;
            const play = codes => {
                const ids = idsOf(engine, pid, codes);
                return ids ? { cardIds: ids, wishRank: null } : null;
            };
            if (top === null) {
                // 선: 동쪽(그랜드 티츄 선언자)은 용을 먼저 낸다
                if (pid === 1) return play(['DR']) || lowestSingle(engine, pid);
                return lowestSingle(engine, pid);
            }
            if (pid === 1) {
                // 소원 숫자는 반드시 낸다 → 페어에는 Q 페어로 받는다 → 나머지는 패스
                if (engine.activeWish && !engine.wishFulfilled) {
                    const r = play(['j10']);
                    if (r) return r;
                }
                if (top.type === 'pair' && top.rank === 9) {
                    const r = play(['sQ', 'pQ']);
                    if (r) return r;
                }
            }
            return PASS_ACTION();
        }

        function makeAI(pid) {
            return {
                decideGrandTichu: () => pid === 1,
                decideSmallTichu: () => false,
                choosePassCards: hand => {
                    const sc = PASS_SCRIPT[pid];
                    const find = code => (hand.find(c => matchCard(c, code)) || hand[0]).id;
                    return { toLeft: find(sc.toLeft), toPartner: find(sc.toPartner), toRight: find(sc.toRight) };
                },
                chooseAction: (engine, id) => scriptedAction(engine, id)
            };
        }

        // ---------- 연습 판 만들기 / 정리 ----------
        function deny(msg) {
            UI.clearSelection();
            return { success: false, reason: msg }; // 화면의 상태 줄이 사유를 보여 준다
        }

        function setup() {
            saved = { speed: UI.getSpeed() };
            UI.setWish(10); // 연습에서는 참새 소원이 10으로 선언된다
            ['rules-modal', 'round-modal'].forEach(id => el(id) && el(id).classList.remove('open'));

            const engine = new TichuEngine({ seed: 7, targetScore: 1000 });
            buildDeal(engine);

            const realPlay = engine.play.bind(engine);
            engine.play = (pid, cardIds, wishRank, dragonRecipient) => {
                if (pid !== ME) return realPlay(pid, cardIds, wishRank, dragonRecipient);
                if (!cardIds || cardIds.length === 0) {
                    if (!lock.allowPass) return deny('지금은 패스하지 않고, 안내된 카드를 내 보세요.');
                    return realPlay(pid, [], null);
                }
                if (!lock.codes) return deny('지금은 카드를 낼 차례가 아니에요. 안내를 먼저 읽어 보세요.');
                const mine = engine.hands[ME];
                const chosen = cardIds.map(id => mine.find(c => c.id === id)).filter(Boolean);
                const same = chosen.length === lock.codes.length &&
                    lock.codes.every(code => chosen.some(c => matchCard(c, code)));
                if (!same) return deny('연습에서는 안내된 카드만 낼 수 있어요. 노란 안내를 다시 확인해 보세요.');
                if (lock.codes.indexOf('DOG') >= 0) UI.setAiPaused(true); // 개를 낸 뒤에는 AI를 멈춰 안내를 마친다
                const useWish = lock.codes.indexOf('MJ') >= 0 ? 10 : wishRank;
                const res = realPlay(pid, cardIds, useWish, dragonRecipient);
                if (!res.success && lock.codes.indexOf('DOG') >= 0) UI.setAiPaused(false);
                return res;
            };
            engine.callGrandTichu = (pid, willCall) => {
                if (pid === ME && willCall) { toast('연습에서는 그랜드 티츄를 부르지 않고 진행해요.'); return false; }
                return TichuEngine.prototype.callGrandTichu.call(engine, pid, willCall);
            };
            engine.callSmallTichu = (pid) => {
                if (pid === ME) { toast('연습에서는 스몰 티츄를 부르지 않고 진행해요.'); return false; }
                return TichuEngine.prototype.callSmallTichu.call(engine, pid);
            };
            const realSetPass = engine.setPassCards.bind(engine);
            engine.setPassCards = (pid, obj) => {
                if (pid === ME) {
                    const want = idsOf(engine, ME, [PASS_SCRIPT[0].toLeft, PASS_SCRIPT[0].toPartner, PASS_SCRIPT[0].toRight]);
                    if (!want || obj.toLeft !== want[0] || obj.toPartner !== want[1] || obj.toRight !== want[2]) {
                        toast('연습에서는 미리 골라 둔 카드(동쪽: 2, 파트너: K, 서쪽: 3)로 보내 주세요.');
                        return false;
                    }
                }
                return realSetPass(pid, obj);
            };

            lock.codes = null;
            lock.allowPass = false;
            UI.setAiPaused(false);
            UI.setSpeed(450);
            UI.swap(engine, [null, makeAI(1), makeAI(2), makeAI(3)]);
        }

        function teardown() {
            if (!saved) return;
            lock.codes = null;
            lock.allowPass = false;
            clearTimeout(toastTimer);
            if (toastEl) toastEl.classList.remove('show');
            UI.reset();
            UI.setSpeed(saved.speed);
            saved = null;
        }

        // ---------- 단계 ----------
        // 손패 줄이 좁은 화면에서 가로로 밀리므로, 낼 카드가 보이도록 손패 줄을 먼저 맞춰 준다
        function focusCard(code) {
            const row = el('my-cards-row');
            const card = findCard(ME, code);
            const node = card && row && row.querySelector('[data-id="' + card.id + '"]');
            if (node) row.scrollLeft = node.offsetLeft - (row.clientWidth - node.offsetWidth) / 2;
        }
        const set = (codes, pass) => () => {
            lock.codes = codes;
            lock.allowPass = Boolean(pass);
            if (codes) setTimeout(() => focusCard(codes[0]), 30);
        };
        const SOUTH = '.seat-south-wrap';

        const steps = [
            {
                target: '.tichu-score-strip',
                title: '티츄, 파트너와 함께하는 트릭 게임',
                text: '<p>4명이 앉아 <strong>마주 보는 사람과 한 팀</strong>이 돼요. 나(남쪽)와 <strong>북쪽 파트너</strong>가 한 팀, 동쪽·서쪽이 상대 팀이에요.</p>' +
                      '<p>한 판(라운드)이 끝날 때마다 점수를 얻고, <strong>먼저 1,000점</strong>에 도달한 팀이 이겨요.</p>' +
                      '<span class="bgt-note">정해진 카드로 핵심만 직접 해 볼게요. 언제든 &lsquo;건너뛰기&rsquo;를 누를 수 있어요.</span>',
                onEnter: set(null)
            },
            {
                target: '#my-cards-row',
                title: '카드 점수',
                text: '<p>카드마다 점수가 있어요. <strong>5 = 5점, 10과 K = 10점</strong>, 용 +25점, 봉황 &minus;25점, 나머지는 0점이에요. 한 벌의 점수 합은 <strong>100점</strong>이에요.</p>' +
                      '<p>한 바퀴(트릭)를 이겨서 가져간 카드의 점수가 내 팀 점수가 돼요. 내 손의 K에 붙은 <strong>+10</strong> 표시가 그 점수예요.</p>' +
                      '<span class="bgt-note">트릭 = 선이 낸 카드에 더 높은 같은 족보로 이어 가다가, 모두 패스하면 마지막으로 낸 사람이 가져가요.</span>'
            },
            {
                target: ['#grand-tichu-btn', '#deal-all-btn'],
                mode: 'wait',
                title: '카드 8장 — 그랜드 티츄 타이밍',
                text: '<p>먼저 <strong>8장만</strong> 받아요. 이 8장만 보고 &ldquo;내가 <strong>1등으로 손을 다 털겠다</strong>&rdquo;고 선언하는 게 <strong>그랜드 티츄</strong>예요. 성공하면 <strong>+200</strong>, 실패하면 <strong>&minus;200점</strong>!</p>' +
                      '<p>내 8장엔 용도 에이스도 없으니 <strong>선언하지 않고</strong> 나머지 6장을 받을게요.</p>',
                hint: '<strong>나머지 카드 받기</strong>를 눌러 보세요.',
                waitFor: () => eng().phase === 'pass'
            },
            {
                target: ['.pass-select-grid', '#confirm-pass-btn'],
                mode: 'wait',
                title: '카드 3장 교환',
                text: '<p>모두 <strong>왼쪽 상대·파트너·오른쪽 상대에게 1장씩</strong> 비밀리에 건네요. <strong>파트너에겐 좋은 카드(K)</strong>, <strong>상대에겐 낮은 카드(2, 3)</strong>가 기본이에요. 미리 골라 뒀어요.</p>' +
                      '<span class="bgt-note">파트너가 나에게는 봉황을 보내 줄 거예요.</span>',
                hint: '<strong>카드 교환 확정하기</strong>를 누르세요.',
                onEnter: () => {
                    const e = eng();
                    const ids = idsOf(e, ME, [PASS_SCRIPT[0].toLeft, PASS_SCRIPT[0].toPartner, PASS_SCRIPT[0].toRight]);
                    if (ids) UI.setPassSelection({ toLeft: ids[0], toPartner: ids[1], toRight: ids[2] });
                },
                waitFor: () => eng().phase === 'play'
            },
            {
                target: '#small-tichu-btn',
                title: '스몰 티츄',
                text: '<p>14장을 모두 받은 뒤 <strong>첫 카드를 내기 전까지</strong>는 이 버튼으로 <strong>스몰 티츄</strong>를 선언할 수 있어요. 내가 1등으로 손을 털면 <strong>+100</strong>, 못 하면 <strong>&minus;100점</strong>이에요.</p>' +
                      '<p>동쪽 이름 옆의 <strong>⚡ 배지</strong>가 동쪽의 그랜드 티츄 선언이에요. 연습에서는 부르지 않을게요.</p>',
                onEnter: set(null)
            },
            {
                target: '#my-cards-row',
                title: '특수패 4장',
                text: '<ul style="margin:0;padding-left:18px">' +
                      '<li>🀄 <strong>참새</strong>(0점): 가장 낮은 카드. 가진 사람이 <strong>첫 선</strong>을 잡고, 소원 숫자를 부를 수 있어요.</li>' +
                      '<li>🐕 <strong>개</strong>(0점): 내가 선일 때만 <strong>혼자</strong> 내고, 선을 <strong>파트너</strong>에게 넘겨요.</li>' +
                      '<li>🪶 <strong>봉황</strong>(&minus;25점): 싱글로는 직전 카드보다 <strong>0.5 높게</strong>(용은 못 이김), 조합에서는 <strong>아무 숫자 대신 쓰는 조커</strong>(폭탄에는 못 써요).</li>' +
                      '<li>🐲 <strong>용</strong>(+25점): <strong>가장 강한 싱글</strong>. 다만 용으로 트릭을 이기면 그 카드를 <strong>상대 팀에게 줘야</strong> 해요.</li></ul>' +
                      '<span class="bgt-note">내 손에는 참새·개·봉황이 있어요. 용은 동쪽이 가지고 있어요.</span>'
            },
            {
                target: () => (hasCard(ME, 'MJ') ? [SOUTH] : ['#trick-cards-wrap', '#active-wish-chip']),
                mode: 'wait',
                title: '① 참새로 시작 + 소원',
                text: () => {
                    if (hasCard(ME, 'MJ')) {
                        return '<p>참새를 가진 내가 <strong>첫 선</strong>이에요. 참새를 내면서 <strong>소원 숫자</strong>를 부를 수 있어요.</p>' +
                               '<p>소원 숫자 카드를 가진 사람은 <strong>낼 수 있을 때 반드시</strong> 내야 해요. 연습에서는 소원이 <strong>10</strong>으로 자동 선언돼요.</p>';
                    }
                    return '<p>소원 <strong>10</strong>을 선언했어요! 10을 가진 동쪽은 낼 수 있으니 <strong>반드시 10을 내야</strong> 해요.</p>' +
                           '<p>동쪽, 북쪽, 서쪽이 차례로 응답하는 중이에요…</p>';
                },
                hint: '<strong>참새</strong> 카드를 눌러 고른 뒤 <strong>선택한 카드 내기</strong>를 누르세요.',
                onEnter: set(['MJ']),
                waitFor: () => !hasCard(ME, 'MJ') && myTurn(),
                delay: 400
            },
            {
                target: SOUTH,
                mode: 'wait',
                title: '② 더 높은 카드로 받아치기',
                text: () => {
                    const e = eng();
                    const east = e.currentTrick.find(t => t.playerId === 1);
                    return '<p>' + (east ? '동쪽이 소원 때문에 <strong>10</strong>을 냈어요. ' : '') +
                           '트릭에서는 같은 족보(싱글에는 싱글)를 <strong>더 높은 숫자</strong>로만 이을 수 있어요. 파트너와 서쪽은 패스했어요.</p>' +
                           '<p>10보다 높은 <strong>Q(퀸)</strong>를 내서 이 트릭을 가져가요. (카드 점수: 10)</p>';
                },
                hint: '<strong>Q</strong>를 눌러 고른 뒤 <strong>선택한 카드 내기</strong>!',
                onEnter: set(['jQ']),
                waitFor: () => !hasCard(ME, 'jQ') && myTurn()
            },
            {
                target: SOUTH,
                mode: 'wait',
                title: '③ 족보와 페어',
                text: () => {
                    const pts = teamTrickPoints(0);
                    return '<p>트릭을 가져왔어요! 우리 팀 카드 점수 <strong>' + pts + '점</strong>. 이긴 사람이 다음 선이에요.</p>' +
                           '<p>낼 수 있는 족보: <strong>싱글, 페어</strong>(같은 숫자 2장), <strong>트리플</strong>(3장), <strong>풀하우스</strong>(트리플+페어), <strong>스트레이트</strong>(연속 5장 이상), <strong>연속 페어</strong>(4-4-5-5처럼 2쌍 이상). 이어 받을 땐 <strong>같은 족보·같은 장수</strong>여야 해요.</p>' +
                           '<p>이번엔 <strong>9 페어</strong>로 시작해요.</p>';
                },
                hint: '<strong>9 두 장</strong>을 고른 뒤 <strong>선택한 카드 내기</strong>!',
                onEnter: set(['p9', 't9']),
                waitFor: () => !hasCard(ME, 'p9') && myTurn() && eng().topCombo !== null,
                delay: 400
            },
            {
                target: () => (myTurn() ? ['#trick-cards-wrap', '#pass-btn'] : ['#trick-cards-wrap']),
                mode: 'wait',
                title: '④ 패스',
                text: () => '<p>동쪽이 <strong>Q 페어</strong>로 받았어요. 페어를 이길 수 있는 건 더 높은 페어뿐(폭탄 제외)이에요.</p>' +
                           '<p>이길 수 없거나 아끼고 싶을 땐 <strong>패스</strong>해도 돼요. 모두가 패스하면 마지막으로 낸 사람이 트릭을 가져가요.</p>',
                hint: '<strong>패스</strong> 버튼을 누르세요.',
                onEnter: set(null, true),
                waitFor: () => !hasCard(1, 'DR')
            },
            {
                target: () => (myTurn() ? [SOUTH] : ['#trick-cards-wrap']),
                mode: 'wait',
                title: '⑤ 폭탄 vs 용',
                text: () => {
                    const top = eng().topCombo;
                    const dragon = top && top.cards[0].special === 'dragon';
                    if (!hasCard(ME, 's8')) {
                        return '<p>폭탄이 용을 이겼어요! 모두 패스하는 중이에요…</p>';
                    }
                    if (!dragon || !myTurn()) {
                        return '<p>동쪽이 가장 강한 싱글 <strong>용</strong>을 냈어요. 파트너와 서쪽은 이길 방법이 없어 패스했어요…</p>';
                    }
                    return '<p>용(+25점)은 일반 카드로는 못 이겨요. 이길 수 있는 건 <strong>폭탄</strong>뿐이에요!</p>' +
                           '<p><strong>폭탄</strong> = 같은 숫자 4장(포카드) 또는 같은 무늬 5장 이상 연속(스트레이트 플러시). 어떤 족보든 이기고, 봉황은 폭탄에 못 써요.</p>' +
                           '<p>내겐 <strong>8이 4장</strong>! 폭탄으로 용을 잡아 <strong>25점</strong>을 가져와요.</p>' +
                           '<span class="bgt-note">폭탄은 원래 남의 차례에도 끼어들 수 있는 카드예요. 지금은 마침 내 차례예요.</span>';
                },
                hint: '<strong>8 네 장</strong>을 모두 고른 뒤 <strong>선택한 카드 내기</strong>!',
                onEnter: set(['j8', 's8', 'p8', 't8']),
                waitFor: () => !hasCard(ME, 's8') && myTurn() && eng().topCombo === null
            },
            {
                target: () => (myTurn() ? [SOUTH] : ['#trick-cards-wrap']),
                mode: 'wait',
                title: '⑥ 개로 선 넘기기',
                text: () => '<p>폭탄이 이겼어요! 우리 팀 카드 점수는 <strong>' + teamTrickPoints(0) + '점</strong>이에요. 다시 내가 선이에요.</p>' +
                           '<p><strong>개</strong>는 선일 때 혼자 내는 카드로, 낸 즉시 <strong>선이 파트너에게</strong> 넘어가요. 점수는 0이지만 파트너에게 주도권을 줄 때 좋아요.</p>',
                hint: '<strong>개</strong> 카드를 고른 뒤 <strong>선택한 카드 내기</strong>!',
                onEnter: set(['DOG']),
                waitFor: () => !hasCard(ME, 'DOG')
            },
            {
                target: '.tichu-score-strip',
                title: '라운드의 끝과 점수',
                text: '<p>손패를 <strong>먼저 다 턴 순서</strong>(1위, 2위, 3위)로 나가요. 3명이 나가면 라운드가 끝나요.</p>' +
                      '<ul style="margin:0 0 6px;padding-left:18px">' +
                      '<li>꼴찌의 남은 카드 점수는 <strong>상대 팀</strong>에게, 꼴찌가 딴 트릭은 <strong>1위</strong>에게 가요.</li>' +
                      '<li>우리 팀이 <strong>1·2위</strong>를 하면 카드 점수 계산 없이 <strong>+200점</strong>!</li>' +
                      '<li>티츄 선언은 1위 성공 시 +100(그랜드 +200), 실패 시 같은 만큼 감점.</li></ul>' +
                      '<p><strong>1,000점</strong>을 먼저 넘는 팀이 승리해요.</p>',
                nextLabel: '진짜 게임 시작',
                onEnter: set(null)
            }
        ];

        const tutorial = window.BGTutorial.create({
            storageKey: STORAGE_KEY,
            steps,
            onStart: setup,
            onExit: teardown
        });
        window.tcTutorial = tutorial;

        function launch() {
            if (tutorial.isActive()) return;
            if (UI.inProgress() && !window.confirm('진행 중인 게임이 사라져요. 튜토리얼을 시작할까요?')) return;
            document.querySelectorAll('.bgt-offer').forEach(n => n.remove());
            tutorial.start();
        }

        api.start = launch;
        api.close = () => tutorial.exit();

        const btn = el('tutorial-btn');
        if (btn) {
            btn.classList.add('bgt-launch-btn');
            btn.addEventListener('click', launch);
        }

        window.BGTutorial.offer(tutorial, { text: '정해진 카드로 선언·교환·페어·폭탄까지 직접 해 보며 규칙을 배워 볼 수 있어요.' });

        if (new URLSearchParams(window.location.search).get('tutorial') === '1') {
            setTimeout(launch, 400);
        }
    });

    // 외부에서 쓰는 진입점: 페이지가 준비되기 전에는 아무 일도 하지 않는다
    const api = { start: function () {}, close: function () {} };
    window.TichuTutorial = api;
})();
