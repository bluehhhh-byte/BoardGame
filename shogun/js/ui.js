/* 쇼군 UI — 모바일 세로 우선. 엔진(ShogunEngine)·AI(ShogunAI)와 분리된 화면 계층 */
(function () {
  'use strict';
  const E = window.ShogunEngine, AI = window.ShogunAI, SND = window.ShogunAudio;
  const { ShogunGame, ACTIONS, ACTION_INFO, SPECIALS, EVENTS, WINTER_EVENTS, SEASONS, COLORS, REGIONS, NAMES } = E;
  const SAVE = 'shogun-save-v1', SETK = 'shogun-settings-v1';
  const $ = s => document.querySelector(s);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 불가 */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  let G = null, timer = null, lastModalKey = null;
  let ui = { sel: null, slot: null, draft: { slots: {}, bid: 0 }, target: null, count: 1, seenYear: 0, overShown: false };
  let settings = Object.assign({ n: 4, color: 0, seed: 1 + Math.floor(Math.random() * 99999), side: 'sun' }, store.get(SETK) || {});

  // ---------- 저장 ----------
  function save() { if (G) store.set(SAVE, { s: G.serialize(), ui: { draft: ui.draft, seenYear: ui.seenYear, overShown: ui.overShown } }); }
  function load() {
    const d = store.get(SAVE); if (!d || !d.s) return false;
    try { G = ShogunGame.restore(d.s); Object.assign(ui, d.ui || {}); ui.sel = null; ui.slot = null; ui.target = null; return true; }
    catch (e) { store.del(SAVE); return false; }
  }

  // ---------- 시작 화면 ----------
  function seg(el, items, cur, onPick, label) {
    el.innerHTML = items.map(it => `<button type="button" role="radio" aria-checked="${it.v === cur}" data-v="${it.v}" aria-label="${label}: ${it.aria || it.t}">${it.t}</button>`).join('');
    el.onclick = ev => { const b = ev.target.closest('button'); if (b) { onPick(b.dataset.v); renderSetup(); } };
  }
  function renderSetup() {
    seg($('#seg-n'), [3, 4, 5].map(n => ({ v: String(n), t: `${n}인`, aria: `${n}인(AI ${n - 1}명)` })), String(settings.n), v => { settings.n = +v; store.set(SETK, settings); }, '인원');
    seg($('#seg-color'), COLORS.map(c => ({ v: String(c.id), t: `<span class="sw" style="background:${c.color}"></span>${c.name}`, aria: `${c.name}색` })), String(settings.color), v => { settings.color = +v; store.set(SETK, settings); }, '색');
    seg($('#seg-side'), [{ v: 'sun', t: '☀ 해 면' }, { v: 'moon', t: '☾ 달 면' }], settings.side, v => { settings.side = v; store.set(SETK, settings); }, '보드 면');
    $('#seed').value = settings.seed;
    $('#resume-btn').hidden = !store.get(SAVE);
  }
  function startGame() {
    const seed = parseInt($('#seed').value, 10) || 1; settings.seed = seed; store.set(SETK, settings);
    G = new ShogunGame({ players: settings.n, seed, side: settings.side, humans: [0], humanColor: settings.color });
    ui = { sel: null, slot: null, draft: { slots: {}, bid: 0 }, target: null, count: 1, seenYear: 0, overShown: false };
    lastModalKey = null; store.del(SAVE); enterGame(); pump();
  }
  function enterGame() { $('#setup').hidden = true; $('#game').hidden = false; }

  // ---------- 진행 ----------
  function pump() {
    clearTimeout(timer);
    let r;
    try { r = G.advance(AI, { step: true }); } catch (e) { console.error(e); r = { waiting: 'error' }; }
    save(); render();
    if (r.stepped) timer = setTimeout(pump, reduce ? 0 : 420);
  }
  function human() { return G.s.players.find(p => p.human); }
  function me() { return human().id; }
  const col = pid => COLORS[G.s.players[pid].color];
  const pname = pid => pid === null || pid === undefined ? '중립' : (G.s.players[pid].human ? `나(${col(pid).name})` : `${col(pid).name}군`);

  // ---------- 렌더 ----------
  function render() {
    if (!G) return;
    const s = G.s;
    $('#bar-mid').innerHTML = s.phase === 'OVER'
      ? '<b>쇼군</b> <span>게임 종료</span>'
      : `<b>${s.year}년차 ${SEASONS[s.season]}</b> <span>라운드 ${Math.min(s.round, 8)}/8 · ${phaseLabel()}</span><br><span>자금 ${human().gold} · 쌀 ${human().rice} · 점수 ${human().vp}</span>`;
    renderInfo(); renderOrder(); renderPanel(); renderMap(); renderPlayers(); renderLog();
    modalCheck();
  }
  function phaseLabel() {
    const s = G.s;
    if (s.phase === 'PLAN') return s.plans[me()] ? '다른 계획 대기' : '계획 단계';
    if (s.phase === 'SPECIAL') return '특수 카드 선택';
    if (s.phase === 'EXEC') return `행동 ${Math.min(s.execIdx + 1, 10)}/10`;
    return '종료';
  }
  function evCard(id, cls) { const e = EVENTS.find(x => x.id === id); return `<div class="evc ${cls || ''}"><b>${e.name}</b>${e.desc}</div>`; }
  function renderInfo() {
    const s = G.s; let html = '<section class="panel" aria-label="이벤트"><h2>이벤트</h2>';
    if (s.phase === 'PLAN' || s.phase === 'OVER') {
      html += s.phase === 'PLAN' && s.cands ? `<p class="note">이번 라운드 후보 3장 중 입찰 공개 때 1장이 결정됩니다.</p><div class="ev">${s.cands.map(c => evCard(c)).join('')}</div>` : '';
    } else html += `<div class="ev">${s.cands.map(c => evCard(c, c === s.event ? 'pick' : 'dim')).join('')}</div>`;
    if (s.winterEvent) { const w = WINTER_EVENTS.find(x => x.id === s.winterEvent); html += `<p class="note">지난 겨울: ${w.name} — ${w.desc}</p>`; }
    $('#s-info').innerHTML = html + '</section>';
  }
  function renderOrder() {
    const s = G.s; if (s.phase === 'OVER') { $('#s-order').innerHTML = ''; return; }
    const shown = s.phase === 'EXEC' ? Math.max(5, s.execIdx + 1) : 5;
    const cells = s.actionOrder.map((a, i) => {
      const vis = i < shown, cls = [vis ? '' : 'hid', s.phase === 'EXEC' && i === s.execIdx ? 'now' : '', s.phase === 'EXEC' && i < s.execIdx ? 'done' : ''].join(' ');
      return `<div class="st ${cls}" aria-label="${i + 1}번째 행동 ${vis ? ACTION_INFO[a].ko : '비공개'}"><div><i>${i + 1}</i><br>${vis ? ACTION_INFO[a].ko : '?'}</div></div>`;
    }).join('');
    $('#s-order').innerHTML = `<section class="panel" aria-label="행동 순서"><h2>행동 순서 <small class="note">1~5 공개 · 6~10 비공개</small></h2><div class="strip">${cells}</div>${s.turnOrder && s.turnOrder.length && s.phase === 'EXEC' ? `<p class="note">턴 순서: ${s.turnOrder.map(pname).join(' → ')}</p>` : ''}</section>`;
  }

  function renderPlayers() {
    const s = G.s;
    $('#s-players').innerHTML = `<section class="panel" aria-label="플레이어"><h2>가문</h2><div class="pl">${s.players.map(p => {
      const sp = p.special ? SPECIALS.find(c => c.id === p.special).ko : '—';
      return `<div class="pc ${p.human ? 'me' : ''}" style="--oc:${col(p.id).color}"><b>${pname(p.id)}</b><br>자금 ${p.gold} · 쌀 ${p.rice} · 점수 <b>${p.vp}</b><br>지방 ${G.owned(p.id).length} · 군대 ${G.armiesOf(p.id)}/${E.ARMY_SUPPLY}<br><span class="note">${s.phase === 'PLAN' ? (s.plans[p.id] ? '계획 완료' : '계획 중') : `입찰 ${p.bid} · ${sp}`}</span></div>`;
    }).join('')}</div></section>`;
  }

  function provHtml(id) {
    const s = G.s, p = s.prov[id], y = G.yields(id);
    const o = p.owner === null ? -1 : p.owner;
    const cls = ['pv-c', p.owner !== null ? 'own' : '', ui.sel === id ? 'sel' : '', nbSet().has(id) ? 'nb' : '', tgSet().has(id) ? 'tg' : '', s.lastBattle && (s.lastBattle.to === id || s.lastBattle.from === id) && !reduce ? 'lb' : ''].join(' ');
    const b = `${p.castle ? '<em>성</em>' : ''}${p.temple ? '<em>사</em>' : ''}${p.theater ? '<em>극</em>' : ''}`;
    const label = `${NAMES[id]}, ${p.owner === null ? '중립' : pname(p.owner)}, 군대 ${p.armies}, 쌀 ${y.rice} 세금 ${y.tax}${p.castle ? ', 성' : ''}${p.temple ? ', 사찰' : ''}${p.theater ? ', 극장' : ''}${p.revolt ? ', 반란 표지' : ''}`;
    const oc = p.owner === null ? '#888' : col(p.owner).color;
    return `<button type="button" class="${cls}" data-act="prov" data-id="${id}" data-o="${o}" style="--oc:${oc}" aria-label="${label}"><span class="n">${NAMES[id]}</span><span class="a" style="color:${oc === '#888' ? '#bbb' : oc}">${p.armies}</span><span class="y">쌀${y.rice} 세${y.tax}</span><span class="b">${b}${p.revolt ? '<em class="rv">⚑반란</em>' : ''}</span></button>`;
  }
  function nbSet() { return new Set(ui.sel === null ? [] : G.neighbors(ui.sel).map(e => e.to)); }
  function tgSet() {
    const pe = G.s.pending;
    if (pe && pe.kind === 'order' && G.isHuman(pe.player)) return new Set(G.legalOrders(pe.player, pe.from, pe.friendly).map(o => o.to));
    return new Set();
  }
  function renderMap() {
    const s = G.s;
    let html = '<section class="panel" aria-label="지도"><h2>지도 <small class="note">' + (s.side === 'moon' ? '달 면' : '해 면') + '</small></h2><div class="map">';
    REGIONS.forEach(r => {
      const ids = [0, 1, 2, 3].map(c => r.id * 4 + c);
      const on = ids.some(i => s.prov[i].active);
      html += `<div class="reg ${on ? '' : 'off'}"><h3>${r.name}${on ? '' : ' (3인 제외)'}</h3><div class="prow">${ids.map(i => s.prov[i].active ? provHtml(i) : `<div class="pv-c" aria-hidden="true"><span class="n">${NAMES[i]}</span><span class="y">제외</span></div>`).join('')}</div></div>`;
    });
    html += '</div><div class="det" id="det">' + detail() + '</div></section>';
    $('#s-map').innerHTML = html;
  }
  function detail() {
    if (ui.sel === null) return '지방을 탭하면 인접 지방(점선)이 표시됩니다. 🌊=해로 연결.';
    const id = ui.sel, p = G.s.prov[id];
    return `<b>${NAMES[id]}</b> (${REGIONS[Math.floor(id / 4)].name}) · ${p.owner === null ? '중립(농민 2)' : pname(p.owner)} · 군대 ${p.armies}<br>인접: ${G.neighbors(id).map(e => NAMES[e.to] + (e.sea ? '🌊' : '')).join(', ')}`;
  }

  // ----- 패널 -----
  function renderPanel() {
    const s = G.s, el = $('#s-panel');
    if (s.phase === 'OVER') { el.innerHTML = `<section class="panel"><h2>게임 종료</h2><p>승자: <b>${pname(s.result.winner)}</b></p><button class="btn primary" data-act="newgame">새 게임</button></section>`; return; }
    if (s.phase === 'PLAN' && !s.plans[me()]) { el.innerHTML = planHtml(); return; }
    if (s.phase === 'SPECIAL') { el.innerHTML = specialHtml(); return; }
    if (s.pending && s.pending.kind === 'order' && G.isHuman(s.pending.player)) { el.innerHTML = orderHtml(); return; }
    const cur = s.phase === 'EXEC' ? G.currentExec() : null;
    el.innerHTML = `<section class="panel" aria-live="polite"><h2>진행 중</h2><p class="note">${cur ? `${pname(cur.player)} — ${ACTION_INFO[cur.action].ko}` : 'AI 계획 대기'}</p><p class="note">${lastLine()}</p></section>`;
  }
  function lastLine() { const l = G.s.log[G.s.log.length - 1]; return l ? l.msg : ''; }

  function planHtml() {
    const s = G.s, d = ui.draft, pid = me(), pl = s.players[pid];
    const owned = G.owned(pid), used = new Set(Object.values(d.slots).filter(v => v !== null && v !== undefined));
    const assigned = ACTIONS.filter(a => Number.isInteger(d.slots[a])).length;
    const slots = ACTIONS.map(a => {
      const idx = s.actionOrder.indexOf(a), pos = idx < 5 ? `${idx + 1}번째` : '비공개 순서', v = d.slots[a];
      return `<button type="button" class="slot ${ui.slot === a ? 'on' : ''}" data-act="slot" data-a="${a}" aria-pressed="${ui.slot === a}" aria-label="${ACTION_INFO[a].ko}, ${pos}, ${Number.isInteger(v) ? NAMES[v] + ' 배정됨' : '미배정'}"><span class="nm"><b>${ACTION_INFO[a].ko}</b><small>${ACTION_INFO[a].desc} · ${pos}</small></span>${Number.isInteger(v) ? `<span class="pv">${NAMES[v]}</span>` : '<span class="none">탭하여 배정</span>'}</button>`;
    }).join('');
    const picker = owned.map(p => {
      const y = G.yields(p.id), isCur = ui.slot && d.slots[ui.slot] === p.id, dis = !ui.slot || (used.has(p.id) && !isCur);
      const where = ACTIONS.find(a => d.slots[a] === p.id);
      return `<button type="button" class="pk ${isCur ? 'cur' : ''}" data-act="pick" data-id="${p.id}" ${dis ? 'disabled' : ''} aria-label="${NAMES[p.id]} 카드, 군대 ${p.armies}, 쌀 ${y.rice} 세금 ${y.tax}${where ? ', ' + ACTION_INFO[where].ko + '에 배정됨' : ''}"><b>${NAMES[p.id]}</b> · 군대 ${p.armies}<br>쌀${y.rice} 세${y.tax}${p.revolt ? ' <span class="warn">⚑반란</span>' : ''}${where ? ` · ${ACTION_INFO[where].ko}` : ''}</button>`;
    }).join('');
    const maxBid = Math.min(pl.gold, 12);
    return `<section class="panel" aria-label="계획"><h2>비밀 계획 <small class="note">지방 카드는 한 장당 한 행동</small></h2>
      <p class="note">① 행동을 탭 → ② 지방 카드 선택 → ③ 입찰 → ④ 확정. 상대에겐 비공개입니다. 지방이 모자라면 일부 행동은 비워 둡니다.</p>
      <div class="slots">${slots}</div>
      <h3>보유 지방 카드 ${ui.slot ? `· 「${ACTION_INFO[ui.slot].ko}」에 배정` : '· 먼저 행동을 고르세요'}</h3>
      <div class="picker">${picker}</div>
      <h3>입찰 (턴 순서·특수 카드 선택 우선, 자금에서 지불)</h3>
      <div class="bidrow"><button class="btn" data-act="bid-" aria-label="입찰액 줄이기">−</button><b aria-live="polite">${d.bid}</b><button class="btn" data-act="bid+" aria-label="입찰액 늘리기" ${d.bid >= maxBid ? 'disabled' : ''}>＋</button><span class="note">보유 자금 ${pl.gold}</span></div>
      <p class="note">배정 ${assigned}/10 · 입찰 ${d.bid}</p>
      <div class="row"><button class="btn" data-act="auto">AI 추천 계획</button><button class="btn" data-act="clear">비우기</button></div>
      <button class="btn primary" data-act="confirm" style="width:100%">계획 확정</button></section>`;
  }

  function specialHtml() {
    const s = G.s, pe = s.pending, mine = pe && G.isHuman(pe.player);
    const order = s.selection.order.map((p, i) => `${i < s.selection.idx ? '✔' : i === s.selection.idx ? '▶' : ''}${pname(p)}(${s.players[p].bid})`).join(' › ');
    const cards = SPECIALS.map(c => { const taken = s.players.find(p => p.special === c.id); return `<button type="button" class="spc" data-act="special" data-id="${c.id}" ${(!mine || taken) ? 'disabled' : ''} aria-label="${c.ko}. ${c.desc}${taken ? ', 선택됨' : ''}"><b>${c.ko}</b><br>${c.desc}${taken ? ` — ${pname(taken.id)}` : ''}</button>`; }).join('');
    return `<section class="panel" aria-label="특수 카드"><h2>입찰 공개 · 특수 카드 선택</h2><p class="note">선택 순서(입찰 높은 순): ${order}</p><p>${mine ? '<b class="good">내 차례</b> — 카드 번호가 곧 이번 라운드 턴 순서입니다.' : 'AI가 고르는 중…'}</p><div class="sp">${cards}</div></section>`;
  }

  function orderHtml() {
    const s = G.s, pe = s.pending, legal = G.legalOrders(pe.player, pe.from, pe.friendly), from = s.prov[pe.from];
    if (!legal.find(o => o.to === ui.target)) { ui.target = legal[0].to; ui.count = legal[0].max; }
    const cur = legal.find(o => o.to === ui.target); ui.count = Math.max(1, Math.min(ui.count, cur.max));
    const t = s.prov[ui.target];
    const tg = legal.map(o => { const q = s.prov[o.to]; const k = o.kind === 'move' ? '아군 이동' : o.kind === 'neutral' ? `중립 농민 ${q.armies}` : `${pname(q.owner)} 방어 ${q.armies}`; return `<button type="button" class="tg-b ${o.to === ui.target ? 'on' : ''}" data-act="target" data-id="${o.to}" aria-pressed="${o.to === ui.target}" aria-label="${NAMES[o.to]}로 ${k}${o.sea ? ', 해로' : ''}"><b>${NAMES[o.to]}</b>${o.sea ? ' 🌊' : ''} · ${k}</button>`; }).join('');
    const att = cur.kind !== 'move';
    return `<section class="panel" aria-label="이동 명령"><h2>${ACTION_INFO[pe.action].ko} — ${NAMES[pe.from]}</h2><p class="note">${NAMES[pe.from]} 군대 ${from.armies} (1군은 반드시 남음). ${pe.friendly ? '아군 지방으로만 이동 가능.' : '인접 지방으로 이동하거나 공격합니다.'}</p><div class="tgt">${tg}</div>
      <div class="bidrow"><button class="btn" data-act="cnt-" aria-label="이동 군대 줄이기">−</button><b aria-live="polite">${ui.count}</b><button class="btn" data-act="cnt+" aria-label="이동 군대 늘리기">＋</button><button class="btn" data-act="cntmax">최대 ${cur.max}</button></div>
      <p class="note">${att ? `${NAMES[ui.target]} ${t.owner === null ? '중립' : pname(t.owner)} ${t.armies}군을 공격 — 동률은 방어 승리, 승자도 패자 낙하 수만큼 잃습니다.` : '아군 지방으로 이동합니다.'}</p>
      <div class="row"><button class="btn primary" data-act="go">${att ? '공격 실행' : '이동 실행'}</button><button class="btn" data-act="hold">이동 안 함</button></div></section>`;
  }

  function renderLog() {
    $('#log-list').innerHTML = G.s.log.slice(-120).reverse().map(l => `<li class="${l.kind}">${l.msg}</li>`).join('');
  }

  // ---------- 모달 ----------
  function openModal(html) { $('#modal-box').innerHTML = html; $('#modal').hidden = false; $('#modal-box').focus(); }
  function closeModal() { $('#modal').hidden = true; }
  function modalCheck() {
    const s = G.s;
    if (s.lastScore && s.lastScore.year > ui.seenYear && $('#modal').hidden) {
      ui.seenYear = s.lastScore.year; save(); SND.play('score');
      const rows = s.lastScore.rows;
      openModal(`<h2 id="modal-h">${s.lastScore.year}년차 겨울 점수</h2><table><thead><tr><th>가문</th><th>지방</th><th>건물</th><th>지역</th><th>+점</th><th>누계</th></tr></thead><tbody>${s.players.map(p => `<tr><td>${pname(p.id)}</td><td>${rows[p.id].prov}</td><td>${rows[p.id].build}</td><td>${rows[p.id].region}</td><td><b>+${rows[p.id].total}</b></td><td>${p.vp}</td></tr>`).join('')}</tbody></table><p class="note">지방 1점·건물 1점·지역별 성 3/사찰 2/극장 1 다수(동률은 각자 1점 적게).</p><button class="btn primary" data-act="closeModal" style="width:100%">계속</button>`);
    } else if (s.phase === 'OVER' && !ui.overShown && $('#modal').hidden) {
      ui.overShown = true; save(); SND.play('win');
      openModal(`<h2 id="modal-h">게임 종료</h2><p>승자: <b>${pname(s.result.winner)}</b></p><ol>${s.result.ranking.map(i => `<li>${pname(i)} — ${s.players[i].vp}점 (전쟁 자금 ${s.players[i].gold})</li>`).join('')}</ol><button class="btn primary" data-act="newgame" style="width:100%">새 게임</button><button class="btn" data-act="closeModal" style="width:100%;margin-top:6px">닫기</button>`);
    }
  }
  function rulesHtml() {
    return `<h2 id="modal-h">룰북 · 튜토리얼</h2>
    <h3>한눈에</h3><ul><li>2년 = (봄·여름·가을 + 겨울) × 2 = 8라운드. 겨울마다 점수.</li><li>점수: 지방 1점, 건물 1점, 지역(5곳)마다 성 3·사찰 2·극장 1의 최다 보유(동률이면 각자 1점 적게).</li><li>끝나면 최다 점수 승, 동점이면 전쟁 자금.</li></ul>
    <h3>라운드 진행</h3><ol><li><b>행동 순서</b>: 행동 카드 10장을 섞어 1~5번째만 공개.</li><li><b>비밀 계획</b>: 10개 행동에 보유 지방 카드를 한 장씩(중복 불가) 놓고, 입찰액을 정합니다.</li><li><b>이벤트</b>: 후보 3장 중 1장이 결정되어 수입·건설비·반란 등에 영향.</li><li><b>입찰 공개</b>: 높은 순서대로 특수 카드(+1 세금, +1 쌀, 6군 배치, +1 공격, +1 방어)를 고르고, 카드 번호가 턴 순서가 됩니다.</li><li><b>실행</b>: 행동 1→10 순서로, 각 행동마다 턴 순서대로 처리. 할 수 없으면 건너뜁니다.</li></ol>
    <h3>행동</h3><ul>${ACTIONS.map(a => `<li><b>${ACTION_INFO[a].ko}</b> — ${ACTION_INFO[a].desc}</li>`).join('')}</ul>
    <h3>전투 · 큐브 타워</h3><ul><li>공격 군대·방어 군대·타워에 남은 큐브를 섞어 일부가 떨어집니다. 더 많이 떨어진 쪽이 승리(동률은 방어).</li><li>패자는 전멸, 승자도 패자 낙하 수만큼 잃습니다. 승리한 공격군이 지방을 차지합니다.</li><li>안 떨어진 큐브는 타워에 남아 다음 전투에 섞입니다(이 게임은 seed 기반 모델로 재현).</li><li>이동 때 출발 지방에 1군은 반드시 남깁니다.</li></ul>
    <h3>쌀 · 반란</h3><ul><li>쌀 징발·세금 징수 뒤 그 지방에 반란 표지가 놓이고, 표지가 있는 지방에서 다시 징발하면 반란 전투가 일어납니다.</li><li>겨울: 이벤트 쌀 손실 후 지방 수만큼 쌀 소비. 모자란 만큼 무작위 지방이 반란합니다.</li></ul>
    <h3>모바일 조작</h3><ul><li>계획: 행동 탭 → 지방 카드 탭 → 입찰 ＋/− → 계획 확정.</li><li>지방을 탭하면 인접 지방이 점선으로 표시됩니다.</li></ul>
    <p class="note">공식 룰북: <a href="https://rules.queen-games.com/shogun_en.pdf" target="_blank" rel="noopener">Queen Games Shogun PDF</a> · 구현 범위와 단순화: shogun/README.md</p>
    <button class="btn primary" data-act="closeModal" style="width:100%">닫기</button>`;
  }

  // ---------- 이벤트 ----------
  function act(ev) {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, d = b.dataset;
    if (!['sound'].includes(a)) SND.play('click');
    switch (a) {
      case 'seed': settings.seed = 1 + Math.floor(Math.random() * 99999); $('#seed').value = settings.seed; store.set(SETK, settings); return;
      case 'start': startGame(); return;
      case 'resume': if (load()) { enterGame(); lastModalKey = null; pump(); } return;
      case 'rules': openModal(rulesHtml()); return;
      case 'closeModal': closeModal(); return;
      case 'sound': b.setAttribute('aria-pressed', String(SND.toggle())); return;
      case 'log': $('#drawer').hidden = false; return;
      case 'closeLog': $('#drawer').hidden = true; return;
      case 'newgame': if (!G || G.s.phase === 'OVER' || confirm('진행 중인 게임을 버리고 새로 시작할까요?')) { clearTimeout(timer); G = null; store.del(SAVE); closeModal(); $('#game').hidden = true; $('#setup').hidden = false; renderSetup(); window.scrollTo(0, 0); } return;
    }
    if (!G) return;
    const s = G.s;
    switch (a) {
      case 'prov': { const id = +d.id; const pe = s.pending;
        if (pe && pe.kind === 'order' && G.isHuman(pe.player) && tgSet().has(id)) { ui.target = id; const o = G.legalOrders(pe.player, pe.from, pe.friendly).find(x => x.to === id); ui.count = o.max; }
        ui.sel = ui.sel === id ? null : id; break; }
      case 'slot': ui.slot = ui.slot === d.a ? null : d.a; break;
      case 'pick': { if (!ui.slot) break; const id = +d.id, sl = ui.draft.slots;
        if (sl[ui.slot] === id) sl[ui.slot] = null;
        else { sl[ui.slot] = id; const nxt = ACTIONS.find(x => !Number.isInteger(sl[x])); ui.slot = nxt || null; }
        save(); break; }
      case 'bid+': ui.draft.bid = Math.min(ui.draft.bid + 1, human().gold); save(); break;
      case 'bid-': ui.draft.bid = Math.max(0, ui.draft.bid - 1); save(); break;
      case 'clear': ui.draft = { slots: {}, bid: 0 }; ui.slot = null; save(); break;
      case 'auto': { const p = AI.plan(G, me()); ui.draft = { slots: Object.assign({}, p.slots), bid: p.bid }; save(); break; }
      case 'confirm': {
        const r = G.submitPlan(me(), { slots: ui.draft.slots, bid: ui.draft.bid });
        if (!r.ok) { alert(r.error); return; }
        ui.draft = { slots: {}, bid: 0 }; ui.slot = null; pump(); return; }
      case 'special': { const r = G.chooseSpecial(me(), d.id); if (!r.ok) { alert(r.error); return; } pump(); return; }
      case 'target': ui.target = +d.id; ui.count = G.legalOrders(me(), s.pending.from, s.pending.friendly).find(o => o.to === ui.target).max; break;
      case 'cnt+': ui.count++; break;
      case 'cnt-': ui.count = Math.max(1, ui.count - 1); break;
      case 'cntmax': ui.count = 999; break;
      case 'go': { const r = G.submitOrder(me(), { to: ui.target, count: ui.count }); if (!r.ok) { alert(r.error); return; } SND.play('battle'); ui.target = null; pump(); return; }
      case 'hold': G.skipOrder(me()); ui.target = null; pump(); return;
    }
    save(); render();
  }

  document.addEventListener('click', act);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); $('#drawer').hidden = true; } });
  $('#sound-btn').setAttribute('aria-pressed', String(SND.isOn()));
  renderSetup();
  if (store.get(SAVE) && load()) { enterGame(); pump(); }
  window.__shogun = { get game() { return G; }, pump };
})();
