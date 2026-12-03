/* Triad 화면: 사람(좌석 0) vs AI(좌석 1), 또는 한 기기에서 두 사람이 번갈아(상대=human). 엔진 TriadEngine, 성향 TriadAI, 적응형 TriadAdaptive. */
(function () {
  'use strict';
  const { TriadGame } = TriadEngine;
  const $ = (id) => document.getElementById(id);

  const OPPONENTS = {
    random: { name: '무작위 상대', desc: '아무렇게나 나눕니다. 가장 쉬워요.' },
    rush: { name: '공격형 상대', desc: '매 라운드 거의 전부 공격에 씁니다. 방어하면 튕김으로 이기기 쉬워요.' },
    boom: { name: '성장형 상대', desc: '처음 4라운드는 전부 투자하고, 그 뒤엔 전부 공격합니다. 초반에 몰아붙이면 약해요.' },
    turtle: { name: '철벽형 상대', desc: '방어를 두껍게 하고 조금만 공격합니다. 투자를 쌓아 나중에 뚫어 보세요.' },
    reader: { name: '읽는 상대', desc: '내 직전 라운드 배분을 보고 반대로 대응합니다. 버릇을 들키지 마세요.' },
    adaptive: { name: '적응형 고수', desc: '내 버릇이 반복된다고 예측하고 2수 앞을 계산합니다. 가장 어려워요.' },
    human: { name: '플레이어 2', label: '👥 사람과 번갈아 두기 (한 기기)', desc: '한 기기에서 두 사람이 차례로 정해요. 정하는 동안 다른 사람은 화면을 보지 마세요. 차례마다 화면을 가리는 안내가 나와요.' },
  };
  const EVENTS = {
    none: '', windfall: '💰 풍년 — 이번 라운드 양쪽 자원 +1', tax: '🧾 세금 — 이번 라운드 양쪽 자원 −1',
    noreflect: '🛡️ 튕김 없음 — 이번 라운드는 막혀도 반사 피해가 없어요', wall: '🧱 성벽 — 이번 라운드 양쪽 방어 +2',
  };

  let infoMode = 'coarse'; // 공개 기록 방식(기본 coarse): full(배분 숫자 전부) | coarse(공격/방어/투자 위주 태그만)
  let game = null, oppId = 'rush', eventsOn = false, draft = { a: 0, d: 0, i: 0 }, phase = 'alloc'; // phase: alloc | handoff(가림막) | reveal
  let curSeat = 0, pending = [null, null]; // 두 사람 모드에서 지금 정하는 좌석, 먼저 정한 배분
  let oppOverride = null; // 튜토리얼용: { name, choose(game) → {a,d,i} }
  const hot = () => oppId === 'human' && !oppOverride; // 두 사람이 한 기기에서 번갈아 두는 모드
  const nameOf = (seat) => (hot() ? `플레이어 ${seat + 1}` : seat === 0 ? '나' : oppLabel());

  const total = () => draft.a + draft.d + draft.i;
  const E = () => game.effectiveIncome(curSeat);
  // 소리: TriadAudio가 없어도(로딩 실패 등) 게임은 그대로 동작한다
  const sfx = (name, delay) => { try { if (window.TriadAudio) window.TriadAudio.play(name, delay || 0); } catch (e) { /* 무시 */ } };
  const fmt = (al) => `${al.a}/${al.d}/${al.i}`;
  // 태그: 가장 큰 칸(들). 세 칸이 같으면 '균형'
  function tagOf(al) {
    const m = Math.max(al.a, al.d, al.i), names = [];
    if (al.a === m) names.push('공격'); if (al.d === m) names.push('방어'); if (al.i === m) names.push('투자');
    return names.length === 3 ? '균형' : names.join('·') + ' 위주';
  }
  const oppCell = (al) => (infoMode === 'coarse' ? `<span class="tag">${tagOf(al)}</span>` : fmt(al));

  function newGame() {
    game = new TriadGame({ seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, events: eventsOn });
    draft = { a: 0, d: 0, i: 0 }; curSeat = 0; pending = [null, null];
    phase = hot() ? 'handoff' : 'alloc';
    $('end-modal').hidden = true;
    render();
  }

  function oppLabel() { return oppOverride ? oppOverride.name : OPPONENTS[oppId].name; }

  function opponentAlloc() {
    if (oppOverride) return oppOverride.choose(game);
    if (oppId === 'adaptive') return TriadAdaptive.choose(game, 1, Math.random, { info: infoMode });
    return TriadAI.chooseAllocation(game, 1, oppId, Math.random, { noise: 0.1 });
  }

  function hpClass(hp, max) { const r = hp / max; return r > 0.5 ? '' : r > 0.25 ? 'mid' : 'low'; }
  function dots(carry, cost) { let s = ''; for (let k = 0; k < cost; k++) s += `<i class="${k < carry ? 'on' : ''}"></i>`; return s + ` <small>${carry}/${cost}</small>`; }

  function render() {
    const o = game.opts, [me, op] = game.players;
    const maxHp = o.hp;
    for (const [id, p] of [['me', me], ['opp', op]]) {
      const bar = $(`hp-${id}-bar`);
      bar.style.width = `${Math.max(0, p.hp) / maxHp * 100}%`;
      bar.className = `fill ${hpClass(p.hp, maxHp)}`;
      $(`hp-${id}`).textContent = `${p.hp} / ${maxHp}`;
      $(`inc-${id}`).textContent = p.income;
      $(`carry-${id}`).innerHTML = dots(p.carry, o.investCost);
    }
    const h = hot();
    $('me-name').textContent = nameOf(0);
    $('opp-name').textContent = nameOf(1);
    $('r-me-name').textContent = nameOf(0);
    $('r-opp-name').textContent = nameOf(1);
    $('h-me').textContent = h ? 'P1 (공/방/투)' : '나 (공/방/투)'; $('h-opp').textContent = h ? 'P2 (공/방/투)' : '상대 (공/방/투)';
    $('h-me-dmg').textContent = h ? 'P1 피해' : '나 피해'; $('h-opp-dmg').textContent = h ? 'P2 피해' : '상대 피해';
    $('info-desc').textContent = infoDescText();
    $('opp-desc').textContent = oppOverride ? '연습 상대: 튜토리얼이 정해 둔 대로만 배분합니다.' : OPPONENTS[oppId].desc;
    const shownRound = (game.isOver || phase === 'reveal') ? game.history.length : game.round;
    $('round-label').textContent = `라운드 ${shownRound} / ${o.rounds}`;

    const ev = game.event;
    const banner = $('event-banner');
    banner.hidden = !(eventsOn && ev !== 'none' && !game.isOver && (phase === 'alloc' || phase === 'handoff'));
    banner.textContent = EVENTS[ev] || '';

    $('panel-alloc').hidden = phase !== 'alloc' || game.isOver;
    $('panel-handoff').hidden = phase !== 'handoff' || game.isOver;
    $('panel-reveal').hidden = phase !== 'reveal';
    if (phase === 'handoff' && !game.isOver) {
      const first = curSeat === 0;
      $('handoff-title').textContent = first ? '플레이어 1 차례예요' : '플레이어 2에게 기기를 넘기세요';
      $('handoff-text').textContent = first
        ? '플레이어 2는 화면을 보지 마세요. 플레이어 1이 준비되면 아래 버튼을 눌러 자원을 나눠 놓으세요.'
        : '플레이어 1은 정했어요. 플레이어 1은 화면을 보지 마세요. 플레이어 2가 준비되면 아래 버튼을 누르세요.';
      $('handoff-go').textContent = first ? '나는 플레이어 1입니다 — 시작' : '나는 플레이어 2입니다 — 시작';
      for (const k of ['a', 'd', 'i']) $(`v-${k}`).textContent = '0'; // 이전 사람의 숫자가 화면에 남지 않게
    }
    if (phase === 'alloc') {
      $('alloc-who').textContent = h ? `${nameOf(curSeat)} · ` : '';
      $('alloc-secret').textContent = h ? '(다른 사람은 화면을 보지 마세요)' : '(상대에게는 안 보여요)';
    }
    if (phase === 'alloc' && !game.isOver) {
      const e = E(), rem = e - total();
      $('E').textContent = e; $('E-josa').textContent = /[2459]$/.test(String(e)) ? '를' : '을'; $('remain').textContent = rem;
      for (const k of ['a', 'd', 'i']) {
        $(`v-${k}`).textContent = draft[k];
        document.querySelector(`[data-k="${k}"][data-d="1"]`).disabled = rem <= 0;
        document.querySelector(`[data-k="${k}"][data-d="-1"]`).disabled = draft[k] <= 0;
      }
      $('commit').disabled = rem !== 0;
    }
    renderHistory();
  }

  function renderHistory() {
    const tb = document.querySelector('#history tbody');
    if (!game.history.length) { tb.innerHTML = '<tr><td class="empty" colspan="6">아직 기록이 없어요.</td></tr>'; return; }
    const evIcon = { none: '·', windfall: '💰', tax: '🧾', noreflect: '🛡️', wall: '🧱' };
    const both = hot(); // 두 사람 모드: 양쪽 모두 같은 방식(숫자/태그)으로 보여 준다
    tb.innerHTML = game.history.slice().reverse().map((h) => `<tr><td>${h.round}</td><td>${evIcon[h.event]}</td><td>${both ? oppCell(h.allocs[0]) : fmt(h.allocs[0])}</td><td>${oppCell(h.allocs[1])}</td><td class="${h.damage[0] > h.damage[1] ? 'lose' : ''}">${h.damage[0]}</td><td class="${h.damage[1] > h.damage[0] ? 'lose' : ''}">${h.damage[1]}</td></tr>`).join('');
  }

  function bump(k, d) {
    if (phase !== 'alloc') return;
    sfx('tick');
    const next = draft[k] + d;
    if (next < 0 || total() + d > E()) return;
    draft[k] = next; render();
  }
  function preset(kind) {
    if (phase !== 'alloc') return;
    sfx('tick');
    const e = E();
    if (kind === 'clear') draft = { a: 0, d: 0, i: 0 };
    else if (kind === 'even') { const a = Math.round(e / 3), d = Math.min(e - a, Math.round(e / 3)); draft = { a, d, i: e - a - d }; }
    else draft = { a: 0, d: 0, i: 0, [kind]: e };
    render();
  }

  function commit() {
    if (phase !== 'alloc' || total() !== E()) return;
    sfx('commit');
    if (hot()) {
      pending[curSeat] = { ...draft };
      if (curSeat === 0) { curSeat = 1; draft = { a: 0, d: 0, i: 0 }; phase = 'handoff'; render(); return; }
      const [m, t] = pending, evHot = game.event;
      const resHot = game.playRound([m, t]);
      if (!resHot.success) { alert('배분이 올바르지 않아요: ' + resHot.error); return; }
      curSeat = 0; pending = [null, null]; draft = { a: 0, d: 0, i: 0 };
      showReveal(m, t, resHot, evHot);
      return;
    }
    const mine = { ...draft };
    const theirs = opponentAlloc();
    const eventBefore = game.event;
    const res = game.playRound([mine, theirs]);
    if (!res.success) { alert('배분이 올바르지 않아요: ' + res.error); return; }
    showReveal(mine, theirs, res, eventBefore);
  }

  // 탱크 연출: 공격한 쪽은 포격, 피해를 입은 쪽은 폭발, 공격을 완전히 막았으면 장갑 번쩍임.
  // 순수 화면 효과이며 엔진 결과를 읽기만 한다.
  function playBattleFx(mine, theirs, res) {
    const sides = [['me', mine, theirs, res.damage[0]], ['opp', theirs, mine, res.damage[1]]];
    const els = sides.map(([id]) => document.querySelector(`.side.${id}`));
    els.forEach((el) => el && el.classList.remove('firing', 'hit', 'blocked'));
    void document.body.offsetWidth; // 같은 클래스를 다시 붙여도 애니메이션이 처음부터 돈다
    sides.forEach(([id, own, other, taken], i) => {
      const el = els[i]; if (!el) return;
      if (own.a > 0) { el.classList.add('firing'); }
      if (taken > 0) el.classList.add('hit');
      else if (other.a > 0 && own.d > 0) el.classList.add('blocked');
    });
    clearTimeout(playBattleFx.t);
    playBattleFx.t = setTimeout(() => els.forEach((el) => el && el.classList.remove('firing', 'hit', 'blocked')), 1000);
  }

  // 연출(playBattleFx)과 같은 규칙으로 소리를 낸다: 포격 → 피격/막힘 → 투자 → 라운드 승패
  function playBattleSound(mine, theirs, res) {
    if (mine.a > 0) sfx('fire', 0.05);
    if (theirs.a > 0) sfx('fire', 0.14);
    const takenMe = res.damage[0], takenOpp = res.damage[1];
    if (takenOpp > 0) sfx('hit', 0.32);
    if (takenMe > 0) sfx('hit', 0.38);
    if (takenMe === 0 && theirs.a > 0 && mine.d > 0) sfx('block', 0.3);
    if (takenOpp === 0 && mine.a > 0 && theirs.d > 0) sfx('block', 0.34);
    if (res.gain[0] > 0 || (hot() && res.gain[1] > 0)) sfx('invest', 0.6);
    if (hot()) return; // 두 사람 모드에서는 누구 시점의 승/패 소리도 내지 않는다
    if (takenMe < takenOpp) sfx('roundWin', 0.85); else if (takenMe > takenOpp) sfx('roundLose', 0.85);
  }

  function showReveal(mine, theirs, res, ev) {
    phase = 'reveal';
    playBattleFx(mine, theirs, res);
    playBattleSound(mine, theirs, res);
    const coarse = infoMode === 'coarse' && !hot(); // 두 사람 모드는 공개 순간에 두 사람 모두 정확한 숫자를 본다
    for (const k of ['a', 'd', 'i']) { $(`r-me-${k}`).textContent = mine[k]; $(`r-opp-${k}`).textContent = coarse ? '?' : theirs[k]; }
    $('r-me-dmg').textContent = res.damage[0]; $('r-opp-dmg').textContent = res.damage[1];
    const wall = ev === 'wall' ? 2 : 0, rate = ev === 'noreflect' ? 0 : game.opts.reflect;
    const lines = [];
    const explain = (atkName, defName, atk, def) => {
      if (atk === 0) return `<b>${atkName}</b>${/1$/.test(atkName) ? '은' : /2$/.test(atkName) ? '는' : '은(는)'} 이번 라운드에 공격하지 않았어요.`;
      const blocked = Math.min(atk, def + wall), pass = Math.max(0, atk - (def + wall));
      const bounce = Math.floor(blocked * rate);
      return `<b>${atkName}</b>의 공격 <b>${atk}</b> → <b>${defName}</b>의 방어 <b>${def + wall}</b>${wall ? ' (성벽 +2 포함)' : ''}: 막히지 않은 피해 <b>${pass}</b>, 막힌 <b>${blocked}</b> 중 <b>${bounce}</b>이(가) ${atkName}에게 튕겨 돌아와요.`;
    };
    const n0 = nameOf(0), n1 = nameOf(1);
    lines.push(explain(n0, n1, mine.a, theirs.d));
    lines.push(explain(n1, n0, theirs.a, mine.d));
    const gain = res.gain;
    if (gain[0] || gain[1]) lines.push(`투자 결과: ${n0} 자원 ${gain[0] ? '+' + gain[0] : '변화 없음'}, ${n1} ${gain[1] ? '+' + gain[1] : '변화 없음'}.`);
    if (coarse) {
      const g2 = res.gain;
      lines.length = 0;
      lines.push(`공개 정보: 상대는 이번 라운드 <b>${tagOf(theirs)}</b>였어요. (정확한 숫자는 비공개 — 태그만 공개 기록에 남아요)`);
      lines.push(`내가 입은 피해 <b>${res.damage[0]}</b>, 상대가 입은 피해 <b>${res.damage[1]}</b>.`);
      if (g2[0]) lines.push(`내 투자로 자원이 <b>+${g2[0]}</b> 늘었어요.`);
    }
    $('reveal-text').innerHTML = lines.join('<br>');
    const dm = res.damage[0], dt = res.damage[1];
    $('reveal-title').textContent = hot()
      ? (dm < dt ? '이번 라운드는 플레이어 1이 앞섰어요' : dm > dt ? '이번 라운드는 플레이어 2가 앞섰어요' : '이번 라운드는 비겼어요')
      : (dm < dt ? '이번 라운드는 내가 앞섰어요' : dm > dt ? '이번 라운드는 내가 밀렸어요' : '이번 라운드는 비겼어요');
    $('next').textContent = res.over ? '결과 보기' : '다음 라운드';
    render();
  }

  function next() {
    if (game.isOver) { showEnd(); return; }
    draft = { a: 0, d: 0, i: 0 }; curSeat = 0; pending = [null, null];
    phase = hot() ? 'handoff' : 'alloc'; render();
  }

  function showEnd() {
    phase = 'alloc';
    const [me, op] = game.players, w = game.winner;
    $('end-title').textContent = hot() ? (w === null ? '무승부' : `🏆 플레이어 ${w + 1} 승리!`) : (w === 0 ? '🏆 승리!' : w === 1 ? '패배…' : '무승부');
    sfx(hot() ? (w === null ? 'draw' : 'win') : (w === 0 ? 'win' : w === 1 ? 'lose' : 'draw'), 0.2);
    const why = (me.hp <= 0 || op.hp <= 0) ? (hot() ? (op.hp <= 0 && me.hp > 0 ? '플레이어 2의 체력이 먼저 0이 되었어요.' : me.hp <= 0 && op.hp > 0 ? '플레이어 1의 체력이 먼저 0이 되었어요.' : '두 체력이 동시에 0 이하가 되었어요.') : (op.hp <= 0 && me.hp > 0 ? '상대의 체력을 먼저 0으로 만들었어요.' : me.hp <= 0 && op.hp > 0 ? '내 체력이 먼저 0이 되었어요.' : '두 체력이 동시에 0 이하가 되었어요.')) : '라운드가 모두 끝났어요.';
    $('end-detail').textContent = `${why} 최종 체력 ${nameOf(0)} ${me.hp} : ${nameOf(1)} ${op.hp}, 자원 ${me.income} : ${op.income}.`;
    $('end-modal').hidden = false;
    render();
  }

  // ---- 이벤트 연결 ----
  const sel = $('opp-select');
  sel.innerHTML = Object.entries(OPPONENTS).map(([id, o]) => `<option value="${id}">${o.label || o.name}</option>`).join('');
  sel.value = oppId;
  sel.addEventListener('change', () => { oppId = sel.value; newGame(); });
  $('events-check').addEventListener('change', (e) => { eventsOn = e.target.checked; newGame(); });
  $('hint-check').addEventListener('change', (e) => { $('hint').hidden = !e.target.checked; });
  const infoSel = $('info-select');
  function infoDescText() {
    if (hot()) return '공개 기록 표에만 적용돼요. 공개되는 순간에는 두 사람 모두 정확한 숫자를 봐요.';
    return infoMode === 'coarse'
      ? '상대의 지난 배분을 “공격/방어/투자 위주” 태그로만 알려 줘요. 숫자를 외울 필요 없이 버릇을 읽을 수 있고, 계획을 섞는 플레이가 읽히는 플레이를 견제해요.'
      : '상대의 지난 배분을 숫자(공격/방어/투자)로 전부 알려 줘요.';
  }
  function setInfoMode(m) {
    infoMode = m === 'coarse' ? 'coarse' : 'full';
    infoSel.value = infoMode;
    if (game) render(); else $('info-desc').textContent = infoDescText();
  }
  infoSel.addEventListener('change', () => setInfoMode(infoSel.value));
  document.querySelectorAll('.stepper button').forEach((b) => b.addEventListener('click', () => bump(b.dataset.k, Number(b.dataset.d))));
  document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => preset(b.dataset.p)));
  $('handoff-go').addEventListener('click', () => { if (phase !== 'handoff') return; sfx('tick'); phase = 'alloc'; render(); });
  $('commit').addEventListener('click', commit);
  $('next').addEventListener('click', next);
  $('new-btn').addEventListener('click', newGame);
  $('end-new').addEventListener('click', newGame);
  $('end-close').addEventListener('click', () => { $('end-modal').hidden = true; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('rules-modal').hidden = true; $('end-modal').hidden = true; } });

  // 튜토리얼이 쓰는 연결 지점
  window.TriadUI = {
    getGame: () => game,
    getPhase: () => phase,
    newGame,
    render,
    next: () => { if (phase === 'reveal') next(); },
    setOpponentOverride: (o) => { oppOverride = o; },
    startPractice: (g) => { game = g; draft = { a: 0, d: 0, i: 0 }; curSeat = 0; pending = [null, null]; phase = 'alloc'; $('end-modal').hidden = true; $('rules-modal').hidden = true; render(); },
    getInfoMode: () => infoMode,
    setInfoMode,
    setHint: (on) => { $('hint-check').checked = on; $('hint').hidden = !on; },
  };

  // 소리 켜기/끄기 버튼
  const sfxBtn = $('sfx-btn'), musicBtn = $('music-btn');
  function paintSound() {
    if (!window.TriadAudio) { sfxBtn.hidden = musicBtn.hidden = true; return; }
    const sOn = window.TriadAudio.isSfxOn(), mOn = window.TriadAudio.isMusicOn();
    sfxBtn.textContent = sOn ? '🔊 효과음' : '🔇 효과음 끔'; sfxBtn.setAttribute('aria-pressed', String(sOn));
    musicBtn.textContent = mOn ? '🎵 음악' : '🎵 음악 끔'; musicBtn.setAttribute('aria-pressed', String(mOn));
  }
  sfxBtn.addEventListener('click', () => { window.TriadAudio.toggleSfx(); paintSound(); });
  musicBtn.addEventListener('click', () => { window.TriadAudio.toggleMusic(); paintSound(); });
  paintSound();

  setInfoMode('coarse');
  newGame();
}());
