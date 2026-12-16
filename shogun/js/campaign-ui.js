/* 쇼군 · 영지 원정(v6) 화면 — 엔진 shogun/js/campaign.js, 꾸밈 shogun/css/campaign.css
 * DOM 계약: docs/briefs/shogun-campaign-ui.md (클래스·id를 바꾸면 CSS가 깨진다)
 */
(function () {
  'use strict';
  const C = window.Campaign;
  const $ = s => document.querySelector(s);
  const app = $('#app'), sheet = $('#sheet'), sheetBody = $('#sheet-body'), sheetX = $('#sheet-x'), toastEl = $('#toast');
  const CODEX_KEY = 'shogun-campaign-codex';
  const ROW_H = 86, MAP_PAD = 70;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = ms => new Promise(r => setTimeout(r, reduce ? 0 : ms));
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  // 그림이 아직 없으면 이모지 그림으로 대신한다(CSS 자리·모양은 그대로)
  const EMO = {
    banditLeader: '🪓', roninCaptain: '⚔️', poacherBoss: '🏹', banditChief: '👹', warMonk: '📿', oni: '👺',
    borderCaptain: '🚩', ninjaMaster: '🥷', gunCaptain: '💥', redArmor: '🛡️', kunoichi: '🗡️', lord: '🏯',
    guardCaptain: '⚔️', onmyoji: '🦊', cavalryCaptain: '🐎', swordMaster: '🥋', haunted: '👻', daimyo: '🐉',
    yari: '🔱', yumi: '🏹', kiba: '🐎', teppo: '💥', tate: '🛡️', shinobi: '🥷', sohei: '📿', taiko: '🥁', sanzoku: '🪓', jutsu: '🔮',
    hero: '🎌', fight: '⚔️', elite: '👹', event: '❓', shop: '💰', rest: '🔥', chest: '🎁', boss: '🏯', castle: '🏰',
  };
  window.CPFB = function (img, key) {
    img.onerror = null;
    const emo = EMO[key] || (C.RELICS[key] ? C.RELICS[key].name.slice(0, 1) : '?');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="54" font-size="${EMO[key] ? 58 : 46}" text-anchor="middle" dominant-baseline="middle" fill="#f2d68a" font-family="Gowun Batang,serif">${emo}</text></svg>`;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    img.style.visibility = '';
  };
  const fb = key => `onerror="CPFB(this,'${key}')"`;
  let g = null, busy = false, sel = -1, diff = 'normal', rules = loadRules(), house = loadHouse(), sheetCloser = null, coachStep = 0;

  // ───────── 도감(판 사이 해금) ─────────
  function loadCodex() {
    try { const v = JSON.parse(localStorage.getItem(CODEX_KEY)); if (v && typeof v.n === 'number') return v; } catch (e) { /* 저장소 없음 */ }
    return { n: 0, runs: 0, wins: 0, best: 0, coached: false };
  }
  function saveCodex(v) { try { localStorage.setItem(CODEX_KEY, JSON.stringify(v)); } catch (e) { /* 무시 */ } }
  const unlockName = k => k.startsWith('r:') ? '가보 「' + C.RELICS[k.slice(2)].name + '」' : '카드 「' + C.CARDS[k].name + '」';
  const totalCollect = () => C.STARTER_CARDS.length + C.STARTER_RELICS.length + C.UNLOCK_ORDER.length;

  // ───────── 공통 조각 ─────────
  function toast(text, ms) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => toastEl.classList.remove('show'), ms || 2200);
  }
  function cardHTML(id, up, opts) {
    opts = opts || {};
    const s = C.cardStat(id, up);
    const cls = ['card', 't-' + s.type, 'r-' + s.rar];
    if (up) cls.push('up');
    if (opts.off) cls.push('off');
    if (opts.sel) cls.push('sel');
    if (opts.size) cls.push(opts.size);
    const type = C.TYPE_NAME[s.type] + (s.tag ? ' · ' + C.TAGS[s.tag] : '');
    const text = C.cardText(id, up, opts.ctx || null);
    const attrs = (opts.i != null ? ` data-i="${opts.i}"` : '') + (opts.style ? ` style="${opts.style}"` : '') + (opts.disabled ? ' disabled' : '');
    return `<button type="button" class="${cls.join(' ')}"${attrs}><span class="c-cost">${s.cost >= 0 ? (opts.cost != null ? opts.cost : s.cost) : ''}</span>` +
      `<span class="c-name">${esc(s.name)}${up ? '<em>+</em>' : ''}</span><span class="c-type">${type}</span><span class="c-text">${esc(text)}</span></button>`;
  }
  const relicImg = k => `<img src="assets/cp/relic-${k}.webp" alt="${esc(C.RELICS[k].name)}" ${fb(k)}>`;
  function relicHTML(k) { const R = C.RELICS[k]; return `<div class="relic-item">${relicImg(k)}<b>${esc(R.name)}</b><p>${esc(R.text)}</p></div>`; }
  function openSheet(html, opts) {
    opts = opts || {};
    sheetBody.innerHTML = html;
    sheet.hidden = false;
    sheetX.hidden = !opts.closable;
    sheetCloser = opts.closable ? (opts.onClose || closeSheet) : null;
    sheetBody.scrollTop = 0;
  }
  function closeSheet() { sheet.hidden = true; sheetBody.innerHTML = ''; sheetCloser = null; }
  sheetX.addEventListener('click', () => { if (sheetCloser) sheetCloser(); });
  sheet.addEventListener('click', e => { if (e.target === sheet && sheetCloser) sheetCloser(); });

  // ───────── HUD ─────────
  function renderHud() {
    $('#hud-hp').innerHTML = `<i>❤</i><b>${g.hp}</b><small>/${g.maxHp}</small>`;
    $('#hud-gold').innerHTML = `<i>💰</i><b>${g.gold}</b>`;
    $('#hud-floor').innerHTML = `<b>${g.act}막</b><small>${Math.max(0, g.floor + 1)}/${C.ROWS}층</small>`;
    $('#btn-deck').innerHTML = `<i>🂠</i><b>${g.deck.length}</b>`;
    const blv = g.castle ? Object.values(g.castle).reduce((a, b) => a + b, 0) : 0;
    $('#relic-bar').innerHTML = (blv ? `<button type="button" class="relic-chip castle-chip" data-castle="1" aria-label="영지 건물">🏰<small>${blv}</small></button>` : '') + g.relics.map(k => `<button type="button" class="relic-chip" data-id="${k}">${relicImg(k)}</button>`).join('');
    document.body.dataset.act = String(Math.min(3, g.act));
  }
  $('#relic-bar').addEventListener('click', e => {
    const b = e.target.closest('.relic-chip'); if (!b) return;
    if (b.dataset.castle) { toast('영지 — ' + Object.keys(C.BUILDINGS).filter(k => g.bld(k)).map(k => `${C.BUILDINGS[k].icon}${C.BUILDINGS[k].name} ${g.bld(k)}단계`).join(' · '), 3600); return; }
    const R = C.RELICS[b.dataset.id]; toast(`${R.name} — ${R.text}`, 3200);
  });
  $('#btn-deck').addEventListener('click', () => { if (g && !busy) showDeck(g.deck.map(c => c), '내 덱', `${g.deck.length}장`); });

  function showDeck(list, title, sub) {
    const back = sheet.hidden ? null : { html: sheetBody.innerHTML, closer: sheetCloser, closable: !sheetX.hidden };
    const sorted = list.slice().sort((a, b) => (C.CARDS[a.id].type > C.CARDS[b.id].type ? 1 : -1) || (a.id > b.id ? 1 : -1));
    openSheet(`<h2 class="sh-title">${title}</h2><p class="sh-sub">${sub || ''}</p><div class="deck-grid">${sorted.map(c => cardHTML(c.id, c.up, { size: 'mid' })).join('') || '<p class="sh-sub">비어 있음</p>'}</div>`,
      { closable: true, onClose: () => { if (back) { openSheet(back.html, { closable: back.closable, onClose: back.closer }); } else closeSheet(); } });
  }

  // ───────── 화면 분기 ─────────
  function render() {
    if (!g) return;
    renderHud();
    if (g.phase === 'done') { showResult(); return; }
    const inCombat = g.phase === 'combat';
    app.dataset.screen = inCombat ? 'combat' : 'map';
    $('#scr-map').hidden = inCombat;
    $('#scr-combat').hidden = !inCombat;
    if (inCombat) { closeSheet(); renderCombat(); coach(); return; }
    renderMap();
    if (g.phase === 'map') closeSheet();
    else if (g.phase === 'reward') showReward();
    else if (g.phase === 'bossRelic') showBossRelic();
    else if (g.phase === 'rest') showRest();
    else if (g.phase === 'shop') showShop();
    else if (g.phase === 'chest') showChest();
    else if (g.phase === 'event') showEvent();
    else if (g.phase === 'pickCard') showPick();
    else if (g.phase === 'castle') showCastle();
    else if (g.phase === 'domain') showDomain();
  }

  // ───────── 지도 ─────────
  function nodePos(n) {
    const left = n.type === 'boss' ? 50 : (n.x + 0.5) / C.LANES * 100;
    const top = MAP_PAD + (C.ROWS - 1 - n.y) * ROW_H;
    return { left, top };
  }
  function renderMap() {
    const rows = g.map.rows;
    const H = MAP_PAD * 2 + (C.ROWS - 1) * ROW_H;
    const inner = $('#map-inner');
    inner.style.height = H + 'px';
    const avail = g.phase === 'map' ? g.mapChoices() : [];
    // 지나온 길: g.trail에 [y,x]
    const trail = (g._trail || []).filter(p => p[2] === g.act); // 막이 바뀌면 지나온 길을 새로
    const visited = new Set(trail.map(p => p[0] + ':' + p[1]));
    let paths = '';
    rows.forEach(row => row.forEach(n => {
      const a = nodePos(n);
      n.next.forEach(nx => {
        const m = g.nodeAt(n.y + 1, nx); if (!m) return;
        const b = nodePos(m);
        let cls = 'ln';
        if (visited.has(n.y + ':' + n.x) && visited.has(m.y + ':' + m.x)) cls += ' done';
        else if (n.y === g.floor && n.x === g.x && avail.includes(nx) && m.y === g.floor + 1) cls += ' avail';
        paths += `<path class="${cls}" d="M${a.left} ${a.top} L${b.left} ${b.top}" vector-effect="non-scaling-stroke"/>`;
      });
    }));
    const svg = $('#map-lines');
    svg.setAttribute('viewBox', `0 0 100 ${H}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML = paths;
    let nodes = '';
    rows.forEach(row => row.forEach(n => {
      const p = nodePos(n);
      const cls = ['node', 'n-' + n.type];
      if (n.region) cls.push('rg-' + n.region);
      const sc = g.v8 ? g.scout(n.y, n.x) : null;
      const key = n.y + ':' + n.x;
      if (n.y === g.floor && n.x === g.x) cls.push('cur');
      else if (visited.has(key)) cls.push('done');
      else if (n.y === g.floor + 1 && avail.includes(n.x)) cls.push('avail');
      else if (n.y <= g.floor) cls.push('past');
      nodes += `<button type="button" class="${cls.join(' ')}" style="left:${p.left}%;top:${p.top}px" data-y="${n.y}" data-x="${n.x}" aria-label="${n.y + 1}층 ${C.NODE_NAME[n.type]}">` +
        `<img src="assets/cp/node-${n.type}.webp" alt="" ${fb(n.type)}><span class="node-lab">${C.NODE_NAME[n.type]}</span>` +
        (sc ? `<span class="scout" title="${esc(C.GENERALS[sc.gen].name)}: ${sc.units.map(u => esc(u === '?' ? '가려짐' : C.UNITS[u].name)).join(', ')}">${sc.units.map(u => (u === '?' ? '❔' : (C.COMMANDS[u] || {}).icon || '·')).join('')}</span>` : '') + '</button>';
    }));
    inner.querySelectorAll('.node').forEach(el => el.remove());
    inner.insertAdjacentHTML('beforeend', nodes);
    const rk = r => `<i class="rg-key rg-${r}"></i>${C.REGIONS[r].icon}${esc(C.REGIONS[r].name)}`;
    const rgLine = g.v8 && g.map.regions ? `<br>왼쪽 ${rk(g.map.regions[0])} · 오른쪽 ${rk(g.map.regions[1])} · ${esc(C.MAP_PATTERNS[g.map.pattern])}` : '';
    $('#map-hint').innerHTML = g.phase === 'map' ? esc(g.floor < 0 ? `${g.act}막 시작 — 아래 빛나는 칸에서 출발하세요` : '빛나는 칸을 눌러 나아가세요') + rgLine : '';
    // 지금 위치가 보이게 스크롤
    const sc = $('#map-scroll');
    const focusY = g.floor < 0 ? 0 : g.floor + 1;
    const top = MAP_PAD + (C.ROWS - 1 - focusY) * ROW_H;
    requestAnimationFrame(() => { sc.scrollTop = Math.max(0, top - sc.clientHeight * 0.6); });
  }
  $('#map-hint').addEventListener('click', () => {
    if (!g || !g.v8 || !g.map.regions) return;
    toast(g.map.regions.map(r => `${C.REGIONS[r].icon}${C.REGIONS[r].name}: ${C.REGIONS[r].text}`).join(' / ') + ' · 칸 위 아이콘은 정찰한 적 부대의 지휘', 5200);
  });
  $('#map-inner').addEventListener('click', e => {
    const b = e.target.closest('.node'); if (!b || busy || !g || g.phase !== 'map') return;
    const y = +b.dataset.y, x = +b.dataset.x;
    if (!b.classList.contains('avail')) {
      const n = g.nodeAt(y, x), sc = g.v8 ? g.scout(y, x) : null;
      const rg = n.region ? ` (${C.REGIONS[n.region].name})` : '';
      toast(`${y + 1}층 ${C.NODE_NAME[n.type]}${rg}${n.type === 'boss' ? ' — ' + bossName() : ''}${sc ? ` — ${C.GENERALS[sc.gen].name} + ${sc.units.map(u => (u === '?' ? '가려짐' : C.UNITS[u].name)).join('·')}${sc.hidden ? ' (❔ 적이 정찰을 눈치채고 가림)' : ''}` : ''}`, 2600);
      return;
    }
    g._trail = (g._trail || []).concat([[y, x, g.act]]);
    g.travel(x);
    g.drainEvents();
    sel = -1;
    render();
  });
  function bossName() {
    const id = Object.keys(C.GENERALS).find(k => C.GENERALS[k].act === g.act && C.GENERALS[k].kind === 'boss');
    return C.GENERALS[id].name;
  }

  // ───────── 전투 (탑 합전) ─────────
  const CUBE_EMO = { r: '🟥', R: '🟥', b: '🟦', k: '⬛', g: '⬜' };
  function cubeHTML(cube, extra) {
    const c = g.combat;
    let title = C.CUBE_NAME[cube.c] + ' 큐브';
    if (cube.c === 'k' && c && c.foes[cube.u]) title += ' — ' + c.foes[cube.u].name;
    return `<i class="cube c-${cube.c}${extra ? ' ' + extra : ''}" title="${esc(title)}"></i>`;
  }
  function intentHTML(f, i) {
    const it = f.intent || {};
    const parts = [];
    let cls = 'i-buff';
    if (it.cubes) { parts.push(`<span class="it-cubes">⬛${it.cubes}<small>×${g.cubeDmg(i)}</small></span>`); cls = 'i-atk'; }
    if (it.at === 'bottom' && it.cubes) parts.push('<span class="it-tag">확정</span>');
    if (it.block || it.guardGen) { parts.push(`<span class="it-tag">🛡${(it.block || 0) + (it.guardGen || 0)}</span>`); if (!it.cubes) cls = 'i-def'; }
    if (it.heal) parts.push(`<span class="it-tag">♨${it.heal}</span>`);
    if (it.rally) parts.push('<span class="it-tag">📣</span>');
    if (it.gray) { parts.push(`<span class="it-tag">⬜${it.gray}</span>`); if (!it.cubes) cls = 'i-debuff'; }
    if (it.junk) { parts.push('<span class="it-tag">☠</span>'); if (!it.cubes) cls = 'i-debuff'; }
    if (it.cubes && parts.length > 1) cls = 'i-mix';
    return `<span class="fc-intent ${cls}">${parts.join('')}</span>`;
  }
  function intentText(f, i) {
    const it = f.intent || {}, out = [];
    if (it.cubes) out.push(`검은 큐브 ${it.cubes}개를 탑에 넣음${it.at === 'bottom' ? '(맨 아래 — 이번에 꼭 떨어짐)' : ''}. 떨어지면 1개당 ${g.cubeDmg(i)} 피해`);
    if (it.block) out.push(`방어 ${it.block}`);
    if (it.guardGen) out.push(`${g.v8 ? '무리장' : '장수'}에게 방어 ${it.guardGen}`);
    if (it.heal) out.push(`${g.v8 ? '무리' : '장수'} HP ${it.heal} 회복`);
    if (it.rally) out.push('모든 적 사기 +1 (검은 큐브 피해 +1)');
    if (it.gray) out.push(`탑에 회색 큐브 ${it.gray}개 (흙먼지)`);
    if (it.junk) out.push(`내 덱에 「${C.CARDS[it.junk].name}」 섞기`);
    return `${f.name} 「${g.v8 && it.name ? it.name.replace('장수', '무리장') : it.name || ''}」: ${out.join(', ') || '대기'}`;
  }
  // 적 카드는 그 자체가 버튼이라 안에는 span(버튼 중첩 금지)
  function stsHTML(st, inButton) {
    return Object.keys(st).filter(k => st[k] && C.STATUS[k]).map(k => {
      const S = C.STATUS[k];
      const inner = `${S.icon}<b>${['iron'].includes(k) ? '' : st[k]}</b>`;
      return inButton ? `<span class="st ${S.good ? 'good' : 'bad'}" data-id="${k}" aria-label="${S.name} ${st[k]}">${inner}</span>`
        : `<button type="button" class="st ${S.good ? 'good' : 'bad'}" data-id="${k}" aria-label="${S.name} ${st[k]}">${inner}</button>`;
    }).join('');
  }
  function barHTML(hp, max, block) {
    const w = Math.max(0, Math.min(100, hp / max * 100));
    return `<div class="bar-fill" style="width:${w}%"></div><span class="bar-text">${Math.max(0, hp)}/${max}</span>${block ? `<span class="blk">🛡${block}</span>` : ''}`;
  }
  function foeHTML(f, i) {
    const c = g.combat;
    const cls = ['foe-card', f.role === 'general' ? 'general' : 'unit'];
    if (i === c.target && f.alive) cls.push('target');
    if (!f.alive) cls.push('dead');
    const kind = f.role === 'general' && c.kind !== 'fight' ? `<small class="kind k-${c.kind}">${c.kind === 'boss' ? '보스' : '정예'}</small>` : '';
    const img = `<img class="fc-img" src="assets/cp/${f.role === 'general' ? 'gen' : 'unit'}-${f.id}.webp" alt="" ${fb(f.id)}>`;
    return `<button type="button" class="${cls.join(' ')}" data-i="${i}" aria-label="${esc(f.name)}${i === c.target ? ' (대상)' : ''}">` +
      (f.alive ? intentHTML(f, i) : '<span class="fc-intent i-none">퇴각</span>') + img +
      `<span class="fc-name">${esc(f.name)}${kind}</span><div class="bar">${barHTML(f.hp, f.maxHp, f.block)}</div><div class="sts">${stsHTML(f.status, true)}</div>${cmdHTML(f, i)}</button>`;
  }
  // v8 지휘: 장수 카드엔 지금 받는 지휘 전부, 부대 카드엔 그 부대가 주는 지휘 하나. 쓰러진·끊긴 부대는 줄 그음
  function cmdHTML(f, i) {
    if (!g.v8) return '';
    const c = g.combat;
    if (f.role === 'general') {
      const list = c.foes.map((u, k) => ({ u, k })).filter(({ u, k }) => k > 0 && C.COMMANDS[u.id]);
      if (!list.length) return '';
      const groups = [];
      list.forEach(({ u, k }) => { const off = !u.alive || c.cut.includes(k); const gr = groups.find(x => x.id === u.id && x.off === off); if (gr) gr.n++; else groups.push({ id: u.id, off, n: 1, name: u.name }); });
      return `<div class="cmds">${groups.map(x => { const cm = C.COMMANDS[x.id]; return `<span class="cmd${x.off ? ' off' : ''}" title="${esc(x.name)}: ${esc(cm.text)}">${cm.icon} ${esc(cm.text)}${x.n > 1 ? ` ×${x.n}` : ''}</span>`; }).join('')}</div>`;
    }
    const cm = C.COMMANDS[f.id];
    return cm ? `<div class="cmds"><span class="cmd unit${f.alive ? '' : ' off'}">${cm.icon} 지휘: ${esc(cm.name)}${f.straggler ? ' · 잔당' : ''}</span></div>` : '';
  }
  // v8 무리: 한 덩어리 카드 하나(누르면 그 무리 전체가 대상). 부대원 얼굴·합친 HP·부대원 의도·무리장이 받는 지휘
  function hordeIntentHTML(h) {
    const c = g.combat, parts = [];
    let atk = false, other = false, def = false;
    h.members.filter(k => c.foes[k].alive).forEach(k => {
      const it = c.foes[k].intent || {};
      if (it.cubes) { parts.push(`<span class="it-cubes">⬛${it.cubes}<small>×${g.cubeDmg(k)}</small></span>`); atk = true; if (it.at === 'bottom') parts.push('<span class="it-tag">확정</span>'); }
      if (it.block || it.guardGen) { parts.push(`<span class="it-tag">🛡${(it.block || 0) + (it.guardGen || 0)}</span>`); def = true; }
      if (it.heal) { parts.push(`<span class="it-tag">♨${it.heal}</span>`); other = true; }
      if (it.rally) { parts.push('<span class="it-tag">📣</span>'); other = true; }
      if (it.gray) { parts.push(`<span class="it-tag">⬜${it.gray}</span>`); other = true; }
      if (it.junk) { parts.push('<span class="it-tag">☠</span>'); other = true; }
    });
    const cls = atk ? (other || def ? 'i-mix' : 'i-atk') : def ? 'i-def' : other ? 'i-debuff' : 'i-buff';
    return `<span class="fc-intent ${cls}">${parts.join('') || '<span class="it-tag">대기</span>'}</span>`;
  }
  function hordeIntentText(h) {
    const c = g.combat;
    return h.members.filter(k => c.foes[k].alive).map(k => intentText(c.foes[k], k)).join(' / ');
  }
  function hordeCmdHTML(h) {
    const c = g.combat, list = h.members.filter(k => k !== h.leader && C.COMMANDS[c.foes[k].id]);
    if (!list.length) return '';
    const groups = [];
    list.forEach(k => { const u = c.foes[k], off = !u.alive || c.cut.includes(k); const gr = groups.find(x => x.id === u.id && x.off === off); if (gr) gr.n++; else groups.push({ id: u.id, off, n: 1, name: u.name }); });
    // 자리가 모자라면(.army.compact) 지휘 이름만 보이고, 눌러서 전체 설명
    return `<div class="cmds">${groups.map(x => { const cm = C.COMMANDS[x.id]; return `<span class="cmd${x.off ? ' off' : ''}" data-cmd="${x.id}" data-from="${esc(x.name)}" title="${esc(x.name)}: ${esc(cm.text)}">${cm.icon} <span class="cm-full">${esc(cm.text)}</span><span class="cm-short">${esc(cm.name)}</span>${x.n > 1 ? ` ×${x.n}` : ''}</span>`; }).join('')}</div>`;
  }
  // 무리 이름: 별동대가 둘 이상이면 무리장 부대 이름을 붙여 구분
  function hordeName(gi) {
    const c = g.combat, gr = c.groups[gi];
    if (gr.name !== '별동대') return gr.name;
    return c.groups.filter(x => x.name === '별동대').length > 1 ? `${c.foes[gr.leader].name} 별동대` : gr.name;
  }
  // 약탈: 산적이 살아 있으면 남은 차례(그 차례가 끝날 때 살아 있으면 금 절반)
  function lootLeft(h) {
    const c = g.combat;
    if (c.looted || !h.members.some(k => c.foes[k].alive && (C.COMMANDS[c.foes[k].id] || {}).loot)) return 0;
    return Math.max(1, C.V8.lootTurn - c.turn + 1);
  }
  function hordeHTML(gi) {
    const c = g.combat, gr = c.groups[gi], h = g.hordeOf(gr.leader), lead = c.foes[gr.leader];
    const nm = hordeName(gi), loot = h.alive ? lootLeft(h) : 0;
    const main = gi === 0;
    const cls = ['foe-card', 'horde', main ? 'general' : 'unit'];
    if (gr.leader === c.target && h.alive) cls.push('target');
    if (!h.alive) cls.push('dead');
    const kind = main && c.kind !== 'fight' ? `<small class="kind k-${c.kind}">${c.kind === 'boss' ? '보스' : '정예'}</small>` : '';
    const face = k => { const f = c.foes[k]; return `<img class="hd-face${k === gr.leader ? ' lead' : ''}${f.alive ? '' : ' down'}" data-k="${k}" src="assets/cp/${f.role === 'general' ? 'gen' : 'unit'}-${f.id}.webp" alt="" title="${esc(f.name)}${k === gr.leader ? ' (무리장)' : ''} ${f.alive ? f.hp + '/' + f.maxHp : '퇴각'}" ${fb(f.id)}>`; };
    const order = [gr.leader].concat(gr.members.filter(k => k !== gr.leader));
    const faces = main ? `<img class="fc-img" src="assets/cp/gen-${lead.id}.webp" alt="" ${fb(lead.id)}>` : '';
    const row = `<span class="hd-faces">${(main ? order.slice(1) : order).map(face).join('')}</span>`;
    const n = gr.members.length, live = gr.members.filter(k => c.foes[k].alive).length;
    return `<button type="button" class="${cls.join(' ')}" data-i="${gr.leader}" aria-label="${esc(nm)} 무리 ${live}/${n}기${gr.leader === c.target ? ' (대상)' : ''}">` +
      (h.alive ? hordeIntentHTML(h) : '<span class="fc-intent i-none">격파</span>') + faces +
      `<span class="fc-name">${esc(nm)}<small class="hd-n">${live}/${n}기</small>${kind}</span>${main ? row : ''}${main ? '' : row}<div class="bar">${barHTML(h.hp, h.maxHp, h.block)}</div><div class="sts">${stsHTML(lead.status, true)}</div>${hordeCmdHTML(h)}${gr.adapt && h.alive ? `<span class="hd-eye" data-eye="${gi}" title="적이 내 버릇에 맞섬: ${esc(gr.adapt.join(', '))}">👁</span>` : ''}${loot ? `<span class="hd-loot${loot === 1 ? ' now' : ''}">💰 ${loot === 1 ? '이번 차례 끝에 약탈' : `약탈까지 ${loot}차례`}</span>` : ''}</button>`;
  }
  function towerHTML() {
    const t = g.towerCounts(), c = g.combat;
    const vis = g.visibleBottom();
    const K = g.dropCount();
    const chips = [['r', t.r + t.R, t.R ? `(무거운 ${t.R})` : ''], ['b', t.b, ''], ['k', t.k, ''], ['g', t.g, '']]
      .map(([k, n, extra]) => `<span class="cube-chip c-${k}">${cubeHTML({ c: k })}<b>${n}</b>${extra ? `<small>${extra}</small>` : ''}</span>`).join('');
    const bottom = vis.map((cube, k) => cubeHTML(cube, k < K ? 'falls' : '')).join('');
    return `<img class="tower-img" src="assets/tower.webp" alt="탑"><div class="tower-count">${chips}</div>` +
      `<div class="tower-bottom" aria-label="탑 아래 보이는 큐브">${bottom || '<small>비었음</small>'}</div>` +
      `<div class="drop-info">${c.groups ? `<span class="turn-no${c.turn >= c.longAt ? ' long' : ''}">${c.turn}차례${c.turn >= c.longAt ? ' · 지구전' : c.turn >= c.longAt - 2 ? ` · 지구전까지 ${c.longAt - c.turn}` : ''}</span>` : ''}차례 끝 <b>${K}</b>개${c.dump ? ' (전부)' : ''} 쏟아짐</div>`;
  }
  // 무리 카드가 전장 칸을 넘치면 지휘를 짧게(이름만), 그래도 넘치면 더 촘촘히
  function fitArmy() {
    const army = $('#army'), box = army.parentElement;
    army.classList.remove('compact', 'tight');
    if (!g.combat.groups) return;
    const over = () => { const b = box.getBoundingClientRect(); return [...army.querySelectorAll('.foe-card')].some(el => el.getBoundingClientRect().bottom > b.bottom + 1 || el.scrollHeight > el.clientHeight + 2 || [...el.children].some(ch => ch.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom + 1)); };
    if (over()) { army.classList.add('compact'); if (over()) army.classList.add('tight'); }
  }
  function renderCombat() {
    const c = g.combat;
    const gen = c.foes[0];
    g._fixTarget(); // 대상이 쓰러졌으면 다음 카드를 쓸 때 엔진이 고를 대상을 미리 표시(같은 규칙)
    if (c.groups) $('#army').innerHTML = hordeHTML(0) + (c.groups.length > 1 ? `<div class="units hordes" data-n="${c.groups.length - 1}">${c.groups.slice(1).map((_, k) => hordeHTML(k + 1)).join('')}</div>` : '');
    else $('#army').innerHTML = foeHTML(gen, 0) + `<div class="units" data-n="${c.foes.length - 1}">${c.foes.slice(1).map((f, k) => foeHTML(f, k + 1)).join('')}</div>`;
    $('#tower-box').innerHTML = towerHTML();
    fitArmy();
    const hero = $('#me .me-img');
    if (!hero.dataset.k) { hero.dataset.k = 'hero'; hero.onerror = () => window.CPFB(hero, 'hero'); hero.setAttribute('src', 'assets/cp/hero.webp'); }
    $('#me .me-bar').innerHTML = barHTML(g.hp, g.maxHp, c.block);
    $('#me-sts').innerHTML = stsHTML(c.status);
    const en = $('#energy');
    en.innerHTML = `<b>${c.energy}</b><small>/${g.maxEnergy}</small>`;
    en.classList.toggle('empty', c.energy <= 0);
    $('#pile-draw').innerHTML = `뽑을 패 <b>${c.draw.length}</b>`;
    $('#pile-disc').innerHTML = `버린 패 <b>${c.discard.length}</b>`;
    const ctx = g.cardCtx();
    const hand = $('#hand');
    hand.dataset.n = String(c.hand.length);
    if (sel >= c.hand.length) sel = -1;
    hand.innerHTML = c.hand.map((card, i) => cardHTML(card.id, card.up, { i, ctx, off: !g.canPlay(i), sel: i === sel, style: `--i:${i}`, cost: g.costOf(card) })).join('');
    const any = c.hand.some((_, i) => g.canPlay(i));
    $('#btn-endturn').classList.toggle('pulse', !any);
    $('#tray').innerHTML = c.lastDrop && c.lastDrop.length ? `<small>지난번 쏟아짐</small>${c.lastDrop.map(x => cubeHTML(x)).join('')}` : '<small>차례 끝에 탑 아래로 큐브가 쏟아져요</small>';
  }
  $('#army').addEventListener('click', e => {
    e.stopPropagation();
    if (!g || !g.combat || busy) return;
    const st = e.target.closest('.st');
    const card = e.target.closest('.foe-card');
    if (!card) return;
    const i = +card.dataset.i, f = g.combat.foes[i];
    if (st) { const S = C.STATUS[st.dataset.id]; toast(`${f.name} · ${S.name}: ${S.text(f.status[st.dataset.id])}`, 3000); return; }
    const eye = e.target.closest('.hd-eye');
    if (eye && sel < 0) { toast(`👁 내 버릇에 맞섬: ${g.combat.groups[+eye.dataset.eye].adapt.join(', ')}`, 3200); return; }
    const cmd = e.target.closest('.cmd[data-cmd]');
    if (cmd && sel < 0) { const cm = C.COMMANDS[cmd.dataset.cmd]; toast(`${cmd.dataset.from} 지휘 「${cm.name}」: ${cm.text}${cmd.classList.contains('off') ? ' (끊김)' : ''}`, 3400); return; }
    if (!f.alive) return;
    if (sel >= 0) { g.setTarget(i); playCard(sel); return; }
    const c = g.combat, gr = c.groups ? c.groups[f.g] : null;
    if (c.target === i) { toast(gr ? hordeIntentText(g.hordeOf(i)) : intentText(f, i), 4200); return; }
    g.setTarget(i); renderCombat();
    toast(gr ? `대상: ${hordeName(f.g)} — 붉은 큐브가 이 무리를 칩니다(부대원부터, 무리장은 맨 나중)` : `대상: ${f.name} — 붉은 큐브가 이 적을 칩니다`, 2200);
  });
  $('#tower-box').addEventListener('click', e => {
    e.stopPropagation();
    if (!g || !g.combat) return;
    const c = g.combat, t = g.towerCounts();
    const byUnit = {};
    g.tower.forEach(x => { if (x.c === 'k' && c.foes[x.u]) byUnit[c.foes[x.u].name] = (byUnit[c.foes[x.u].name] || 0) + 1; });
    const ks = Object.entries(byUnit).map(([n, k]) => `${n} ${k}`).join(' · ');
    toast(`탑 속 ${g.tower.length}개 — 🟥${t.r + t.R} 🟦${t.b} ⬛${t.k}${ks ? ` (${ks})` : ''} ⬜${t.g}. 차례 끝에 아래에서 ${g.dropCount()}개가 쏟아지고, 나머지는 탑에 걸려 다음에 떨어져요`, 5200);
  });
  $('#me').addEventListener('click', e => {
    const st = e.target.closest('.st'); if (!st || !g || !g.combat) return;
    const S = C.STATUS[st.dataset.id]; toast(`나 · ${S.name}: ${S.text(g.combat.status[st.dataset.id])}`, 3000);
  });
  $('#hand').addEventListener('click', e => {
    e.stopPropagation(); // 다시 그린 뒤 떨어져 나간 버튼을 문서 클릭이 '바깥'으로 오인하지 않게
    const b = e.target.closest('.card'); if (!b || busy || !g || g.phase !== 'combat') return;
    const i = +b.dataset.i;
    if (sel === i) {
      if (!g.canPlay(i)) { const s = C.cardStat(g.combat.hand[i].id, g.combat.hand[i].up); toast(s.type === 'junk' ? '쓸 수 없는 카드예요' : `기력이 모자라요 (필요 ${g.costOf(g.combat.hand[i])})`); return; }
      playCard(i); return;
    }
    sel = i; renderCombat();
  });
  document.addEventListener('click', e => {
    if (sel < 0 || !g || g.phase !== 'combat') return;
    if (e.target.closest('#hand') || e.target.closest('#army')) return;
    sel = -1; renderCombat();
  });
  $('#btn-endturn').addEventListener('click', async () => {
    if (busy || !g || g.phase !== 'combat') return;
    busy = true; sel = -1;
    g.endTurn();
    await playEvents(g.drainEvents());
    busy = false;
    afterCombatStep();
  });
  $('#pile-draw').addEventListener('click', () => { if (g && g.combat) showDeck(g.combat.draw, '뽑을 패', '순서는 섞여 있어요'); });
  $('#pile-disc').addEventListener('click', () => { if (g && g.combat) showDeck(g.combat.discard, '버린 패', '뽑을 패가 떨어지면 섞여서 다시 들어와요'); });

  async function playCard(i) {
    busy = true;
    const ok = g.play(i);
    sel = -1;
    if (ok) { renderCombatSafe(); await playEvents(g.drainEvents()); }
    busy = false;
    afterCombatStep();
  }
  function renderCombatSafe() { if (g.phase === 'combat') renderCombat(); }
  function afterCombatStep() {
    if (g.phase === 'combat') { renderCombat(); coach(); }
    else render();
  }

  // 사건 재생: 쏟아지는 큐브·떠오르는 숫자·흔들림
  function foeEl(i) {
    const c = g && g.combat; // v8 무리: 부대원 번호는 그 무리 카드(무리장 번호)로
    if (c && c.groups && c.foes[i]) i = c.groups[c.foes[i].g].leader;
    return document.querySelector(`#army .foe-card[data-i="${i}"]`);
  }
  function floatAt(el, text, kind) {
    const fx = $('#fx');
    const span = document.createElement('span');
    span.className = 'float ' + kind;
    span.textContent = text;
    const box = fx.getBoundingClientRect();
    if (el) {
      const r = el.getBoundingClientRect();
      span.style.left = ((r.left + r.width / 2 - box.left) / box.width * 100 + (Math.random() * 8 - 4)) + '%';
      span.style.top = ((r.top + r.height * 0.35 - box.top) / box.height * 100) + '%';
    } else { span.style.left = '50%'; span.style.top = '40%'; }
    fx.appendChild(span);
    setTimeout(() => span.remove(), 900);
  }
  function pulseEl(el, cls) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 450);
  }
  async function playEvents(evs) {
    for (const ev of evs) {
      if (ev.type === 'drop') {
        // 탑 아래 쟁반에 큐브가 하나씩 떨어진다
        const tray = $('#tray');
        tray.innerHTML = '<small>쏟아짐</small>';
        pulseEl($('#tower-box'), 'shaking');
        for (const cube of ev.cubes) {
          tray.insertAdjacentHTML('beforeend', cubeHTML(cube, 'drop-in'));
          await sleep(ev.cubes.length > 10 ? 45 : 90);
        }
        if (!ev.cubes.length) tray.insertAdjacentHTML('beforeend', '<small>아무것도 안 떨어짐</small>');
        await sleep(200);
        continue;
      }
      if (ev.type === 'dmg') {
        const el = ev.who === 'foe' ? foeEl(ev.i) : $('#me');
        floatAt(el, ev.n > 0 ? '-' + ev.n : (ev.blocked ? '막음' : '0'), ev.n > 0 ? 'dmg' : 'block');
        if (ev.n > 0) pulseEl(el, 'hit');
        await sleep(ev.who === 'player' ? 150 : 90);
      } else if (ev.type === 'rout') {
        const el = ev.lead != null ? document.querySelector(`#army .foe-card[data-i="${ev.lead}"]`) : foeEl(ev.i);
        if (el && (ev.lead == null || ev.wiped)) el.classList.add('dead');
        if (el && ev.lead != null) { const fc = el.querySelector(`.hd-face[data-k="${ev.i}"]`); if (fc) fc.classList.add('down'); }
        const mainWiped = ev.lead === 0 && ev.wiped;
        floatAt(el, ev.lead != null ? (ev.wiped ? (mainWiped ? '본진 격파!' : '무리 격파!') : '부대원 퇴각') : ev.general ? '장수 퇴각!' : '퇴각', 'status');
        if (mainWiped && g.combat && g.combat.groups.some(gr => g.hordeOf(gr.leader).alive)) toast('본진 격파! 남은 별동대도 모두 물리쳐야 이겨요', 3200);
        await sleep(ev.wiped || ev.general ? 500 : 200);
      } else if (ev.type === 'block') {
        floatAt(ev.who === 'player' ? $('#me') : foeEl(ev.i), '🛡+' + ev.n, 'block');
        if (ev.who === 'player') pulseEl($('#me'), 'blocking');
        await sleep(80);
      } else if (ev.type === 'heal') {
        if (ev.n > 0) floatAt(ev.who === 'foe' ? foeEl(ev.i) : $('#me'), '+' + ev.n, 'heal'); await sleep(80);
      } else if (ev.type === 'status') {
        const S = C.STATUS[ev.id]; floatAt(ev.who === 'foe' ? foeEl(ev.i) : $('#me'), `${S.icon}${S.name}${ev.n > 1 ? ' ' + ev.n : ''}`, 'status'); await sleep(100);
      } else if (ev.type === 'insert') {
        pulseEl($('#tower-box'), 'fed');
      } else if (ev.type === 'tower') {
        pulseEl($('#tower-box'), 'fed');
        renderCombatSafe();
      } else if (ev.type === 'kw') {
        if (ev.kw === '지구전') { floatAt($('#army'), '지구전! 적 사기 +1', 'status'); toast(`${(g.combat ? g.combat.longAt : C.V8.longFight)}차례가 넘었어요 — 지구전: 적이 매 차례 세지고 탑이 더 쏟아져요`, 3000); await sleep(300); }
        else if (ev.kw === '약탈') { toast('산적이 버텨 약탈했어요 — 이번 전투 금 절반', 3000); await sleep(300); }
        else { floatAt($('#me'), ev.kw + '!', 'kw'); await sleep(120); }
      } else if (ev.type === 'junk') {
        toast(`「${C.CARDS[ev.id].name}」 카드가 버린 패에 섞였어요`); await sleep(120);
      } else if (ev.type === 'win') {
        await sleep(500);
      }
    }
  }

  // 첫 전투 안내(도감에 기록해 한 번만)
  function coach() {
    const cx = loadCodex();
    if (cx.coached || coachStep > 3) return;
    const steps = [
      '적은 차례마다 검은 큐브(⬛)를 탑에 넣어요. 숫자는 떨어질 때 1개당 피해예요',
      g && g.v8 ? '카드는 탑에 큐브를 넣어요. 🟥는 대상 무리를 치고 🟦는 나를 막아요. 무리 카드를 누르면 대상이 바뀌어요' : '카드는 탑에 큐브를 넣어요. 🟥는 대상 적을 치고 🟦는 나를 막아요. 적을 누르면 대상이 바뀌어요',
      '차례 끝에 이번에 넣은 수만큼 탑 아래에서 쏟아져요. 안 떨어진 큐브는 탑에 걸려 있다가 나중에 떨어져요',
      '탑을 누르면 속에 뭐가 남았는지 보여요. 아래 보이는 큐브가 다음에 떨어질 것들이에요',
    ];
    toast(steps[coachStep], 5200);
    coachStep += 1;
    if (coachStep > 3) { cx.coached = true; saveCodex(cx); }
  }

  // ───────── 보상 ─────────
  function showReward() {
    const r = g.reward;
    const rows = [];
    if (r.gold && !r.goldTaken) rows.push(`<button type="button" class="sh-row" data-act="gold"><span class="ico">💰</span><span class="lab">금 ${r.gold}</span><span class="val">받기</span></button>`);
    if (r.relic && !r.relicTaken) rows.push(`<button type="button" class="sh-row" data-act="relic">${relicImg(r.relic).replace('<img', '<img class="ico"')}<span class="lab">가보 「${esc(C.RELICS[r.relic].name)}」<small> ${esc(C.RELICS[r.relic].text)}</small></span><span class="val">받기</span></button>`);
    const title = r.kind === 'boss' ? '보스 격파!' : r.kind === 'elite' ? '정예 격파!' : r.kind === 'event' ? '희귀 카드 고르기' : r.flawless ? '완승!' : '승리!';
    const notes = [];
    if (g.v8 && r.kind === 'fight') notes.push('무리를 모두 물리쳤어요');
    if (r.flawless && r.kind !== 'boss') notes.push('부대를 모두 잡았어요 — 금 50% 더, 카드 선택지 +1');
    if (r.loot) notes.push(g.v8 ? `산적이 ${C.V8.lootTurn}차례 넘게 버텨 약탈했어요 — 금 절반` : '살아남은 산적이 약탈했어요 — 금 절반');
    if (r.fled) notes.push(`살아남은 부대 ${r.fled}개가 도망쳤어요 — 다음 전투에 합류해요`);
    let cards = '';
    if (!r.cardDone && r.cards.length) {
      cards = `<p class="sh-sub">덱에 넣을 카드 1장을 고르세요</p><div class="card-row">${r.cards.map((c, i) => cardHTML(c.id, c.up, { i, size: 'big' })).join('')}</div>`;
    } else if (r.cardDone) cards = '<p class="sh-sub">카드 선택 끝</p>';
    openSheet(`<h2 class="sh-title">${title}</h2>${notes.map(t => `<p class="sh-sub aftermath">${esc(t)}</p>`).join('')}${rows.length ? `<div class="sh-list">${rows.join('')}</div>` : ''}${cards}` +
      `<div class="sh-actions">${!r.cardDone && r.cards.length ? '<button type="button" class="btn ghost" data-act="skip">카드 안 받기</button>' : ''}<button type="button" class="btn hot" data-act="leave">${r.cardDone ? '계속' : '넘어가기'}</button></div>`);
  }
  function showBossRelic() {
    openSheet(`<h2 class="sh-title">보스의 가보</h2><p class="sh-sub">하나를 고르면 ${g.v8 ? '영지 정비 뒤 ' : ''}다음 막으로 넘어가요. 기력이 1 늘지만 대가가 있어요</p>` +
      `<div class="sh-list">${g.bossOffer.map((k, i) => `<button type="button" class="sh-row" data-act="boss" data-i="${i}">${relicImg(k).replace('<img', '<img class="ico"')}<span class="lab">${esc(C.RELICS[k].name)}<small> ${esc(C.RELICS[k].text)}</small></span><span class="val">고르기</span></button>`).join('')}</div>` +
      `<div class="sh-actions"><button type="button" class="btn ghost" data-act="boss" data-i="-1">고르지 않기</button></div>`);
  }
  function showRest() {
    const can = g.canRestHeal();
    const up = g._upgradable().length > 0;
    openSheet(`<h2 class="sh-title">모닥불</h2><p class="sh-sub">하나만 할 수 있어요</p><div class="rest-opts">` +
      `<button type="button" class="rest-opt" data-act="heal"${can ? '' : ' disabled'}><span class="big-ico">🔥</span><b>쉬기</b><small>${can ? `HP ${Math.min(g.restHealAmount(), g.maxHp - g.hp)} 회복` : '쇼군의 인장: 회복 불가'}</small></button>` +
      `<button type="button" class="rest-opt" data-act="upgrade"${up ? '' : ' disabled'}><span class="big-ico">⚒</span><b>단련</b><small>${up ? '카드 1장 강화' : '강화할 카드 없음'}</small></button></div>` +
      `<div class="sh-actions"><button type="button" class="btn ghost" data-act="leave">그냥 떠나기</button></div>`);
  }
  // v8 영지 발전: 건물 줄(지금 단계 · 다음 단계 효과 · 값)
  function bldRows(free) {
    return Object.keys(C.BUILDINGS).map(k => {
      const B = C.BUILDINGS[k], lv = g.bld(k), cost = g.buildCost(k), max = cost == null;
      const pips = [0, 1].map(j => `<i class="${j < lv ? 'on' : ''}"></i>`).join('');
      const next = max ? '다 지었어요' : `${lv + 1}단계: ${B.lv[lv]}`;
      const val = max ? "끝" : free ? "무료" : String(cost);
      const off = max || (!free && g.gold < cost);
      return `<button type="button" class="sh-row bld-row${max ? ' done' : ''}" data-act="${free ? 'free' : 'build'}" data-k="${k}"${max ? ' disabled' : ''}>` +
        `<span class="ico">${B.icon}</span><span class="lab">${esc(B.name)} <span class="bld-lv">${pips}</span><small> ${esc(next)}</small></span>` +
        `<span class="val${free || max ? "" : " price"}${off && !max ? " cant" : ""}">${val}</span></button>`;
    }).join('');
  }
  function showCastle() {
    openSheet(`<h2 class="sh-title">성</h2><p class="sh-sub">💰 ${g.gold} · 금으로 영지 건물을 올려요${g.house === 'mori' ? ' (모리: 25% 싸게)' : ''}. 건물마다 2단계까지</p>` +
      `<div class="sh-list">${bldRows(false)}</div><div class="sh-actions"><button type="button" class="btn hot" data-act="leave">떠나기</button></div>`);
  }
  function showDomain() {
    openSheet(`<h2 class="sh-title">영지 정비</h2><p class="sh-sub">${g.act}막을 끝냈어요. 건물 하나를 무료로 1단계 올리면 ${g.act + 1}막으로 넘어가요</p>` +
      `<div class="sh-list">${bldRows(true)}</div>`);
  }
  function showShop() {
    const s = g.shop;
    const cards = s.cards.map((c, i) => `<div class="shop-item${c.sold ? ' sold' : ''}">${cardHTML(c.id, c.up, { i, size: 'mid', disabled: c.sold })}<span class="price${g.gold < c.price ? ' cant' : ''}${c.sale ? ' sale' : ''}">${c.sold ? '팔림' : c.price}</span></div>`).join('');
    const relics = s.relics.map((r, i) => `<button type="button" class="shop-relic${r.sold ? ' sold' : ''}" data-act="buyRelic" data-i="${i}"${r.sold ? ' disabled' : ''}>${relicImg(r.id)}<b>${esc(C.RELICS[r.id].name)}</b><span class="price${g.gold < r.price ? ' cant' : ''}">${r.sold ? '팔림' : r.price}</span></button>`).join('');
    openSheet(`<h2 class="sh-title">떠돌이 상인</h2><p class="sh-sub">💰 ${g.gold} · 카드를 누르면 사요</p><div class="shop-cards">${cards}</div>` +
      `${relics ? `<div class="shop-relics">${relics}</div>` : ''}<div class="sh-list">` +
      `<button type="button" class="sh-row${s.removed ? ' done' : ''}" data-act="remove"${s.removed ? ' disabled' : ''}><span class="ico">✂</span><span class="lab">카드 1장 없애기</span><span class="val price${g.gold < s.removePrice ? ' cant' : ''}">${s.removed ? '끝' : s.removePrice}</span></button>` +
      `<button type="button" class="sh-row${s.healed ? ' done' : ''}" data-act="healBuy"${s.healed ? ' disabled' : ''}><span class="ico">🍵</span><span class="lab">약탕 — HP ${Math.floor(g.maxHp * 0.25)} 회복</span><span class="val price${g.gold < s.healPrice ? ' cant' : ''}">${s.healed ? '끝' : s.healPrice}</span></button></div>` +
      `<div class="sh-actions"><button type="button" class="btn hot" data-act="leave">떠나기</button></div>`);
  }
  function showChest() {
    const ch = g.chest;
    if (!ch.opened) {
      openSheet(`<h2 class="sh-title">옻칠 함</h2><p class="sh-sub">길가에 단단히 묶인 함이 있다</p><div class="sh-actions"><button type="button" class="btn hot" data-act="open">열기</button></div>`);
    } else {
      openSheet(`<h2 class="sh-title">함 속에서</h2><p class="sh-sub">💰 ${ch.gold}</p>${ch.relic ? relicHTML(ch.relic) : ''}<div class="sh-actions"><button type="button" class="btn hot" data-act="leave">계속</button></div>`);
    }
  }
  function showEvent() {
    const ev = g.event;
    openSheet(`<h2 class="sh-title">${esc(ev.title)}</h2><p class="ev-text">${esc(ev.text)}</p><div class="sh-list">` +
      ev.options.map((o, i) => `<button type="button" class="sh-row" data-act="ev" data-i="${i}"${o.ok ? '' : ' disabled'}><span class="lab">${esc(o.label)}</span></button>`).join('') + '</div>');
  }
  function showPick() {
    const ch = g.pickChoices();
    const up = g.pick.purpose === 'upgrade';
    const title = up ? '강화할 카드' : '없앨 카드';
    const sub = up ? '강화하면 수치가 오르거나 비용이 줄어요 (초록 이름)' : '덱이 얇을수록 좋은 카드가 자주 나와요';
    openSheet(`<h2 class="sh-title">${title}</h2><p class="sh-sub">${sub}${g.pick.cost ? ` · 금 ${g.pick.cost}` : ''}</p><div class="deck-grid">` +
      ch.map(i => cardHTML(g.deck[i].id, up ? true : g.deck[i].up, { i, size: 'mid' })).join('') + '</div>',
      { closable: true, onClose: () => { g.cancelPick(); render(); } });
  }
  sheetBody.addEventListener('click', e => {
    const pre = e.target.closest('[data-act]');
    if (pre && pre.dataset.act === 'start') { startRun(); return; }
    if (pre && pre.dataset.act === 'diff') { diff = pre.dataset.diff; showIntro(); return; }
    if (pre && pre.dataset.act === 'rules') { rules = pre.dataset.rules; saveRules(rules); showIntro(); return; }
    if (pre && pre.dataset.act === 'adapt') { adaptOn = pre.dataset.on === '1'; try { localStorage.setItem(ADAPT_ON_KEY, adaptOn ? '1' : '0'); } catch (e2) { /* 이번 판엔 적용 */ } showIntro(); return; }
    if (pre && pre.dataset.act === 'habitReset') { if (confirm('버릇 기록을 지울까요? 적이 처음부터 다시 배워요.')) { try { localStorage.removeItem(HABITS_KEY); } catch (e2) { /* 없음 */ } toast('버릇 기록을 지웠어요'); } showIntro(); return; }
    if (pre && pre.dataset.act === 'house') { house = pre.dataset.house; saveHouse(house); showIntro(); return; }
    if (pre && pre.dataset.act === 'again') { g = null; showIntro(); return; }
    if (!g || busy) return;
    const card = e.target.closest('.card');
    const btn = e.target.closest('[data-act]');
    if (g.phase === 'reward' && card && card.closest('.card-row')) {
      if (g.takeCard(+card.dataset.i)) { toast(`「${C.CARDS[g.deck[g.deck.length - 1].id].name}」을(를) 덱에 넣었어요`); render(); }
      return;
    }
    if (g.phase === 'shop' && card && card.closest('.shop-cards')) {
      const i = +card.dataset.i, it = g.shop.cards[i];
      if (it.sold) return;
      if (!g.buyCard(i)) { toast(`금이 모자라요 (💰${it.price})`); return; }
      toast(`「${C.CARDS[it.id].name}」을(를) 샀어요`); render(); return;
    }
    if (g.phase === 'pickCard' && card && card.closest('.deck-grid')) {
      const i = +card.dataset.i, c = g.deck[i], up = g.pick.purpose === 'upgrade';
      g.pickCard(i); g.drainEvents();
      toast(up ? `「${C.CARDS[c.id].name}+」로 강화했어요` : `「${C.CARDS[c.id].name}」을(를) 없앴어요`);
      render(); return;
    }
    if (!btn) return;
    const act = btn.dataset.act, i = btn.dataset.i != null ? +btn.dataset.i : null;
    if (act === 'gold') g.takeGold();
    else if (act === 'relic') g.takeRelic();
    else if (act === 'skip') g.skipCard();
    else if (act === 'leave') g.leave();
    else if (act === 'boss') g.pickBossRelic(i);
    else if (act === 'heal') g.rest('heal');
    else if (act === 'upgrade') g.rest('upgrade');
    else if (act === 'buyRelic') { if (!g.buyRelic(i)) { toast('금이 모자라요'); return; } }
    else if (act === 'remove') { if (!g.buyRemove()) { toast('금이 모자라요'); return; } }
    else if (act === 'healBuy') { if (!g.buyHeal()) { toast(g.hp >= g.maxHp ? 'HP가 이미 가득해요' : '금이 모자라요'); return; } }
    else if (act === 'open') g.openChest();
    else if (act === 'build') { const k = btn.dataset.k; if (!g.buildAt(k)) { toast('금이 모자라요'); return; } toast(`${C.BUILDINGS[k].icon}${C.BUILDINGS[k].name} ${g.bld(k)}단계 — ${C.BUILDINGS[k].lv[g.bld(k) - 1]}`, 2600); }
    else if (act === 'free') { const k = btn.dataset.k; if (!g.buildFree(k)) return; toast(`${C.BUILDINGS[k].icon}${C.BUILDINGS[k].name} ${g.bld(k)}단계`, 2000); }
    else if (act === 'ev') {
      const before = g.notes.length;
      g.chooseEvent(i);
      if (g.notes.length > before) toast(g.notes[g.notes.length - 1]);
    }
    else return;
    const evs = g.drainEvents();
    const act2 = evs.find(x => x.type === 'act');
    if (act2) toast(`${act2.act}막 — HP를 회복하고 다음 땅으로`, 2600);
    render();
  });

  // ───────── 시작·결과 ─────────
  function showIntro() {
    const cx = loadCodex();
    const have = C.STARTER_CARDS.length + C.STARTER_RELICS.length + Math.min(cx.n, C.UNLOCK_ORDER.length);
    app.dataset.screen = 'intro';
    openSheet(`<div class="intro"><img class="intro-hero" src="assets/cp/hero.webp" alt="" ${fb('hero')}><h1>영지 원정</h1>` +
      `<p>빼앗긴 영지를 되찾으러 떠나요. 적 장수와 부대를 상대로 카드로 탑에 큐브를 넣어 싸워요. 탑은 넣은 만큼 쏟아내지만, 걸린 큐브는 나중에 떨어져요. 3막의 적 다이묘를 쓰러뜨리면 승리예요.</p>` +
      `<div class="diff-row">${Object.keys(C.DIFFS).map(k => `<button type="button" class="opt" data-act="diff" data-diff="${k}" aria-pressed="${k === diff}">${C.DIFFS[k].name}</button>`).join('')}</div>` +
      `<div class="diff-row rules-row">${[['v8', '무리 규칙'], ['v7', '옛 규칙 (v7)']].map(([k, n]) => `<button type="button" class="opt" data-act="rules" data-rules="${k}" aria-pressed="${k === rules}">${n}</button>`).join('')}</div>` +
      (rules === 'v8' ? adaptHTML() : '') + (rules === 'v8' ? '<p class="sh-sub">적은 무리(1~3기 한 덩어리)로 싸워요. 무리 하나를 골라 치면 부대원부터 쓰러지고 무리장은 맨 나중이에요. 부대원이 살아 있으면 무리장이 세져요(지휘). 장수만 쓰러뜨려선 끝나지 않아요 — 무리를 모두 물리쳐야 이겨요(잔당·완승 없음).</p>' + houseHTML() : '') +
      `<p class="codex-line">도감 ${have}/${totalCollect()} · ${cx.runs}판 ${cx.wins}승${cx.best ? ` · 최고 ${cx.best}점` : ''}</p>` +
      `<div class="sh-actions"><button type="button" class="btn hot" data-act="start">출진</button></div></div>`);
  }
  // v8 가문 고르기: 문장 + 이름, 고른 가문의 법칙·능력·시작 카드 4장
  function houseHTML() {
    const H = C.HOUSES[house];
    return `<div class="house-row">${Object.keys(C.HOUSES).map(k => `<button type="button" class="house-opt" data-act="house" data-house="${k}" aria-pressed="${k === house}"><img src="assets/mon-${C.HOUSES[k].face}.webp" alt="" ${fb(k)}><span>${esc(C.HOUSES[k].name)}</span></button>`).join('')}</div>` +
      `<div class="house-info"><b>${esc(H.name)}</b> — ${esc(H.line)}<br><span class="hk">법칙 · ${esc(H.law)}</span> ${esc(H.lawText)}<br><span class="hk">능력 · ${esc(H.power)}</span> ${esc(H.powerText)}<br><span class="hk">가문 카드</span> ${[...new Set(H.start)].map(id => esc(C.CARDS[id].name)).join(' · ')}</div>`;
  }
  // 버릇 학습(시험): 적이 내 버릇을 배워 맞섬. 기본 끔. 기록은 v8 판마다 쌓고(끔이어도), 켬일 때만 적에게 넘긴다. 정본 docs/spec/shogun-campaign-adapt.md
  const HABITS_KEY = 'shogun.cp.habits', ADAPT_ON_KEY = 'shogun.cp.adapt';
  let adaptOn = (() => { try { return localStorage.getItem(ADAPT_ON_KEY) === '1'; } catch (e) { return false; } })();
  function loadHabits() { try { const h = JSON.parse(localStorage.getItem(HABITS_KEY) || 'null'); return h && h.v === 1 ? h : null; } catch (e) { return null; } }
  function saveHabits(h) { try { localStorage.setItem(HABITS_KEY, JSON.stringify(h)); } catch (e) { /* 저장 못 하면 이번 판 기록만 빠짐 */ } }
  function adaptHTML() {
    const h = loadHabits(), n = h ? h.n : 0;
    const a = adaptOn && h ? C.adaptFrom(h, C.ADAPT.levels[diff]) : null;
    const note = !adaptOn ? '끄면 지금과 똑같아요. 버릇 기록은 꺼 둬도 쌓여요.'
      : n < C.ADAPT.minRuns ? `${C.ADAPT.minRuns}판부터 배워요 (지금 ${n}판)`
      : a ? '적이 알아챈 버릇\n' + a.fx.map(x => `· ${x.habit} → ${x.text}`).join('\n')
      : '아직 눈에 띄는 버릇이 없어요 — 섞어 쓰면 적이 맞서지 못해요';
    return `<div class="diff-row adapt-row"><span class="adapt-lab">적이 내 버릇을 배움 <small>(시험)</small></span>${[['1', '켬'], ['0', '끔']].map(([k, t]) => `<button type="button" class="opt" data-act="adapt" data-on="${k}" aria-pressed="${(k === '1') === adaptOn}">${t}</button>`).join('')}</div>` +
      `<p class="adapt-note">${esc(note)}${n ? ` <button type="button" class="linkish" data-act="habitReset">버릇 기록 지우기</button>` : ''}</p>`;
  }
  function loadHouse() { try { const v = localStorage.getItem('shogun.cp.house'); return C.HOUSES[v] ? v : 'oda'; } catch (e) { return 'oda'; } }
  function saveHouse(v) { try { localStorage.setItem('shogun.cp.house', v); } catch (e) { /* 이번 판엔 적용 */ } }
  function loadRules() { try { return localStorage.getItem('shogun.cp.rules') === 'v7' ? 'v7' : 'v8'; } catch (e) { return 'v8'; } } // 기본은 v8 무리 규칙, v7은 직접 고른 사람만
  function saveRules(v) { try { localStorage.setItem('shogun.cp.rules', v); } catch (e) { /* 저장 못 해도 이번 판엔 적용 */ } }
  function startRun() {
    const cx = loadCodex();
    g = new C.Run({ diff, pool: C.poolFor(cx.n), mode: rules === 'v8' ? 'v8' : undefined, house: rules === 'v8' ? house : undefined, habits: rules === 'v8' && adaptOn ? loadHabits() : null });
    g._trail = [];
    sel = -1; coachStep = 0;
    closeSheet();
    render();
    if (g.adapt) toast('👁 적이 내 버릇을 알아챘어요: ' + g.adapt.fx.map(x => x.habit).join(' · ') + ' — 👁 붙은 무리가 맞섭니다', 4200);
  }
  function showResult() {
    const r = g.result;
    if (!g._recorded) {
      g._recorded = true;
      const cx = loadCodex();
      const before = cx.n;
      cx.n = Math.min(C.UNLOCK_ORDER.length, cx.n + C.unlockGain(r.actsCleared, r.win));
      cx.runs += 1; if (r.win) cx.wins += 1; cx.best = Math.max(cx.best || 0, r.score);
      saveCodex(cx);
      if (g.v8) saveHabits(C.mixHabits(loadHabits(), g.habitSample(), Date.now())); // 버릇 기록(끔이어도 쌓음)
      g._unlocked = C.UNLOCK_ORDER.slice(before, cx.n).map(unlockName);
    }
    $('#scr-combat').hidden = true; $('#scr-map').hidden = false;
    app.dataset.screen = 'map';
    const un = g._unlocked.length ? `<div class="unlock-box">새로 열림: ${g._unlocked.join(', ')}<br><small>다음 판부터 보상·상점에 나와요</small></div>` : '';
    openSheet(`<div class="result ${r.win ? 'win' : 'lose'}"><div class="result-big">${r.win ? '영지 탈환!' : '원정 실패'}</div>` +
      `<p class="sh-sub">${r.win ? '적 다이묘를 쓰러뜨렸어요' : `${r.act}막 ${r.floor + 1}층에서 쓰러졌어요`}</p>` +
      `<div class="stat-grid"><div><b>${g.stats.floors}</b><small>오른 층</small></div><div><b>${g.stats.kills}</b><small>이긴 전투</small></div><div><b>${g.deck.length}</b><small>덱</small></div><div><b>${r.score}</b><small>점수</small></div></div>` +
      `${un}<div class="sh-actions"><button type="button" class="btn" data-act="deckview">덱 보기</button><button type="button" class="btn hot" data-act="again">다시 출진</button></div></div>`);
    sheetBody.querySelector('[data-act="deckview"]').addEventListener('click', ev => { ev.stopPropagation(); showDeck(g.deck, '마지막 덱', `${g.deck.length}장`); });
  }

  window.addEventListener('beforeunload', e => { if (g && g.phase !== 'done') { e.preventDefault(); e.returnValue = ''; } });
  showIntro();
  window.__cp = { get g() { return g; }, render };
})();
