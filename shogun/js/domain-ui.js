/* 쇼군 영지 모드(시험판) 화면. 엔진: js/domain.js(전역 DomainEngine) */
(function () {
  'use strict';
  const D = window.DomainEngine;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const KN = D.KIND_NAME;
  let g = null, sel = null, draft = [], bid = 0, opts = { diff: 2, size: 6 }, anim = null, lastHits = [];

  // ---------- 시작 ----------
  function seg(id, key) {
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      opts[key] = +b.dataset.v;
    });
  }
  seg('seg-diff', 'diff'); seg('seg-size', 'size');
  $('start-btn').addEventListener('click', start);
  $('help-btn').addEventListener('click', () => { $('help-body').innerHTML = document.querySelector('.rules ol').outerHTML + `<p>목표 점수 <b>${D.TARGET}</b>점. 압박 강도가 셀수록 침공이 잦아져요.</p>`; $('help').hidden = false; });
  $('help-ok').addEventListener('click', () => { $('help').hidden = true; });

  function start() {
    g = new D.DomainGame({ seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, diff: opts.diff, size: opts.size });
    sel = null; draft = []; bid = 0; lastHits = [];
    $('start').hidden = true; $('board').hidden = false;
    render();
    window.scrollTo(0, 0);
  }

  // ---------- 그리기 ----------
  const lineLabel = (i) => {
    const L = g.line[i];
    if (!L) return `<span style="color:var(--ink-dim)">빈 땅 · ${g.canLines(i).map((x) => D.LINES[x].icon + D.LINES[x].name).join(' 또는 ')}</span>`;
    const st = g.lv[i] ? D.LINES[L].steps[g.lv[i] - 1] : '무너짐';
    return `${D.LINES[L].icon}${D.LINES[L].name} · <b>${st}</b>`;
  };
  function render() {
    const v = g.view();
    $('st-season').textContent = g.phase === 'done' ? '결산' : `${v.year}년 ${v.seasonName}`;
    $('st-round').textContent = `계절 ${v.season}/${D.SEASONS} · 압박 ${D.DIFFS[g.diff].name}`;
    $('st-gold').textContent = g.gold;
    $('st-score').textContent = v.score.total;
    $('st-target').textContent = `/ 목표 ${g.target}`;
    const ev = v.event;
    $('ev-card').innerHTML = ev ? `<b>${esc(ev.name)}</b><br>${esc(ev.text)}` : '';
    $('art').innerHTML = '장인 ' + (v.artisans.length ? v.artisans.map((L) => `<i title="${D.LINES[L].name} 장인">${D.LINES[L].icon}${D.LINES[L].name}</i>`).join('') : '<i class="used">없음</i>');
    // 침공 예고
    const th = v.raids.map((r) => {
      const who = r.wako ? '왜구' : g.clanName(r.clan);
      const img = r.wako ? '' : `<img src="assets/${g.clanFace(r.clan)}.webp" alt="">`;
      const odds = r.cand.map((c) => `${esc(g.names[c])} <small>(막을 확률 ${Math.round(g.holdOdds(c, r.S) * 100)}%)</small>`).join(' 또는 ');
      return `<div class="threat">${img}<div><b>${who}</b> 침공 예고<br>${odds}</div><span class="s">⚔ ${r.S}명</span></div>`;
    });
    $('threats').innerHTML = th.length ? th.join('') : '<div class="threat none">이번 계절은 침공 예고가 없어요. 개발할 때예요.</div>';
    // 순서판
    $('track').innerHTML = v.kindOrder.map((k, n) => {
      const open = n < v.openKinds || k === 'raid' || g.phase === 'done';
      return `<div class="sl${open ? '' : ' hid'}${k === 'raid' ? ' raid' : ''}"><small>${n + 1}</small>${open ? KN[k] : '?'}</div>`;
    }).join('');
    // 지도
    const cols = Math.ceil(g.n / 2);
    $('map').style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    const tgt = {}; v.raids.forEach((r) => r.cand.forEach((c) => { tgt[c] = (tgt[c] || 0) + r.S; }));
    $('map').innerHTML = g.pos.map((p, i) => {
      const o = draft.find((x) => x.prov === i);
      const side = g.sides[0].includes(i) ? '서쪽 국경' : g.sides[1].includes(i) ? '동쪽 국경' : '안쪽';
      const t = D.TERRAIN[g.terrain[i]];
      const pips = [0, 1, 2].map((k) => `<i class="${k < g.lv[i] ? 'on' : ''}"></i>`).join('');
      const ordTxt = o ? (o.kind === 'march' ? `이동→${g.names[o.to]}` : o.kind === 'build' ? `개발 ${D.LINES[o.line || g.line[i]].icon}` : KN[o.kind]) : '';
      return `<button type="button" class="prov${sel === i ? ' sel' : ''}${tgt[i] && g.phase !== 'done' ? ' threat-on' : ''}${lastHits.includes(i) ? ' hit' : ''}" data-i="${i}" style="grid-row:${p.r + 1};grid-column:${p.c + 1}">` +
        (tgt[i] && g.phase !== 'done' ? `<span class="tg">⚔ 노림</span>` : '') +
        `<span class="nm">${esc(g.names[i])}<em>${t.icon}${t.name}</em></span><span class="bd">${side}</span>` +
        `<span class="ln">${lineLabel(i)}</span><span class="pips">${pips}</span>` +
        `<span class="ft"><span>🪖${g.troops[i]}</span><span>🛡${g.defBonus(i)}</span></span>` +
        (o ? `<span class="ord">${ordTxt}</span>` : '') + '</button>';
    }).join('');
    renderPanel();
  }

  function renderPanel() {
    const P = $('panel');
    if (anim) return;
    if (g.phase === 'edict') {
      bid = Math.min(bid, g.gold);
      P.innerHTML = `<h3>칙령 입찰</h3><p>금을 많이 건 쪽부터 한 장씩 골라요(같으면 내가 먼저). 적 가문은 <b>선봉령·모병령</b>을 노려요. 가져가면 그 가문 침공이 세져요.</p>` +
        `<div class="edicts">${g.offer.map((id) => edictHtml(id)).join('')}</div>` +
        `<div class="bidrow"><button type="button" id="bm" aria-label="금 줄이기">−</button><b id="bn">${bid}</b><button type="button" id="bp" aria-label="금 늘리기">+</button><button type="button" class="hot wide" id="bok">금 ${bid} 걸기</button></div>`;
      $('bm').onclick = () => { bid = Math.max(0, bid - 1); renderPanel(); };
      $('bp').onclick = () => { bid = Math.min(g.gold, bid + 1); renderPanel(); };
      $('bok').onclick = () => { g.bid(bid); bid = 0; render(); };
      return;
    }
    if (g.phase === 'pick') {
      const order = g.bids.map((b) => (b.who === 'me' ? `나(${b.v})` : `${g.clanName(g.rivals[b.who])}(${b.v})`)).join(' → ');
      P.innerHTML = `<h3>칙령 고르기</h3><p>입찰 순서: ${order}</p><div class="edicts">${g.offer.map((id) => edictHtml(id, true)).join('')}</div>`;
      P.querySelectorAll('.edict.pickable').forEach((b) => { b.onclick = () => { g.pickEdict(b.dataset.id); render(); }; });
      return;
    }
    if (g.phase === 'plan') {
      if (sel !== null) return actionPanel(P, sel);
      const me = g.myEdict(), taken = g.edictTaken.filter((t) => t.who !== 'me').map((t) => `${g.clanName(g.rivals[t.who])}: ${D.EDICTS.find((e) => e.id === t.id).name}`);
      P.innerHTML = `<h3>군령 ${draft.length}/${D.MAX_ORDERS}</h3>` +
        `<p>구니를 눌러 군령을 놓으세요. 내 칙령: <b>${me ? me.name : '없음'}</b>${me ? ' — ' + esc(me.text) : ''}${taken.length ? '<br>적 칙령: ' + taken.join(' · ') : ''}</p>` +
        (draft.length ? `<ul class="log">${draft.map((o) => `<li>${orderText(o)}</li>`).join('')}</ul>` : '') +
        `<div class="rowbtns"><button type="button" class="wide" id="ai-btn">🧠 추천 군령</button><button type="button" class="hot wide" id="go-btn">▶ 펼치기</button></div>`;
      $('ai-btn').onclick = () => { draft = D.choosePlan(g, { samples: 8 }); render(); };
      $('go-btn').onclick = runSeason;
      return;
    }
    if (g.phase === 'done') return endPanel(P);
  }
  function edictHtml(id, picking) {
    const e = D.EDICTS.find((x) => x.id === id), t = g.edictTaken.find((x) => x.id === id);
    const who = t ? (t.who === 'me' ? '내 것' : g.clanName(g.rivals[t.who]) + ' 가져감') : '';
    const can = picking && !t;
    return `<button type="button" class="edict${can ? ' pickable' : ''}${t ? ' taken' : ''}" data-id="${id}"${can ? '' : ' disabled'}><b>${e.name}</b><span>${esc(e.text)}</span>${who ? `<span class="who">${who}</span>` : ''}</button>`;
  }
  function orderText(o) {
    const n = g.names[o.prov];
    if (o.kind === 'tax') return `${n} 징세 (+${g.taxGold(o.prov)}금)`;
    if (o.kind === 'recruit') return `${n} 징병 (+${g.recruitN(o.prov)}명)`;
    if (o.kind === 'march') return `${n} → ${g.names[o.to]} 이동 (${g.troops[o.prov]}명)`;
    const L = o.line || g.line[o.prov];
    return `${n} 개발 ${D.LINES[L].icon}${D.LINES[L].steps[g.lv[o.prov]]} (금 ${g.buildCost(o.prov, L)})`;
  }
  function used(kind, except) { return draft.filter((o) => o.kind === kind && o.prov !== except).length; }
  function actionPanel(P, i) {
    const cur = draft.find((o) => o.prov === i), full = draft.length >= D.MAX_ORDERS && !cur;
    const can = (k) => !full && used(k, i) < g.limit(k);
    const btn = (label, sub, act, ok, cls = '') => `<button type="button" class="${cls}" data-act='${JSON.stringify(act)}'${ok ? '' : ' disabled'}>${label}<small>${sub}</small></button>`;
    let h = `<h3>${esc(g.names[i])} — 군령 고르기</h3><p>${D.TERRAIN[g.terrain[i]].icon}${D.TERRAIN[g.terrain[i]].name} · 병력 ${g.troops[i]} · 방어 +${g.defBonus(i)}${full ? '<br>군령 4장을 다 놓았어요. 다른 구니 군령을 거둬야 해요.' : ''}</p><div class="acts">`;
    h += btn('💰 징세', `금 +${g.taxGold(i)}`, { kind: 'tax', prov: i }, can('tax'));
    h += btn('🪖 징병', `병력 +${g.recruitN(i)}`, { kind: 'recruit', prov: i }, can('recruit'));
    for (const j of g.nb[i]) h += btn(`➡ ${esc(g.names[j])}로 이동`, `병력 ${g.troops[i]}명 모두`, { kind: 'march', prov: i, to: j }, can('march') && g.troops[i] > 0);
    if (g.lv[i] < 3) for (const L of g.canLines(i)) {
      const c = g.buildCost(i, L), art = g.artisans.includes(L);
      h += btn(`${D.LINES[L].icon} ${D.LINES[L].steps[g.lv[i]]} 짓기`, `${D.LINES[L].name} ${g.lv[i] + 1}단계 · 금 ${c}${art ? ` (장인 · 명품 +${D.CRAFT_PTS}점)` : ` (장인 없음 +${D.NO_ARTISAN})`} · ${D.LINES[L].text}`, { kind: 'build', prov: i, line: L }, can('build'), 'full');
    }
    if (cur) h += `<button type="button" class="full warn" data-act='"clear"'>군령 거두기<small>${orderText(cur)}</small></button>`;
    h += `<button type="button" class="full" data-act='"close"'>닫기</button></div>`;
    P.innerHTML = h;
    P.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = () => {
        const a = JSON.parse(b.dataset.act);
        if (a !== 'close') { draft = draft.filter((o) => o.prov !== i); if (a !== 'clear') draft.push(a); }
        sel = null; render();
      };
    });
  }
  $('map').addEventListener('click', (e) => {
    const b = e.target.closest('.prov'); if (!b || !g || g.phase !== 'plan' || anim) return;
    const i = +b.dataset.i; sel = sel === i ? null : i; render();
    $('panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // ---------- 펼치기 ----------
  function evText(e) {
    const n = (i) => esc(g.names[i]);
    switch (e.type) {
      case 'slot': return [`▶ ${KN[e.kind]}`, 'slot'];
      case 'tax': return [`${n(e.prov)} 징세 — 금 +${e.gold}`, ''];
      case 'recruit': return [`${n(e.prov)} 징병 — 병력 +${e.n}`, ''];
      case 'march': return [`${n(e.prov)} → ${n(e.to)} 병력 ${e.n}명 이동`, ''];
      case 'build': return [`${n(e.prov)} ${D.LINES[e.line].icon}${D.LINES[e.line].steps[e.lv - 1]} 완성 (금 ${e.cost})${e.craft ? ' · 장인 명품 +1점' : ''}`, 'good'];
      case 'cancel': return [`${n(e.prov)} 개발 취소 — 금이 모자람(필요 ${e.need})`, 'bad'];
      case 'raid': {
        const who = e.wako ? '왜구' : g.clanName(e.clan);
        const tower = `탑에서 적 ${e.A} 대 우리 ${e.D}+방어 ${e.bonus}`;
        return e.hold ? [`${who} ${e.S}명이 ${n(e.prov)}에 침공 → 막아 냄! (${tower})`, 'good']
          : [`${who} ${e.S}명이 ${n(e.prov)}에 침공 → 뚫림 (${tower})${e.fell ? ` · ${D.LINES[e.fell].name} 한 단계 무너짐` : ''}${e.plunder ? ` · 금 −${e.plunder}` : ''}`, 'bad'];
      }
      case 'income': return [`💰 시장 수입 금 +${e.gold}`, 'good'];
      case 'upkeep': return [`해 끝 군량 금 −${e.gold}${e.cut ? ` · 군량이 모자라 병력 ${e.cut}명 흩어짐` : ''}`, e.cut ? 'bad' : ''];
      default: return null;
    }
  }
  function runSeason() {
    g.plan(draft.map((o) => ({ ...o })));
    const ev = g.resolve();
    draft = []; sel = null;
    lastHits = ev.filter((e) => e.type === 'raid' && !e.hold).map((e) => e.prov);
    const lines = ev.map(evText).filter(Boolean);
    const P = $('panel');
    P.innerHTML = '<h3>펼치기</h3><ul class="log" id="runlog"></ul>';
    anim = { k: 0 };
    const step = () => {
      if (anim.k >= lines.length) {
        anim = null;
        const fin = g.phase === 'done';
        P.insertAdjacentHTML('beforeend', `<button type="button" class="hot wide" id="next-btn">${fin ? '결산 보기' : '다음 계절로'}</button>`);
        $('next-btn').onclick = () => { lastHits = []; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
        return;
      }
      const [t, c] = lines[anim.k++];
      $('runlog').insertAdjacentHTML('beforeend', `<li class="${c}">${t}</li>`);
      setTimeout(step, c === 'slot' ? 220 : 380);
    };
    // 지도는 펼친 뒤 상태로(무너진 구니가 번쩍)
    const keep = anim; anim = null; render(); anim = keep;
    P.innerHTML = '<h3>펼치기</h3><ul class="log" id="runlog"></ul>';
    P.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    step();
  }

  function endPanel(P) {
    const s = g.result;
    P.innerHTML = `<div class="verdict ${s.clear ? 'win' : 'lose'}">${s.clear ? '🏯 영지 번영 — 클리어!' : '목표에 못 미쳤어요'}</div>` +
      `<table class="sc-tab">` +
      `<tr><td>구니 개발 단계 (1/3/7점)</td><td>${s.dev}</td></tr>` +
      `<tr><td>줄기 가짓수 ${s.kinds}가지</td><td>${s.variety}</td></tr>` +
      `<tr><td>모든 구니 개발</td><td>${s.allDev}</td></tr>` +
      `<tr><td>명품(장인 패로 지은 개발)</td><td>${s.craft}</td></tr>` +
      `<tr><td>철벽·선봉 (뚫린 침공 ${g.lost}번, 막아 냄 ${g.repels}번)</td><td>${s.repel}</td></tr>` +
      `<tr><td>남은 금 ${g.gold}</td><td>${s.gold}</td></tr>` +
      `<tr class="tot"><td>합계 / 목표 ${g.target}</td><td>${s.total}</td></tr></table>` +
      `<div class="rowbtns"><button type="button" class="hot wide" id="again">다시 하기</button><a class="wide" href="./" style="text-decoration:none;color:inherit">쇼군으로</a></div>`;
    $('again').onclick = () => { $('board').hidden = true; $('start').hidden = false; g = null; };
  }
})();
