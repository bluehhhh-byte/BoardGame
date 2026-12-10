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
    bandit: '🪓', ronin: '⚔️', archer: '🏹', chief: '👹', sohei: '📿', oni: '👺', ninja: '🥷', spear: '🔱', gunner: '💥',
    redArmor: '🛡️', kunoichi: '🗡️', lord: '🏯', guardsman: '⚔️', onmyoji: '🦊', cavalry: '🐎', master: '🥋', haunted: '👻', daimyo: '🐉',
    hero: '🎌', fight: '⚔️', elite: '👹', event: '❓', shop: '💰', rest: '🔥', chest: '🎁', boss: '🏯',
  };
  window.CPFB = function (img, key) {
    img.onerror = null;
    const emo = EMO[key] || (C.RELICS[key] ? C.RELICS[key].name.slice(0, 1) : '?');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="54" font-size="${EMO[key] ? 58 : 46}" text-anchor="middle" dominant-baseline="middle" fill="#f2d68a" font-family="Gowun Batang,serif">${emo}</text></svg>`;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    img.style.visibility = '';
  };
  const fb = key => `onerror="CPFB(this,'${key}')"`;
  let g = null, busy = false, sel = -1, diff = 'normal', sheetCloser = null, coachStep = 0;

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
    return `<button type="button" class="${cls.join(' ')}"${attrs}><span class="c-cost">${s.cost >= 0 ? s.cost : ''}</span>` +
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
    $('#relic-bar').innerHTML = g.relics.map(k => `<button type="button" class="relic-chip" data-id="${k}">${relicImg(k)}</button>`).join('');
    document.body.dataset.act = String(Math.min(3, g.act));
  }
  $('#relic-bar').addEventListener('click', e => {
    const b = e.target.closest('.relic-chip'); if (!b) return;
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
      const key = n.y + ':' + n.x;
      if (n.y === g.floor && n.x === g.x) cls.push('cur');
      else if (visited.has(key)) cls.push('done');
      else if (n.y === g.floor + 1 && avail.includes(n.x)) cls.push('avail');
      else if (n.y <= g.floor) cls.push('past');
      nodes += `<button type="button" class="${cls.join(' ')}" style="left:${p.left}%;top:${p.top}px" data-y="${n.y}" data-x="${n.x}" aria-label="${n.y + 1}층 ${C.NODE_NAME[n.type]}">` +
        `<img src="assets/cp/node-${n.type}.webp" alt="" ${fb(n.type)}><span class="node-lab">${C.NODE_NAME[n.type]}</span></button>`;
    }));
    inner.querySelectorAll('.node').forEach(el => el.remove());
    inner.insertAdjacentHTML('beforeend', nodes);
    $('#map-hint').textContent = g.phase === 'map' ? (g.floor < 0 ? `${g.act}막 시작 — 아래 빛나는 칸에서 출발하세요` : '빛나는 칸을 눌러 나아가세요') : '';
    // 지금 위치가 보이게 스크롤
    const sc = $('#map-scroll');
    const focusY = g.floor < 0 ? 0 : g.floor + 1;
    const top = MAP_PAD + (C.ROWS - 1 - focusY) * ROW_H;
    requestAnimationFrame(() => { sc.scrollTop = Math.max(0, top - sc.clientHeight * 0.6); });
  }
  $('#map-inner').addEventListener('click', e => {
    const b = e.target.closest('.node'); if (!b || busy || !g || g.phase !== 'map') return;
    const y = +b.dataset.y, x = +b.dataset.x;
    if (!b.classList.contains('avail')) { const n = g.nodeAt(y, x); toast(`${y + 1}층 ${C.NODE_NAME[n.type]}${n.type === 'boss' ? ' — ' + bossName() : ''}`); return; }
    g._trail = (g._trail || []).concat([[y, x, g.act]]);
    g.travel(x);
    g.drainEvents();
    sel = -1;
    render();
  });
  function bossName() {
    const id = Object.keys(C.ENEMIES).find(k => C.ENEMIES[k].act === g.act && C.ENEMIES[k].kind === 'boss');
    return C.ENEMIES[id].name;
  }

  // ───────── 전투 ─────────
  function intentInfo(e) {
    const it = e.intent || {};
    const parts = [];
    let cls = 'i-buff', ico = '✨';
    if (it.dmg) {
      const d = g.intentDamage();
      parts.push(it.hits > 1 ? `${d}×${it.hits}` : String(d));
      cls = 'i-atk'; ico = '⚔';
    }
    const extra = [];
    if (it.block) extra.push('방어');
    if (it.str) extra.push('기세');
    if (it.pVuln || it.pWeak || it.pBleed || it.junk) extra.push('약화');
    if (!it.dmg && it.block && !it.str && !(it.pVuln || it.pWeak || it.pBleed)) { cls = 'i-def'; ico = '🛡'; }
    else if (!it.dmg && (it.pVuln || it.pWeak || it.pBleed || it.junk)) { cls = 'i-debuff'; ico = '☠'; }
    if (it.dmg && extra.length) cls = 'i-mix';
    return { cls, ico, num: parts.join(''), name: it.name || '' };
  }
  function intentText(e) {
    const it = e.intent || {}, out = [];
    if (it.dmg) out.push(`${g.intentDamage()} 피해${it.hits > 1 ? ' ×' + it.hits : ''}`);
    if (it.block) out.push(`방어 ${it.block}`);
    if (it.str) out.push(`기세 +${it.str}`);
    if (it.thorns) out.push(`반격 +${it.thorns}`);
    if (it.heal) out.push(`HP ${it.heal} 회복`);
    if (it.pVuln) out.push(`나에게 허점 ${it.pVuln}`);
    if (it.pWeak) out.push(`나에게 위축 ${it.pWeak}`);
    if (it.pBleed) out.push(`나에게 출혈 ${it.pBleed}`);
    if (it.junk) out.push(`내 덱에 「${C.CARDS[it.junk].name}」 섞기`);
    return `다음 행동 「${it.name}」: ${out.join(', ')}`;
  }
  function stsHTML(st) {
    return Object.keys(st).filter(k => st[k] && C.STATUS[k]).map(k => {
      const S = C.STATUS[k];
      return `<button type="button" class="st ${S.good ? 'good' : 'bad'}" data-id="${k}" aria-label="${S.name} ${st[k]}">${S.icon}<b>${['iron', 'deepCut'].includes(k) ? '' : st[k]}</b></button>`;
    }).join('');
  }
  function barHTML(hp, max, block) {
    const w = Math.max(0, Math.min(100, hp / max * 100));
    return `<div class="bar-fill" style="width:${w}%"></div><span class="bar-text">${Math.max(0, hp)}/${max}</span>${block ? `<span class="blk">🛡${block}</span>` : ''}`;
  }
  function renderCombat() {
    const c = g.combat, e = c.enemy;
    const ii = intentInfo(e);
    const intent = $('#intent');
    intent.className = 'intent ' + ii.cls;
    intent.innerHTML = `<span class="intent-ico">${ii.ico}</span><b>${ii.num}</b><small>${esc(ii.name)}</small>`;
    const img = $('#foe .foe-img');
    const src = `assets/cp/enemy-${e.id}.webp`;
    if (img.dataset.k !== e.id) { img.dataset.k = e.id; img.onerror = () => window.CPFB(img, e.id); img.setAttribute('src', src); }
    const hero = $('#me .me-img');
    if (!hero.dataset.k) { hero.dataset.k = 'hero'; hero.onerror = () => window.CPFB(hero, 'hero'); hero.setAttribute('src', 'assets/cp/hero.webp'); }
    const kind = e.kind === 'elite' ? '<small class="kind k-elite">정예</small>' : e.kind === 'boss' ? '<small class="kind k-boss">보스</small>' : '';
    $('#foe .foe-name').innerHTML = `${esc(e.name)} ${kind}`;
    $('#foe .foe-bar').innerHTML = barHTML(e.hp, e.maxHp, e.block);
    $('#foe-sts').innerHTML = stsHTML(e.status);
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
    hand.innerHTML = c.hand.map((card, i) => cardHTML(card.id, card.up, { i, ctx, off: !g.canPlay(i), sel: i === sel, style: `--i:${i}` })).join('');
    const any = c.hand.some((_, i) => g.canPlay(i));
    $('#btn-endturn').classList.toggle('pulse', !any);
  }
  $('#foe').addEventListener('click', e => {
    e.stopPropagation();
    if (!g || !g.combat) return;
    const st = e.target.closest('.st');
    if (st) { const S = C.STATUS[st.dataset.id]; toast(`적 · ${S.name}: ${S.text(g.combat.enemy.status[st.dataset.id])}`, 3000); return; }
    if (sel >= 0 && !busy) { playCard(sel); return; }
    toast(intentText(g.combat.enemy), 3200);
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
      if (!g.canPlay(i)) { const s = C.cardStat(g.combat.hand[i].id, g.combat.hand[i].up); toast(s.type === 'junk' ? '쓸 수 없는 카드예요' : `기력이 모자라요 (필요 ${s.cost})`); return; }
      playCard(i); return;
    }
    sel = i; renderCombat();
  });
  document.addEventListener('click', e => {
    if (sel < 0 || !g || g.phase !== 'combat') return;
    if (e.target.closest('#hand') || e.target.closest('#foe')) return;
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
    if (ok) await playEvents(g.drainEvents());
    busy = false;
    afterCombatStep();
  }
  function afterCombatStep() {
    if (g.phase === 'combat') renderCombat();
    else render();
  }

  // 사건 재생: 떠오르는 숫자·흔들림
  function floatAt(who, text, kind) {
    const fx = $('#fx');
    const el = document.createElement('span');
    el.className = 'float ' + kind;
    el.textContent = text;
    const left = who === 'enemy' ? 50 + (Math.random() * 16 - 8) : 22 + (Math.random() * 10 - 5);
    const top = who === 'enemy' ? 22 : 52;
    el.style.left = left + '%'; el.style.top = top + '%';
    fx.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
  function pulse(sel, cls) {
    const el = $(sel); if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 450);
  }
  async function playEvents(evs) {
    let enemyTurn = false;
    for (const ev of evs) {
      if (ev.type === 'endturn') { enemyTurn = true; continue; }
      if (ev.type === 'enemyMove') { pulse('#foe', 'acting'); await sleep(260); continue; }
      if (ev.type === 'dmg') {
        floatAt(ev.who, ev.n > 0 ? '-' + ev.n : (ev.blocked ? '막음' : '0'), ev.n > 0 ? 'dmg' : 'block');
        if (ev.n > 0) pulse(ev.who === 'enemy' ? '#foe' : '#me', 'hit');
        await sleep(enemyTurn ? 230 : 120);
      } else if (ev.type === 'block') {
        floatAt(ev.who, '🛡+' + ev.n, 'block');
        if (ev.who === 'player') pulse('#me', 'blocking');
        await sleep(90);
      } else if (ev.type === 'bleed') {
        floatAt(ev.who, '🩸-' + ev.n, 'dmg'); await sleep(200);
      } else if (ev.type === 'heal') {
        if (ev.n > 0) floatAt(ev.who === 'enemy' ? 'enemy' : 'player', '+' + ev.n, 'heal'); await sleep(80);
      } else if (ev.type === 'status') {
        const S = C.STATUS[ev.id]; floatAt(ev.who, `${S.icon}${S.name}${ev.n > 1 ? ' ' + ev.n : ''}`, 'status'); await sleep(110);
      } else if (ev.type === 'junk') {
        toast(`「${C.CARDS[ev.id].name}」 카드가 버린 패에 섞였어요`); await sleep(150);
      } else if (ev.type === 'feed') {
        toast(`참수! 최대 HP +${ev.n}`);
      } else if (ev.type === 'win') {
        $('#foe').classList.add('dead'); await sleep(650); $('#foe').classList.remove('dead');
      } else if (ev.type === 'turn' && enemyTurn) {
        enemyTurn = false;
      }
    }
  }

  // 첫 전투 안내(도감에 기록해 한 번만)
  function coach() {
    const cx = loadCodex();
    if (cx.coached || coachStep > 2) return;
    const steps = [
      '적 머리 위 표시가 적의 다음 행동이에요. ⚔ 숫자만큼 공격해 와요',
      '카드를 한 번 누르면 크게 보이고, 한 번 더 누르면 써요',
      '기력(왼쪽 아래 숫자)을 다 쓰면 「차례 끝」. 방어는 다음 차례에 사라져요',
    ];
    toast(steps[coachStep], 4200);
    coachStep += 1;
    if (coachStep > 2) { cx.coached = true; saveCodex(cx); }
  }

  // ───────── 보상 ─────────
  function showReward() {
    const r = g.reward;
    const rows = [];
    if (r.gold && !r.goldTaken) rows.push(`<button type="button" class="sh-row" data-act="gold"><span class="ico">💰</span><span class="lab">금 ${r.gold}</span><span class="val">받기</span></button>`);
    if (r.relic && !r.relicTaken) rows.push(`<button type="button" class="sh-row" data-act="relic">${relicImg(r.relic).replace('<img', '<img class="ico"')}<span class="lab">가보 「${esc(C.RELICS[r.relic].name)}」<small> ${esc(C.RELICS[r.relic].text)}</small></span><span class="val">받기</span></button>`);
    const title = r.kind === 'boss' ? '보스 격파!' : r.kind === 'elite' ? '정예 격파!' : r.kind === 'event' ? '희귀 카드 고르기' : '승리!';
    let cards = '';
    if (!r.cardDone && r.cards.length) {
      cards = `<p class="sh-sub">덱에 넣을 카드 1장을 고르세요</p><div class="card-row">${r.cards.map((c, i) => cardHTML(c.id, c.up, { i, size: 'big' })).join('')}</div>`;
    } else if (r.cardDone) cards = '<p class="sh-sub">카드 선택 끝</p>';
    openSheet(`<h2 class="sh-title">${title}</h2>${rows.length ? `<div class="sh-list">${rows.join('')}</div>` : ''}${cards}` +
      `<div class="sh-actions">${!r.cardDone && r.cards.length ? '<button type="button" class="btn ghost" data-act="skip">카드 안 받기</button>' : ''}<button type="button" class="btn hot" data-act="leave">${r.cardDone ? '계속' : '넘어가기'}</button></div>`);
  }
  function showBossRelic() {
    openSheet(`<h2 class="sh-title">보스의 가보</h2><p class="sh-sub">하나를 고르면 다음 막으로 넘어가요. 기력이 1 늘지만 대가가 있어요</p>` +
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
      `<p>빼앗긴 영지를 되찾으러 떠나요. 갈림길을 골라 3막을 오르며, 싸울 때마다 카드를 얻어 덱을 키우고 가보를 모으세요. 3막의 적 다이묘를 쓰러뜨리면 승리예요.</p>` +
      `<div class="diff-row">${Object.keys(C.DIFFS).map(k => `<button type="button" class="opt" data-act="diff" data-diff="${k}" aria-pressed="${k === diff}">${C.DIFFS[k].name}</button>`).join('')}</div>` +
      `<p class="codex-line">도감 ${have}/${totalCollect()} · ${cx.runs}판 ${cx.wins}승${cx.best ? ` · 최고 ${cx.best}점` : ''}</p>` +
      `<div class="sh-actions"><button type="button" class="btn hot" data-act="start">출진</button></div></div>`);
  }
  function startRun() {
    const cx = loadCodex();
    g = new C.Run({ diff, pool: C.poolFor(cx.n) });
    g._trail = [];
    sel = -1; coachStep = 0;
    closeSheet();
    render();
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
