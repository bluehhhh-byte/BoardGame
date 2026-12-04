/**
 * 전략 연구소 화면(아줄·장미전쟁 공용).
 *  - 연구 결과: Node로 미리 학습해 둔 결과(strategy-lab/results/<game>/<변형>.json)를 보여 준다.
 *  - 직접 학습: 브라우저 워커에서 자기대국 학습을 돌리고, 결과 AI와 바로 대국할 수 있다.
 * 사용: StrategyLabUI.create({ game, gameName, variantDefs, getVariants, onPlayWith, extraTabs })
 *  - extraTabs(선택): 게임별 추가 탭 [{ id, label, onShow(pane) }] — 탭을 열 때마다 onShow가 불린다.
 */
(function () {
  'use strict';
  const V = '20261204-sl2';
  const PRESETS = {
    azul: { short: { gens: 8, pop: 12, seeds: 30, holdout: 300, label: '짧게', eta: '약 10초' }, mid: { gens: 15, pop: 16, seeds: 60, holdout: 600, label: '보통', eta: '약 40초' }, long: { gens: 30, pop: 20, seeds: 150, holdout: 1500, label: '길게', eta: '3~5분' } },
    rose: { short: { gens: 6, pop: 8, seeds: 8, holdout: 100, label: '짧게', eta: '약 15초' }, mid: { gens: 10, pop: 10, seeds: 14, holdout: 200, label: '보통', eta: '약 1분' }, long: { gens: 15, pop: 16, seeds: 24, holdout: 400, label: '길게', eta: '3~5분' } },
  };
  const VERDICT = {
    improved: ['기본 AI보다 강함', 'good'], 'slightly-better': ['기본 AI보다 조금 강함', 'ok'],
    inconclusive: ['판정 보류', 'meh'], worse: ['학습 실패', 'bad'],
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const keyOf = (v) => { const k = Object.keys(v).filter((x) => v[x]).sort(); return k.length ? k.join('+') : 'base'; };
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 실패 무시 */ } },
  };

  function sparkline(hist, w, h) {
    if (!hist.length) return '';
    const xs = (i) => (hist.length === 1 ? w / 2 : (i / (hist.length - 1)) * (w - 8) + 4);
    const lo = Math.min(0.4, ...hist.map((p) => p.meanFit)), hi = Math.max(0.6, ...hist.map((p) => p.best));
    const ys = (v) => h - 4 - ((v - lo) / (hi - lo)) * (h - 8);
    const line = (k) => hist.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(p[k]).toFixed(1)}`).join('');
    return `<svg class="sl-spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="세대별 승률 변화">
      <line x1="0" x2="${w}" y1="${ys(0.5)}" y2="${ys(0.5)}" class="sl-mid"/>
      <path d="${line('meanFit')}" class="sl-mean"/><path d="${line('best')}" class="sl-best"/></svg>
      <div class="sl-legend"><span class="b">— 세대 최고</span><span class="m">— 세대 평균</span><span>점선 = 50%</span></div>`;
  }

  function resultHtml(r, variantText) {
    const h = r.holdout, [vt, vc] = VERDICT[h.verdict] || ['?', 'meh'];
    const pct = (x) => (x * 100).toFixed(1) + '%';
    const rows = Object.keys(r.learned).filter((k) => r.params.trained.includes(k))
      .map((k) => `<tr><td>${esc(k)}</td><td>${r.baseline[k]}</td><td><b>${r.learned[k]}</b></td></tr>`).join('');
    return `<div class="sl-verdict ${vc}"><b>${vt}</b><span>학습 AI 승률 ${pct(h.winRate)} · 95% 구간 ${pct(h.ci95[0])}–${pct(h.ci95[1])} · ${h.games}판</span></div>
      <div class="sl-bar" aria-hidden="true"><i style="left:${h.ci95[0] * 100}%;width:${(h.ci95[1] - h.ci95[0]) * 100}%"></i><b style="left:${h.winRate * 100}%"></b><u></u></div>
      <h4>이기는 전략</h4>
      <ul class="sl-ins">${r.insights.slice(1).map((s) => `<li>${esc(s)}</li>`).join('') || '<li>뚜렷한 차이를 찾지 못했어요.</li>'}</ul>
      <h4>학습 과정</h4>${sparkline(r.history, 300, 70)}
      <details class="sl-w"><summary>가중치 자세히 (기본 → 학습)</summary><table>${rows}</table>
      <p class="sl-note">${esc(r.algorithm)} · ${r.params.gens}세대 × 후보 ${r.params.pop} × 시드 ${r.params.seedsPerGen}(좌석 교환) · 규칙: ${esc(variantText)}.
      "이긴 쪽/진 쪽" 문장은 상관관계예요. 승률 구간이 50%를 포함하면 기본 AI와 차이를 말할 수 없어요.</p></details>`;
  }

  function create(cfg) {
    const presets = cfg.presets || PRESETS[cfg.game] || { short: { gens: 6, pop: 8, seeds: 12, holdout: 150, label: '짧게', eta: '약 15초' }, mid: { gens: 12, pop: 12, seeds: 24, holdout: 300, label: '보통', eta: '약 1분' }, long: { gens: 20, pop: 16, seeds: 50, holdout: 600, label: '길게', eta: '3~5분' } };
    let worker = null, mode = 'mid';
    const modal = document.createElement('div');
    modal.className = 'modal sl-modal'; modal.hidden = true;
    modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-label', '전략 연구소');
    modal.innerHTML = `<div class="card sl-card">
      <div class="sl-head"><h2>🧠 전략 연구소</h2><button type="button" class="sl-x" aria-label="닫기">✕</button></div>
      <p class="sl-rule" data-k="rule"></p>
      <div class="sl-tabs" role="tablist"><button type="button" role="tab" data-t="res" class="on">연구 결과</button><button type="button" role="tab" data-t="train">직접 학습</button></div>
      <div class="sl-pane" data-p="res"></div>
      <div class="sl-pane" data-p="train" hidden>
        <p class="sl-lead">AI 두 무리가 수백~수천 판을 서로 두면서, 이긴 쪽의 판단 기준을 물려받아 조금씩 바꿔 가요(교차 엔트로피 방법). 끝나면 학습에 쓰지 않은 판으로 기본 AI와 겨뤄 정말 강해졌는지 확인해요.</p>
        <div class="sl-seg" data-k="len"></div>
        <button type="button" class="sl-go" data-k="go">학습 시작</button>
        <div class="sl-prog" data-k="prog" hidden><div class="sl-pbar"><i></i></div><p data-k="ptext"></p><div data-k="pspark"></div><button type="button" class="sl-stop" data-k="stop">중지</button></div>
        <div data-k="tres"></div>
      </div></div>`;
    document.body.appendChild(modal);
    const q = (s) => modal.querySelector(s);
    const extra = cfg.extraTabs || [];
    if (extra.length) {
      const tabs = q('.sl-tabs');
      tabs.style.gridTemplateColumns = `repeat(${2 + extra.length}, 1fr)`;
      extra.forEach((t) => {
        const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.t = 'x-' + t.id; b.textContent = t.label;
        tabs.appendChild(b);
        const pane = document.createElement('div'); pane.className = 'sl-pane'; pane.dataset.p = 'x-' + t.id; pane.hidden = true;
        q('.sl-card').appendChild(pane);
      });
    }
    const variantText = () => {
      const v = cfg.getVariants();
      const on = cfg.variantDefs.filter((d) => v[d.key]).map((d) => d.name);
      return on.length ? on.join(' + ') : '기본 규칙';
    };
    const close = () => { modal.hidden = true; };
    q('.sl-x').addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelectorAll('.sl-tabs button').forEach((b) => b.addEventListener('click', () => {
      modal.querySelectorAll('.sl-tabs button').forEach((x) => x.classList.toggle('on', x === b));
      modal.querySelectorAll('.sl-pane').forEach((p) => { p.hidden = p.dataset.p !== b.dataset.t; });
      const t = extra.find((x) => 'x-' + x.id === b.dataset.t);
      if (t && t.onShow) t.onShow(q(`[data-p="x-${t.id}"]`));
    }));
    q('[data-k="len"]').innerHTML = Object.entries(presets).map(([k, p]) => `<button type="button" data-m="${k}" class="${k === mode ? 'on' : ''}">${p.label}<small>${p.eta}</small></button>`).join('');
    q('[data-k="len"]').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      mode = b.dataset.m;
      q('[data-k="len"]').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    });

    const cache = {};
    function loadLearned(key) {
      if (cache[key] !== undefined) return Promise.resolve(cache[key]);
      return fetch(`../strategy-lab/results/${cfg.game}/${key}.json?v=${V}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        .then((r) => { cache[key] = r; return r; });
    }
    const myKey = () => `bg-${cfg.game}-mylab-${keyOf(cfg.getVariants())}`;

    function playBtn(weights, label) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'sl-play'; b.textContent = `⚔ 이 AI(${label})와 대국`;
      b.addEventListener('click', () => { close(); cfg.onPlayWith(weights, label); });
      return b;
    }

    async function showRes() {
      const pane = q('[data-p="res"]');
      pane.innerHTML = '<p class="sl-lead">불러오는 중…</p>';
      const r = await loadLearned(keyOf(cfg.getVariants()));
      if (!r) { pane.innerHTML = `<p class="sl-lead">이 규칙 조합(${esc(variantText())})은 아직 연구 결과가 없어요. <b>직접 학습</b>에서 만들어 보세요.</p>`; return; }
      pane.innerHTML = resultHtml(r, variantText());
      pane.appendChild(playBtn(r.learned, '연구소'));
    }
    function showMine() {
      const box = q('[data-k="tres"]');
      const r = store.get(myKey());
      box.innerHTML = '';
      if (!r) return;
      box.innerHTML = `<h4>내가 학습시킨 AI <small>(${new Date(r.createdAt).toLocaleString('ko-KR')})</small></h4>` + resultHtml(r, variantText());
      box.appendChild(playBtn(r.learned, '내 학습'));
    }

    function stop() { if (worker) { worker.terminate(); worker = null; } q('[data-k="prog"]').hidden = true; q('[data-k="go"]').disabled = false; }
    q('[data-k="stop"]').addEventListener('click', stop);
    q('[data-k="go"]').addEventListener('click', () => {
      if (worker) return;
      const p = presets[mode];
      const hist = [];
      q('[data-k="go"]').disabled = true; q('[data-k="prog"]').hidden = false;
      q('[data-k="ptext"]').textContent = '준비 중…'; q('[data-k="pspark"]').innerHTML = ''; q('.sl-pbar i').style.width = '0%';
      worker = new Worker(`../strategy-lab/worker.js?v=${V}`);
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'progress') {
          hist.push({ best: m.best, meanFit: m.meanFit });
          q('.sl-pbar i').style.width = `${(m.gen / m.gens) * 92}%`;
          q('[data-k="ptext"]').textContent = `${m.gen}/${m.gens}세대 · 최고 후보 승률 ${(m.best * 100).toFixed(1)}% · ${m.elapsedSec.toFixed(0)}초` + (m.gen === m.gens ? ' · 검증 대국 중…' : '');
          q('[data-k="pspark"]').innerHTML = sparkline(hist, 300, 60);
        } else if (m.type === 'done') {
          q('.sl-pbar i').style.width = '100%';
          store.set(myKey(), m.result);
          stop(); showMine();
          if (cfg.onTrained) cfg.onTrained(m.result);
        } else if (m.type === 'error') {
          q('[data-k="ptext"]').textContent = '오류: ' + m.message;
          if (worker) { worker.terminate(); worker = null; } q('[data-k="go"]').disabled = false;
        }
      };
      worker.postMessage({ opts: { game: cfg.game, variants: cfg.getVariants(), gens: p.gens, pop: p.pop, seeds: p.seeds, holdout: p.holdout, seed: (Math.random() * 1e6) | 0 } });
    });

    return {
      open() { q('[data-k="rule"]').textContent = '현재 규칙: ' + variantText(); modal.hidden = false; showRes(); showMine(); },
      loadLearned, myResult: () => store.get(myKey()), keyOf,
    };
  }

  /**
   * 설정 창에 "변형 규칙" 토글과 "상대 AI" 선택, 연구소 버튼을 붙인다.
   * 반환: { getVariants(), getWeights() → Promise<weights|null>, aiLabel() }
   */
  function mountSetup(opts) {
    const { container, game, variantDefs } = opts;
    const saveKey = `bg-${game}-setup`;
    const saved = store.get(saveKey) || {};
    let variants = Object.fromEntries(variantDefs.map((d) => [d.key, !!(saved.variants && saved.variants[d.key])]));
    let ai = saved.ai || 'base';
    const wrap = document.createElement('div');
    wrap.innerHTML = (variantDefs.length ? `<p class="vr-title">변형 규칙 <small style="font-weight:500;color:var(--muted)">(끄면 원래 규칙)</small></p>
      <div class="vr-list">${variantDefs.map((d) => `<button type="button" class="vr" data-k="${d.key}" aria-pressed="false"><span class="vr-box"></span><span><b>${esc(d.name)}</b><small>${esc(d.desc)}</small></span></button>`).join('')}</div>` : '') + `
      <p class="vr-title">상대 AI</p>
      <div class="ai-seg"><button type="button" data-a="base">기본</button><button type="button" data-a="lab">🧠 연구소</button><button type="button" data-a="mine">내 학습</button></div>
      <p class="ai-note" aria-live="polite"></p>
      <button type="button" class="lab-launch">🧠 전략 연구소 열기</button>`;
    container.appendChild(wrap);
    const lab = create({ game, gameName: opts.gameName, variantDefs, presets: opts.presets, extraTabs: opts.extraTabs, getVariants: () => ({ ...variants }), onPlayWith: (w, label) => { ai = label === '내 학습' ? 'mine' : 'lab'; sync(); opts.onPlayWith(w, label); }, onTrained: () => sync() });
    const note = wrap.querySelector('.ai-note');
    function sync() {
      wrap.querySelectorAll('.vr').forEach((b) => b.setAttribute('aria-pressed', String(!!variants[b.dataset.k])));
      const mine = lab.myResult();
      wrap.querySelector('[data-a="mine"]').disabled = !mine;
      if (ai === 'mine' && !mine) ai = 'base';
      wrap.querySelectorAll('.ai-seg button').forEach((b) => b.classList.toggle('on', b.dataset.a === ai));
      store.set(saveKey, { variants, ai });
      if (ai === 'base') note.textContent = '사람이 정한 판단 기준으로 두는 AI';
      else if (ai === 'mine') note.textContent = `직접 학습시킨 AI · 기본 AI 상대 승률 ${(mine.holdout.winRate * 100).toFixed(0)}%`;
      else {
        note.textContent = '불러오는 중…';
        lab.loadLearned(keyOf(variants)).then((r) => {
          if (ai !== 'lab') return;
          note.textContent = r ? `수천 판 자기대국으로 학습한 AI · 기본 AI 상대 승률 ${(r.holdout.winRate * 100).toFixed(0)}%` : '이 규칙 조합은 연구 결과가 없어 기본 AI로 둬요';
        });
      }
    }
    if (wrap.querySelector('.vr-list')) wrap.querySelector('.vr-list').addEventListener('click', (e) => {
      const b = e.target.closest('.vr'); if (!b) return;
      variants[b.dataset.k] = !variants[b.dataset.k]; sync();
    });
    wrap.querySelector('.ai-seg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      ai = b.dataset.a; sync();
    });
    wrap.querySelector('.lab-launch').addEventListener('click', () => lab.open());
    sync();
    return {
      getVariants: () => ({ ...variants }),
      getWeights() {
        if (ai === 'mine') { const m = lab.myResult(); return Promise.resolve(m ? m.learned : null); }
        if (ai === 'lab') return lab.loadLearned(keyOf(variants)).then((r) => (r ? r.learned : null));
        return Promise.resolve(null);
      },
      aiLabel: () => ({ base: '기본 AI', lab: '연구소 AI', mine: '내 학습 AI' }[ai]),
      openLab: () => lab.open(),
      refresh: sync,
    };
  }

  window.StrategyLabUI = { create, keyOf, mountSetup };
}());
