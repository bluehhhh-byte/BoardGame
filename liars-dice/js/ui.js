// #03 라이어스 다이스 — UI 컨트롤러
document.addEventListener('DOMContentLoaded', () => {
    const LD = window.LiarsDiceGame;
    const game = new LD();
    window.game = game;
    window.gameSpeed = 'normal';

    const $ = id => document.getElementById(id);
    const sound = () => window.ldSound;

    // ---------- 상태 ----------
    let selQ = 1;
    let selF = 2;
    let showHints = true;
    let animateDice = false;
    let lastTurnKey = '';
    let lastBidKey = '';
    let lastConfig = null;
    let setupPlayerCount = 4;
    const PERSONALITY_CYCLE = ['calculator', 'bluffer', 'cautious', 'hunter'];
    const setupSeats = window.LD_PLAYER_PRESETS.map((p, i) => ({
        name: p.name,
        isHuman: i === 0,
        personality: i === 0 ? 'calculator' : p.personality
    }));

    // ---------- 주사위 그리기 ----------
    const PIPS = {
        1: [[50, 50]],
        2: [[28, 28], [72, 72]],
        3: [[28, 28], [50, 50], [72, 72]],
        4: [[28, 28], [72, 28], [28, 72], [72, 72]],
        5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
        6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]]
    };

    function dieSvg(face, size, cls) {
        const pips = PIPS[face].map(([x, y]) => `<circle class="pip" cx="${x}" cy="${y}" r="${face === 1 ? 13 : 9}"/>`).join('');
        const klass = ['die', face === 1 ? 'is-one' : '', cls || ''].filter(Boolean).join(' ');
        return `<svg class="${klass}" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="주사위 ${face}"><rect class="body" x="6" y="6" width="88" height="88" rx="18"/>${pips}</svg>`;
    }

    function me() {
        return game.players.find(p => p.isHuman) || null;
    }

    function humanAlive() {
        return game.players.some(p => p.isHuman && p.diceCount > 0);
    }

    function isMyTurn() {
        const a = game.getActivePlayer();
        return game.state === 'BIDDING' && Boolean(a) && a.isHuman && a.diceCount > 0;
    }

    function openModal(id) { $(id).classList.add('open'); }
    function closeModal(id) { $(id).classList.remove('open'); }

    // ---------- 선택(수량/눈) 보정 ----------
    function resetSelection() {
        const p = me();
        if (!p || p.diceCount === 0) return;
        const bids = game.listValidBids(p.id);
        if (bids.length === 0) return;
        let pick = null;
        if (game.currentBid) {
            const q = game.minQuantityForFace(p.id, game.currentBid.face);
            if (q !== null) pick = { quantity: q, face: game.currentBid.face };
            if (pick && pick.quantity === game.currentBid.quantity && pick.face === game.currentBid.face) pick = null;
        } else {
            // 첫 입찰: 내가 가장 많이 가진 눈(1 제외)을 그 개수만큼
            let bestFace = 2;
            let bestCount = -1;
            for (let f = 6; f >= 2; f--) {
                const c = LD.countFace(p.dice, f);
                if (c > bestCount) { bestCount = c; bestFace = f; }
            }
            const q = Math.max(1, Math.min(bestCount, game.getTotalDice()));
            if (game.isValidBidFor(p.id, q, bestFace)) pick = { quantity: q, face: bestFace };
        }
        if (!pick) pick = bids[0];
        selQ = pick.quantity;
        selF = pick.face;
    }

    function ensureSelectionValid() {
        const p = me();
        if (!p || p.diceCount === 0 || game.state !== 'BIDDING') return;
        if (game.isValidBidFor(p.id, selQ, selF)) return;
        const q = game.minQuantityForFace(p.id, selF);
        if (q !== null) { selQ = q; return; }
        resetSelection();
    }

    // ---------- 렌더링 ----------
    function renderTopbar() {
        $('round-pill').textContent = '라운드 ' + Math.max(1, game.round);
        const a = game.getActivePlayer();
        let text = '대기 중';
        if (game.isGameOver) text = '게임 종료';
        else if (game.state === 'REVEAL') text = '컵 공개!';
        else if (a) text = '차례: ' + a.name;
        $('turn-indicator').textContent = text;
    }

    function renderOpponents() {
        const strip = $('opponents-strip');
        strip.innerHTML = '';
        const focus = me();
        const spectate = !focus || focus.diceCount === 0;
        const active = game.getActivePlayer();
        game.players.filter(p => !focus || p.id !== focus.id).forEach(p => {
            const card = document.createElement('div');
            const out = p.diceCount === 0;
            card.className = 'opp-card' + (out ? ' eliminated' : '') + (!out && active && active.id === p.id && game.state === 'BIDDING' ? ' active-turn' : '');
            card.style.setProperty('--opp-color', p.color);

            const lastBid = [...game.bidHistory].reverse().find(h => h.type === 'BID' && h.playerId === p.id);
            const last = out ? '탈락' : (lastBid ? `<strong>${lastBid.quantity} × ${lastBid.face}</strong> 입찰` : '대기');
            const label = window.LD_PERSONALITY_LABELS[p.personality] || '';

            let dice = '';
            if (out) {
                dice = '<span class="opp-last">주사위 없음</span>';
            } else if (spectate && game.state !== 'GAME_OVER') {
                dice = p.dice.map(d => dieSvg(d, 22)).join('');
            } else {
                for (let i = 0; i < p.diceCount; i++) dice += '<span class="cup-die" aria-hidden="true">?</span>';
            }
            card.innerHTML =
                `<div class="opp-row"><span class="opp-name">${escapeHtml(p.name)}</span><span class="opp-tag">${label}</span></div>` +
                `<div class="opp-cups" aria-label="주사위 ${p.diceCount}개">${dice}</div>` +
                `<div class="opp-last">${last}</div>`;
            strip.appendChild(card);
        });
    }

    function renderBidBoard() {
        const bid = game.currentBid;
        const display = $('bid-display');
        const key = bid ? bid.playerId + ':' + bid.quantity + ':' + bid.face + ':' + game.round : 'none:' + game.round;
        if (!bid) {
            display.innerHTML = '<span class="bid-empty">아직 입찰이 없어요</span>';
            $('bid-kicker').textContent = game.state === 'BIDDING' ? '라운드 ' + game.round + ' · 첫 입찰' : '';
            $('bid-owner').innerHTML = game.state === 'BIDDING' && game.getActivePlayer() ? '<strong>' + escapeHtml(game.getActivePlayer().name) + '</strong>이(가) 먼저 시작해요' : '';
        } else {
            display.innerHTML = `<span>${bid.quantity}</span><span class="times">×</span>${dieSvg(bid.face, 56)}`;
            const owner = game.players[bid.playerId];
            $('bid-kicker').textContent = '현재 입찰';
            $('bid-owner').innerHTML = `<strong style="color:${owner.color}">${escapeHtml(owner.name)}</strong>의 주장 · 테이블 전체에 ${bid.face === 1 ? '에이스(1)' : bid.face}${bid.face === 1 ? '' : '(1 포함)'}이 <strong>${bid.quantity}개 이상</strong>`;
        }
        if (key !== lastBidKey) {
            lastBidKey = key;
            display.classList.remove('pop');
            void display.offsetWidth;
            display.classList.add('pop');
        }
        $('dice-total').textContent = '테이블 위 주사위 ' + game.getTotalDice() + '개';

        const hist = $('bid-history');
        hist.innerHTML = '';
        game.bidHistory.forEach(h => {
            const chip = document.createElement('span');
            chip.className = 'hist-chip';
            chip.style.setProperty('--chip', h.color);
            const text = h.type === 'BID' ? `${escapeHtml(h.name)} ${h.quantity}×${h.face}` : (h.type === 'CHALLENGE' ? `${escapeHtml(h.name)}: 거짓말!` : `${escapeHtml(h.name)}: 정확히!`);
            chip.innerHTML = `<span class="dot"></span>${text}`;
            hist.appendChild(chip);
        });
        renderProbability();
    }

    function probRow(label, p) {
        const pct = Math.round(p * 100);
        const cls = p < 0.33 ? 'low' : (p < 0.6 ? 'mid' : 'high');
        return `<div class="prob-row"><div class="prob-label"><span>${label}</span><strong>${pct}%</strong></div><div class="prob-track"><div class="prob-fill ${cls}" style="width:${Math.max(2, pct)}%"></div></div></div>`;
    }

    function renderProbability() {
        const wrap = $('probability-meter');
        const p = me();
        if (!showHints || !p || p.diceCount === 0 || game.state !== 'BIDDING') {
            wrap.innerHTML = '';
            wrap.hidden = true;
            return;
        }
        wrap.hidden = false;
        const total = game.getTotalDice();
        let html = '';
        if (game.currentBid) {
            const b = game.currentBid;
            html += probRow('상대 주장이 참일 확률 (내 주사위 기준)', LD.bidTruthProbability(p.dice, total, b.quantity, b.face));
        }
        if (isMyTurn() && game.isValidBidFor(p.id, selQ, selF)) {
            html += probRow(`내 입찰 ${selQ}×${selF}이 참일 확률`, LD.bidTruthProbability(p.dice, total, selQ, selF));
        }
        wrap.innerHTML = html;
    }

    function renderMyZone() {
        const p = me();
        const zone = $('my-zone');
        if (!p) {
            zone.hidden = true;
            return;
        }
        zone.hidden = false;
        $('my-name').textContent = p.name + (p.diceCount === 0 ? ' · 탈락 (관전 중)' : ' · 주사위 ' + p.diceCount + '개');
        const diceBox = $('my-dice');
        diceBox.innerHTML = p.diceCount === 0 ? '<span class="my-hint">주사위를 모두 잃었어요. 남은 승부를 구경해 보세요!</span>' :
            p.dice.map(d => dieSvg(d, 54, animateDice ? 'roll-in' : '')).join('');
        animateDice = false;

        const line = $('my-bid-line');
        if (p.diceCount > 0 && game.state === 'BIDDING') {
            const b = game.currentBid;
            line.hidden = false;
            line.innerHTML = b
                ? `현재 입찰 <strong>${b.quantity} × ${b.face}</strong> · ${escapeHtml(game.players[b.playerId].name)}`
                : '아직 입찰이 없어요 · 첫 입찰을 해 보세요';
        } else {
            line.hidden = true;
        }

        const controls = $('bid-controls');
        controls.hidden = p.diceCount === 0;

        const myTurn = isMyTurn();
        ensureSelectionValid();
        const total = game.getTotalDice();

        $('qty-value').textContent = String(selQ);
        const minQ = game.minQuantityForFace(p.id, selF);
        $('qty-minus').disabled = !myTurn || minQ === null || selQ - 1 < minQ;
        $('qty-plus').disabled = !myTurn || selQ + 1 > total;

        const picker = $('face-picker');
        picker.innerHTML = '';
        for (let f = 1; f <= 6; f++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            const mine = LD.countFace(p.dice, f);
            btn.className = 'face-btn' + (f === selF ? ' selected' : '') + (mine > 0 ? ' mine' : '');
            btn.dataset.face = String(f);
            if (mine > 0) btn.dataset.mine = String(mine);
            btn.setAttribute('aria-label', `눈 ${f}${f === 1 ? '(에이스)' : ''}${mine > 0 ? ', 내 컵에 ' + mine + '개' : ''}`);
            btn.innerHTML = dieSvg(f, 40);
            btn.disabled = !myTurn || game.minQuantityForFace(p.id, f) === null;
            btn.addEventListener('click', () => selectFace(f));
            picker.appendChild(btn);
        }

        const valid = myTurn && game.isValidBidFor(p.id, selQ, selF);
        const bidBtn = $('bid-btn');
        bidBtn.disabled = !valid;
        bidBtn.textContent = valid ? `${selQ} × ${selF} 입찰` : (myTurn ? '올릴 수 없는 입찰' : '내 차례를 기다려요');
        $('challenge-btn').disabled = !game.canChallenge(p.id);
        const calza = $('calza-btn');
        calza.hidden = !game.useCalza;
        calza.disabled = !game.canCalza(p.id);

        if (p.diceCount > 0) {
            const c = LD.countFace(p.dice, selF);
            const ones = p.dice.filter(d => d === 1).length;
            $('my-hint').innerHTML = selF === 1
                ? `에이스(1)는 <strong>${ones}개</strong>`
                : `내 컵에 ${selF}: <strong>${c}개</strong>${ones > 0 ? ` (만능 1 ${ones}개 포함)` : ''}`;
        } else {
            $('my-hint').textContent = '';
        }
    }

    function renderAll() {
        if (!game.players || game.players.length === 0) return;
        const turnKey = game.round + ':' + game.bidHistory.length + ':' + game.state;
        if (turnKey !== lastTurnKey) {
            lastTurnKey = turnKey;
            if (isMyTurn()) resetSelection();
        }
        renderTopbar();
        renderOpponents();
        renderBidBoard();
        renderMyZone();
        renderProbability();
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // ---------- 컨트롤 ----------
    function selectFace(f) {
        const p = me();
        if (!p || !isMyTurn()) return;
        if (sound()) sound().playClick();
        selF = f;
        if (!game.isValidBidFor(p.id, selQ, f)) {
            const q = game.minQuantityForFace(p.id, f);
            if (q !== null) selQ = q;
        }
        renderAll();
    }

    $('qty-plus').addEventListener('click', () => {
        if (!isMyTurn()) return;
        if (sound()) sound().playClick();
        selQ = Math.min(game.getTotalDice(), selQ + 1);
        renderAll();
    });

    $('qty-minus').addEventListener('click', () => {
        const p = me();
        if (!p || !isMyTurn()) return;
        const minQ = game.minQuantityForFace(p.id, selF);
        if (minQ === null || selQ - 1 < minQ) return;
        if (sound()) sound().playClick();
        selQ -= 1;
        renderAll();
    });

    $('bid-btn').addEventListener('click', () => {
        const p = me();
        if (!p || !isMyTurn()) return;
        game.placeBid(p.id, selQ, selF);
    });

    $('challenge-btn').addEventListener('click', () => {
        const p = me();
        if (p) game.challenge(p.id);
    });

    $('calza-btn').addEventListener('click', () => {
        const p = me();
        if (p) game.callCalza(p.id);
    });

    document.addEventListener('keydown', e => {
        const isInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA';
        if (isInput || document.querySelector('.modal-backdrop.open')) return;
        if (e.key === 'Enter') {
            const b = $('bid-btn');
            if (!b.disabled) b.click();
        }
    });

    // ---------- 게임 이벤트 ----------
    window.onLDStateChange = () => renderAll();

    window.onLDRoundStart = () => {
        closeModal('reveal-modal');
        animateDice = true;
        lastTurnKey = '';
        if (sound()) sound().playShake();
    };

    window.onLDBidPlaced = () => {
        if (sound()) sound().playBid();
    };

    function resultHtml(rev, g) {
        const caller = g.players[rev.callerId];
        const bidder = g.players[rev.bidderId];
        const q = rev.bid.quantity;
        const f = rev.bid.face;
        const loser = rev.loserId !== null ? g.players[rev.loserId] : null;
        const tail = loser ? `<br><strong>${escapeHtml(loser.name)}</strong> 주사위 1개를 잃어요 (남은 ${loser.diceCount}개)${rev.eliminatedId === loser.id ? ' — <strong>탈락!</strong>' : ''}.` : '';
        let html;
        let cls;
        if (rev.type === 'CHALLENGE') {
            if (rev.success) {
                html = `<strong>도전 성공!</strong> ${escapeHtml(bidder.name)}의 주장(${q} × ${f})은 거짓이었어요. 실제로는 <strong>${rev.count}개</strong>뿐이에요.`;
            } else {
                html = `<strong>도전 실패!</strong> 주장(${q} × ${f})은 사실이에요. 실제로 <strong>${rev.count}개</strong>가 있어서 ${q}개 이상 맞아요.`;
            }
            cls = rev.callerId === (me() ? me().id : -1) ? (rev.success ? 'good' : 'bad') : '';
        } else {
            const gain = rev.gainerId !== null ? `<br><strong>${escapeHtml(caller.name)}</strong> 주사위 1개 회복 (${caller.diceCount}개)!` : '';
            html = rev.success
                ? `<strong>정확히 적중!</strong> 실제로 딱 <strong>${rev.count}개</strong>였어요.${gain}${rev.gainerId === null ? '<br>(이미 주사위가 5개라 더 늘어나지는 않아요.)' : ''}`
                : `<strong>빗나갔어요.</strong> 실제로는 <strong>${rev.count}개</strong>였고, 주장(${q} × ${f})과 정확히 같지 않아요.`;
            cls = rev.callerId === (me() ? me().id : -1) ? (rev.success ? 'good' : 'bad') : '';
        }
        return { html: html + tail, cls };
    }

    window.onLDReveal = (rev, g) => {
        const caller = g.players[rev.callerId];
        const bidder = g.players[rev.bidderId];
        $('reveal-kicker').textContent = rev.type === 'CHALLENGE' ? 'LIAR! 도전' : 'SPOT ON! 정확히';
        $('reveal-title').textContent = rev.type === 'CHALLENGE' ? '컵을 열어요!' : '정확히 맞을까요?';
        $('reveal-claim').innerHTML = `<strong style="color:${caller.color}">${escapeHtml(caller.name)}</strong> &rarr; <strong style="color:${bidder.color}">${escapeHtml(bidder.name)}</strong>의 주장 <strong>${rev.bid.quantity} × ${rev.bid.face}</strong>` +
            (rev.type === 'CHALLENGE' ? ' 에 &ldquo;거짓말!&rdquo;' : ' 에 &ldquo;정확히!&rdquo;');

        const table = $('reveal-table');
        table.innerHTML = '';
        let delay = 0;
        rev.snapshot.forEach(s => {
            const row = document.createElement('div');
            row.className = 'reveal-row' + (s.diceCount === 0 ? ' is-out' : '');
            row.style.setProperty('--row-color', s.color);
            const role = s.id === rev.bidderId ? '입찰자' : (s.id === rev.callerId ? (rev.type === 'CHALLENGE' ? '도전자' : '정확히') : '');
            let hits = 0;
            const diceHtml = s.dice.map(d => {
                const hit = d === rev.bid.face || (rev.bid.face !== 1 && d === 1);
                if (hit) hits++;
                delay += 70;
                return dieSvg(d, 30, (hit ? 'is-hit ' : 'is-dim ') + 'pop').replace('<svg ', `<svg style="animation-delay:${delay}ms" `);
            }).join('');
            row.innerHTML = `<div class="reveal-name">${escapeHtml(s.name)}<small>${role}</small></div><div class="reveal-dice">${diceHtml || '<small>탈락</small>'}</div><div class="reveal-count">${hits}개</div>`;
            table.appendChild(row);
        });

        const res = resultHtml(rev, g);
        const box = $('reveal-result');
        box.className = 'reveal-result' + (res.cls ? ' ' + res.cls : '');
        box.innerHTML = res.html;

        const alive = g.getAlivePlayers().length;
        const btn = $('continue-btn');
        const needsClick = humanAlive();
        btn.style.display = needsClick ? 'inline-flex' : 'none';
        btn.textContent = alive <= 1 ? '최종 결과 보기' : '다음 라운드';
        openModal('reveal-modal');

        if (sound()) {
            sound().playChallenge();
            setTimeout(() => {
                if (!sound()) return;
                sound().playReveal();
                const meP = me();
                if (rev.loserId !== null && meP && rev.loserId === meP.id) sound().playLoseDie();
                else if (rev.gainerId !== null && meP && rev.gainerId === meP.id) sound().playGain();
            }, 450);
        }
    };

    $('continue-btn').addEventListener('click', () => {
        if (sound()) sound().playClick();
        game.continueRound();
    });

    window.onLDGameOver = ranking => {
        closeModal('reveal-modal');
        if (sound()) sound().playFanfare();
        const champ = ranking[0];
        $('winner-spotlight').innerHTML =
            `<div style="font-size:20px;font-weight:800;color:${champ.player.color}">${escapeHtml(champ.player.name)} 우승!</div>` +
            `<div style="margin-top:4px;font-size:14px;color:#d9d2c2">남은 주사위 ${champ.diceLeft}개 · 라운드 ${game.round}</div>`;
        const pod = $('podium-container');
        pod.innerHTML = '';
        ranking.forEach(r => {
            const row = document.createElement('div');
            row.className = 'podium-row';
            row.style.setProperty('--row-color', r.player.color);
            row.innerHTML = `<span><strong>#${r.rank}</strong> ${escapeHtml(r.player.name)}</span><span>${r.diceLeft > 0 ? '주사위 ' + r.diceLeft + '개' : '탈락'}</span>`;
            pod.appendChild(row);
        });
        openModal('game-over-modal');
    };

    window.onLDLog = entry => {
        const list = $('game-log-list');
        const item = document.createElement('div');
        item.textContent = '[' + (entry.time ? entry.time.slice(11, 19) : '') + '] ' + entry.text;
        list.insertBefore(item, list.firstChild);
    };

    // ---------- 설정 모달 ----------
    function renderSeatsConfig() {
        const list = $('seats-config-list');
        list.innerHTML = '';
        for (let i = 0; i < setupPlayerCount; i++) {
            const seat = setupSeats[i];
            const row = document.createElement('div');
            row.className = 'seat-row';
            row.style.setProperty('--seat-color', window.LD_PLAYER_PRESETS[i].color);

            const input = document.createElement('input');
            input.className = 'seat-name-input';
            input.value = seat.name;
            input.setAttribute('aria-label', '플레이어 ' + (i + 1) + ' 이름');
            input.addEventListener('input', () => { seat.name = input.value; });

            const btn = document.createElement('button');
            btn.type = 'button';
            if (i === 0) {
                btn.className = 'seat-type-btn' + (seat.isHuman ? ' is-human' : '');
                btn.textContent = seat.isHuman ? '사람' : '관전(AI)';
                btn.addEventListener('click', () => { seat.isHuman = !seat.isHuman; renderSeatsConfig(); });
            } else {
                btn.className = 'seat-type-btn';
                btn.textContent = window.LD_PERSONALITY_LABELS[seat.personality];
                btn.title = '눌러서 AI 성향 바꾸기';
                btn.addEventListener('click', () => {
                    const idx = PERSONALITY_CYCLE.indexOf(seat.personality);
                    seat.personality = PERSONALITY_CYCLE[(idx + 1) % PERSONALITY_CYCLE.length];
                    renderSeatsConfig();
                });
            }
            row.appendChild(input);
            row.appendChild(btn);
            list.appendChild(row);
        }
    }

    document.querySelectorAll('#player-count-picker .seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            setupPlayerCount = Number(btn.dataset.count);
            document.querySelectorAll('#player-count-picker .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
            renderSeatsConfig();
        });
    });

    $('start-game-btn').addEventListener('click', () => {
        const seats = setupSeats.slice(0, setupPlayerCount).map((s, i) => ({
            name: s.name || window.LD_PLAYER_PRESETS[i].name,
            isHuman: i === 0 && s.isHuman,
            personality: i === 0 ? s.personality : s.personality
        }));
        lastConfig = { seats, useCalza: $('calza-toggle').checked };
        closeModal('setup-modal');
        closeModal('reveal-modal');
        closeModal('game-over-modal');
        $('close-setup-btn').style.display = 'inline-flex';
        $('game-log-list').innerHTML = '';
        if (sound()) sound().playClick();
        game.startNewGame(lastConfig);
    });

    // ---------- 상단 버튼 ----------
    $('setup-btn').addEventListener('click', () => openModal('setup-modal'));
    $('close-setup-btn').addEventListener('click', () => closeModal('setup-modal'));
    $('rules-btn').addEventListener('click', () => openModal('rules-modal'));
    $('close-rules-btn').addEventListener('click', () => closeModal('rules-modal'));
    $('log-toggle-btn').addEventListener('click', () => $('log-drawer').classList.toggle('open'));
    $('close-log-btn').addEventListener('click', () => $('log-drawer').classList.remove('open'));
    $('hint-btn').addEventListener('click', () => {
        showHints = !showHints;
        $('hint-btn').textContent = showHints ? '확률 힌트 ON' : '확률 힌트 OFF';
        renderAll();
    });
    $('speed-btn').addEventListener('click', () => {
        window.gameSpeed = window.gameSpeed === 'normal' ? 'fast' : 'normal';
        $('speed-btn').textContent = window.gameSpeed === 'fast' ? '고속' : '보통';
    });
    $('mute-btn').addEventListener('click', () => {
        const m = sound() ? sound().toggleMute() : false;
        $('mute-btn').textContent = m ? '음소거' : '사운드 ON';
    });
    $('restart-btn').addEventListener('click', () => {
        closeModal('game-over-modal');
        game.startNewGame(lastConfig);
    });
    $('gameover-setup-btn').addEventListener('click', () => {
        closeModal('game-over-modal');
        openModal('setup-modal');
    });

    renderSeatsConfig();
});
