/* 쇼군 · 영지 원정 (v7 탑 합전) — 덱빌딩 카드 로그라이크 엔진.
 * 정본: docs/intent/shogun-domain.md (v7). 화면 없이 Node·브라우저 둘 다에서 돈다(UMD 전역 Campaign).
 * 한 판 = 3막 × 12층 갈림길 지도. 전투는 적 장수 + 부대 여러 개와의 합전.
 * 핵심: 모든 공격·방어는 '탑'을 거친다. 카드로 큐브를 탑에 넣고, 차례 끝에 이번에 넣은 수만큼 탑 아래에서 쏟아진다.
 *       안 떨어진 큐브는 탑에 걸려 다음 차례(다음 전투까지도)에 떨어진다 — 원래 쇼군의 안개 탑.
 * 결정론: 판 시드(지도·셔플·보상·적)와 탑 시드(큐브가 어디 끼는지)를 따로 둔다 → 같은 판에서 탑 운만 바꿔 볼 수 있다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Campaign = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ───────── 난수 ─────────
  function rng32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const ri = (r, n) => Math.floor(r() * n);
  const pickOne = (r, arr) => arr[ri(r, arr.length)];
  function shuffle(r, arr) {
    for (let i = arr.length - 1; i > 0; i--) { const j = ri(r, i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  }
  function sampleN(r, arr, n) { return shuffle(r, arr.slice()).slice(0, n); }

  // ───────── 기본 수치 ─────────
  const START_HP = 70, START_GOLD = 99, ENERGY = 3, HAND = 5, HAND_MAX = 10;
  const ACTS = 3, ROWS = 12, LANES = 4;
  const REST_HEAL = 0.3, REMOVE_BASE = 75, REMOVE_STEP = 25;
  const RED_DMG = 3, BLUE_BLOCK = 3;        // 붉은 큐브 1개 피해, 푸른 큐브 1개 방어 (무거운 붉은 큐브는 2배)
  const TOWER_START = 5, GRAY_KEEP = 5, PEEK_BASE = 2;
  const DIFFS = {
    normal: { name: '보통', hp: 1, dmg: 0, actHeal: 1 },
    hard: { name: '강', hp: 1.15, dmg: 1, actHeal: 0.6 },
  };
  // v8 옵션 모드(new Run({ mode: 'v8' })): 지휘·잔당·완승·막별 난도. 끄면 v7과 결과가 같다(tests/shogun-campaign-golden.mjs).
  // 정본: docs/spec/shogun-campaign-v8.md §2·§5. 수치는 측정으로 맞춘다.
  const V8 = { genHp: 0.7, actHp: [0.8, 0.9, 1.0], actDmg: [0, 1, 3], stragglerMax: 2, stragglerHp: 0.5, flawlessGold: 1.5, flawlessCards: 1, lootGold: 0.5, unitDmg: -1, unitHp: 1.15, cmdMul: 1.2, bossHp: 0.75, regionAdd: 2, castleNodes: [1, 0.5], tenshuWinHeal: 3, tenshuHp: 8, kuraGold: 10, kuraRest: 10, shrineUp: 3, lootTurn: 3, longFight: 8, hordeDebuff: 1 }; // unitDmg: 부대 자기 검은 큐브 피해(최소 1) — v8 부대는 '지휘'가 주된 힘
  // 지휘: 무리 안의 부대가 살아 있는 동안 그 무리의 무리장에게 주는 힘. 같은 부대가 둘이면 두 번 쌓인다.
  // 무리(v8): 적 1~3기를 묶은 한 덩어리 — 전투 대상의 단위. HP는 무리 하나로 합치고, 부대원이 먼저 쓰러지고 무리장은 맨 나중에 쓰러진다.
  const COMMANDS = {
    yari: { name: '창벽', icon: '🛡', genBlock: 12, text: '무리 차례마다 방어 +12' },
    tate: { name: '방패', icon: '🪵', redCut: 3, text: '무리가 받는 붉은 큐브 피해 −3 (무거운 −6, 최소 1)' },
    yumi: { name: '엄호 사격', icon: '🏹', genDmg: 3, text: '무리장 검은 큐브 피해 +3' },
    teppo: { name: '일제 사격', icon: '💥', genCubes: 3, text: '무리장 공격에 검은 큐브 +3개' },
    kiba: { name: '돌격', icon: '🐎', genBottom: 1, text: '무리장 검은 큐브 1개가 맨 아래(꼭 떨어짐)' },
    shinobi: { name: '그림자', icon: '🌫', peekCut: 1, text: '내 탑 아래 보이는 수 −1' },
    taiko: { name: '진군 북', icon: '🥁', genRally: 3, text: '2차례마다 무리장 사기 +3' },
    sohei: { name: '독경', icon: '📿', genHeal: 9, text: '무리 차례 끝 HP +9' },
    jutsu: { name: '결계', icon: '🔮', ward: 1, text: '무리에 허점·위축이 걸리지 않음' },
    sanzoku: { name: '약탈', icon: '💰', loot: 1, text: '3차례가 끝날 때 살아 있으면 전투 금 −50%' },
  };
  const CMD_SCALE = { genBlock: 1, redCut: 1, genDmg: 1, genCubes: 1, genHeal: 1, genRally: 1 };
  // ───────── 버릇 학습(적응, v8) ─────────
  // 적이 플레이어 버릇에 맞선다(세지는 게 아니라 맞대응). 정본: docs/spec/shogun-campaign-adapt.md
  // 버릇 기록(habits)은 밖에서 넣는다: new Run({ mode: 'v8', habits }). habits가 없거나 버릇이 없으면 적응 전 v8과 판 단위로 같다(tests/shogun-campaign-v8-golden.mjs).
  // 적응은 따로 된 난수(arng)만 쓰므로 지도·탑·보상 운은 끔과 같다. 보스 전투에는 걸지 않는다(보스는 고정 시험대).
  const ADAPT = {
    on: true, levels: { normal: 0.5, hard: 1.0 }, alpha: 0.3, minRuns: 3, band: 0.2, span: 0.3, decayDays: 10, decay: 0.9,
    base: { mainFirst: 0.55, redShare: 0.61, peekUse: 0.1, scoutRoute: 0.57, longFights: 0.1 }, // smart 봇 평균(2026-12-16 측정, 300판). 탑 보기는 봇이 거의 안 써서(0.01) 사람 몫으로 0.1
    caps: { mainBlock: 6, tateAdd: 0.15, sideCmd: 0.35, sideHp: 0.25, sideBlock: 6, guardOpen: 0.30, guardBlock: 9, tateJoin: 0.35, curseAdd: 0.25, peekCut: 1, scoutHide: 1, longFight: 1 },
  };
  const HABIT_KEYS = ['mainFirst', 'redShare', 'peekUse', 'scoutRoute', 'longFights'];
  const HABIT_NAME = { mainHi: '본진부터 친다', mainLo: '별동대부터 친다', redHi: '🟥만 넣는다', redLo: '🟦만 넣는다', peek: '탑 아래를 읽고 친다', scout: '정찰대로 쉬운 길만 간다', long: '전투를 길게 끈다' };
  const r3 = v => Math.round(v * 1000) / 1000;
  // 판 하나의 신호(sample)를 프로필에 섞는다(지수이동평균). now(ms)를 주면 decayDays 넘게 쉬었을 때 기준선 쪽으로 한 번 되돌린다.
  function mixHabits(prof, sample, now) {
    const out = prof && prof.v === 1 && prof.p ? JSON.parse(JSON.stringify(prof)) : { v: 1, n: 0, p: {}, last: null };
    if (!sample) return out;
    if (now && out.last && now - out.last > ADAPT.decayDays * 864e5) HABIT_KEYS.forEach(k => { if (out.p[k] != null) out.p[k] = r3(ADAPT.base[k] + (out.p[k] - ADAPT.base[k]) * ADAPT.decay); });
    const mix = (o, k, v) => { if (v == null || !isFinite(v)) return; o[k] = r3(o[k] == null ? v : o[k] + ADAPT.alpha * (v - o[k])); };
    HABIT_KEYS.forEach(k => mix(out.p, k, sample[k]));
    if (sample.pack) { out.p.pack = out.p.pack || {}; Object.keys(sample.pack).forEach(k => mix(out.p.pack, k, sample.pack[k])); }
    out.n = (out.n || 0) + 1;
    if (now) out.last = now;
    return out;
  }
  // 프로필 → 이번 판 적의 대응(판 시작에 한 번 정하고 판 도중엔 바뀌지 않음). 대응이 없으면 null
  function adaptFrom(h, level) {
    if (!ADAPT.on || !h || !h.p || (h.n || 0) < ADAPT.minRuns || !(level > 0)) return null;
    const p = h.p, B = ADAPT.base, K = ADAPT.caps, cl = v => Math.max(0, Math.min(1, v));
    const hi = k => (p[k] == null ? 0 : cl((p[k] - B[k] - ADAPT.band) / ADAPT.span) * level);
    const lo = k => (p[k] == null ? 0 : cl((B[k] - p[k] - ADAPT.band) / ADAPT.span) * level);
    const S = { mainHi: hi('mainFirst'), mainLo: lo('mainFirst'), redHi: hi('redShare'), redLo: lo('redShare'), peek: hi('peekUse'), scout: hi('scoutRoute'), long: hi('longFights') };
    const a = {
      level, s: S,
      mainBlock: Math.round(K.mainBlock * S.mainHi), tateAdd: r3(K.tateAdd * S.mainHi),
      sideCmd: r3(K.sideCmd * S.mainLo), sideHp: r3(K.sideHp * S.mainLo), sideBlock: Math.round(K.sideBlock * S.mainLo),
      guardOpen: r3(K.guardOpen * S.redHi), guardBlock: Math.round(K.guardBlock * S.redHi), tateJoin: r3(K.tateJoin * S.redHi), curseAdd: r3(K.curseAdd * S.redLo),
      peekCut: Math.round(K.peekCut * S.peek), scoutHide: Math.round(K.scoutHide * S.scout), longFight: Math.round(K.longFight * S.long),
    };
    const pc = v => Math.round(v * 100) + '%';
    const fx = [];
    const add = (k, parts) => { parts = parts.filter(Boolean); if (parts.length) fx.push({ k, habit: HABIT_NAME[k], text: parts.join(' · ') }); };
    add('mainHi', [a.mainBlock && `본진 시작 방어 +${a.mainBlock}`, a.tateAdd && `본진에 방패병 ${pc(a.tateAdd)}`]);
    add('mainLo', [a.sideBlock && `별동대 시작 방어 +${a.sideBlock}`, a.sideHp && `별동대 HP +${pc(a.sideHp)}`, a.sideCmd && `별동대 지휘 +${pc(a.sideCmd)}`]);
    add('redHi', [a.guardBlock && `무리마다 시작 방어 +${a.guardBlock}`, a.tateJoin && `방패병 합류 ${pc(a.tateJoin)}`, a.guardOpen && `적이 막기로 시작 ${pc(a.guardOpen)}`]);
    add('redLo', [a.curseAdd && `요술사·북잡이 합류 ${pc(a.curseAdd)}`]);
    add('peek', [a.peekCut && `탑 아래 보이는 수 −${a.peekCut}`]);
    add('scout', [a.scoutHide && `정찰에 부대 ${a.scoutHide}기 가려짐`]);
    add('long', [a.longFight && `지구전 ${V8.longFight - a.longFight}차례부터`]);
    if (!fx.length) return null;
    a.fx = fx;
    return a;
  }
  // v8 무리 나누기: 본진 = 장수 + 첫 부대, 나머지 부대는 3기 이하로 고르게 나눈 별동대. 반환: 무리마다 부대 id 배열(본진 몫 먼저)
  function splitHordes(units) {
    const out = [units.slice(0, 1)], rest = units.slice(1);
    const k = Math.ceil(rest.length / 3);
    for (let j = 0; j < k; j++) out.push(rest.slice(Math.floor(rest.length * j / k), Math.floor(rest.length * (j + 1) / k)));
    return out;
  }
  // 별동대 무리장 = 공격이 가장 센 부대(같으면 앞쪽)
  function unitPower(id) { const mv = UNITS[id].moves; return mv.reduce((a, m) => a + (m.cubes || 0) * (m.dmg || 0), 0) / mv.length; }
  // 큐브: r 붉은(공격) · R 무거운 붉은(매복, 2배) · b 푸른(방어) · k 검은(적, u = 부대 번호) · g 회색(흙먼지, 아무 일 없음)
  const CUBE_NAME = { r: '붉은', R: '무거운 붉은', b: '푸른', k: '검은', g: '회색' };

  // ───────── 상태 ─────────
  const STATUS = {
    str: { name: '기세', icon: '🔥', good: true, text: n => `붉은 큐브 피해 +${n}` },
    dex: { name: '굳건', icon: '🪨', good: true, text: n => `푸른 큐브 방어 +${n}` },
    vuln: { name: '허점', icon: '🎯', good: false, text: n => `받는 붉은 큐브 피해 50% 증가 (${n}턴)` },
    weak: { name: '위축', icon: '💧', good: false, text: n => `검은 큐브 피해 -2 (${n}턴)` },
    iron: { name: '철벽', icon: '🏯', good: true, text: () => '차례가 바뀌어도 방어가 사라지지 않음' },
    drum: { name: '진군 북', icon: '🥁', good: true, text: n => `차례 시작마다 붉은 큐브 ${n}개를 탑에 넣음` },
    banner: { name: '대장기', icon: '🎏', good: true, text: n => `차례 시작마다 기세 +${n}` },
    counter: { name: '반격 자세', icon: '🛡', good: true, text: n => `방어로 검은 큐브를 막을 때마다 그 부대에 ${n} 피해` },
    lurk: { name: '잠복 진지', icon: '🌿', good: true, text: n => `차례 끝, 쏟아지기 전에 탑에 남을 내 큐브 1개당 방어 ${n}` },
    rally: { name: '사기', icon: '📣', good: true, text: n => `검은 큐브 피해 +${n}` },
    tenka: { name: '천하포무', icon: '🔫', good: true, text: () => '차례마다 처음 쓰는 공격 카드 비용 0' },
    mtn: { name: '산의 진', icon: '⛰', good: true, text: n => `연계로 산 카드를 쓸 때마다 방어 +${n}` },
    kenshin: { name: '군신의 가호', icon: '⚔', good: true, text: n => `본진(장수의 무리)을 칠 때 붉은 큐브 피해 +${n}` },
    silver: { name: '이와미 은광', icon: '🪙', good: true, text: n => `전투가 끝나면 금 +${n}` },
    oniwrath: { name: '귀신의 분노', icon: '👹', good: true, text: n => `검은 큐브에 맞을 때마다 기세 +1 (전투당 최대 ${n})` },
  };

  // ───────── 카드 ─────────
  // type: atk 공격 / skill 기술 / power 비전 / junk 잡념. tag(묶음): assault 돌격 · guard 수비 · trick 탑술 · ambush 매복
  // 탑 필드: red, blue, heavy(무거운 붉은), at('bottom' 확정 낙하 | 'top' 매복 — 없으면 아무 데나 낌)
  //   shake(이번에 더 쏟음), peek(탑 아래 더 보기), wedge(보이는 적 큐브 → 회색), lift(적 큐브 → 맨 위), convertGray(회색 → 붉은),
  //   traitor(적 큐브 → 붉은), dump(이번에 탑을 전부 쏟음), signal(무거운 붉은 → 맨 아래)
  // 확정 필드: dmg(대상에 바로 피해), dmgAll(모든 적), block, draw, energy, str, dex, vuln, weak, heal, hpLoss, power{id,n}, exhaust
  const CARDS = {
    slash: { name: '베기', type: 'atk', cost: 1, rar: 'start', red: 2, up: { red: 3 } },
    guard: { name: '막기', type: 'skill', cost: 1, rar: 'start', blue: 2, up: { blue: 3 } },
    iai: { name: '일섬', type: 'atk', cost: 1, rar: 'start', dmg: 6, vuln: 1, up: { dmg: 9 } },
    peek: { name: '들여다보기', type: 'skill', cost: 0, rar: 'start', tag: 'trick', peek: 3, draw: 1, up: { peek: 5, draw: 2 } },

    twin: { name: '쌍칼', type: 'atk', cost: 1, rar: 'common', tag: 'assault', red: 3, up: { red: 4 } },
    melee: { name: '난전', type: 'atk', cost: 1, rar: 'common', tag: 'assault', red: 2, draw: 1, up: { red: 3 } },
    kiai: { name: '기합', type: 'atk', cost: 1, rar: 'common', tag: 'assault', red: 1, str: 1, up: { red: 2, str: 1 } },
    volley: { name: '화살비', type: 'atk', cost: 1, rar: 'common', dmgAll: 4, up: { dmgAll: 6 } },
    feint: { name: '허초', type: 'atk', cost: 1, rar: 'common', red: 1, vuln: 2, up: { red: 2, vuln: 3 } },
    wall: { name: '방패벽', type: 'skill', cost: 2, rar: 'common', tag: 'guard', blue: 5, up: { blue: 7 } },
    formation: { name: '굳건 진형', type: 'skill', cost: 1, rar: 'common', tag: 'guard', blue: 2, at: 'bottom', note: '맨 아래에 넣어 이번에 꼭 떨어짐', up: { blue: 3 } },
    palisade: { name: '목책', type: 'skill', cost: 1, rar: 'common', tag: 'guard', block: 6, up: { block: 9 } },
    smoke: { name: '연막', type: 'skill', cost: 1, rar: 'common', weak: 2, blue: 1, up: { weak: 3, blue: 2 } },
    breath: { name: '호흡', type: 'skill', cost: 0, rar: 'common', draw: 2, up: { draw: 3 } },
    shake: { name: '흔들기', type: 'skill', cost: 0, rar: 'common', tag: 'trick', shake: 3, up: { shake: 5 } },
    wedge: { name: '쐐기', type: 'skill', cost: 1, rar: 'common', tag: 'trick', wedge: 2, note: '보이는 검은 큐브를 회색으로', up: { wedge: 3 } },
    ambush: { name: '매복', type: 'atk', cost: 1, rar: 'common', tag: 'ambush', heavy: 2, at: 'top', note: '맨 위에 숨겨 나중에 떨어짐', up: { heavy: 3 } },

    charge: { name: '돌격', type: 'atk', cost: 2, rar: 'uncommon', tag: 'assault', red: 4, at: 'bottom', note: '맨 아래에 넣어 이번에 꼭 떨어짐', up: { red: 5 } },
    warcry: { name: '함성', type: 'skill', cost: 1, rar: 'uncommon', tag: 'assault', str: 2, exhaust: true, up: { str: 3 } },
    drum: { name: '진군 북', type: 'power', cost: 2, rar: 'uncommon', tag: 'assault', power: { id: 'drum', n: 1 }, up: { cost: 1 } },
    ironwall: { name: '철벽', type: 'power', cost: 1, rar: 'uncommon', tag: 'guard', power: { id: 'iron', n: 1 }, up: { cost: 0 } },
    bash: { name: '방패치기', type: 'atk', cost: 1, rar: 'uncommon', tag: 'guard', special: 'bash', note: '내 방어만큼 대상에 바로 피해', up: { cost: 0 } },
    discipline: { name: '수련', type: 'power', cost: 1, rar: 'uncommon', tag: 'guard', power: { id: 'dex', n: 1 }, up: { power: { id: 'dex', n: 2 } } },
    flip: { name: '뒤집기', type: 'skill', cost: 1, rar: 'uncommon', tag: 'trick', lift: 3, note: '탑 아래쪽 검은 큐브를 맨 위로', up: { lift: 5 } },
    scheme: { name: '계략', type: 'skill', cost: 1, rar: 'uncommon', tag: 'trick', convertGray: 3, note: '탑 속 회색 큐브를 붉은 큐브로', up: { convertGray: 5 } },
    hidden: { name: '복병', type: 'atk', cost: 2, rar: 'uncommon', tag: 'ambush', heavy: 4, at: 'top', note: '맨 위에 숨겨 나중에 떨어짐', up: { heavy: 5 } },
    signal: { name: '기습 신호', type: 'skill', cost: 0, rar: 'uncommon', tag: 'ambush', signal: true, note: '탑 속 무거운 붉은 큐브를 모두 맨 아래로', up: { draw: 1 } },
    lurk: { name: '잠복 진지', type: 'power', cost: 1, rar: 'uncommon', tag: 'ambush', power: { id: 'lurk', n: 1 }, up: { power: { id: 'lurk', n: 2 } } },

    cleave: { name: '일도양단', type: 'atk', cost: 3, rar: 'rare', tag: 'assault', dmg: 26, exhaust: true, up: { cost: 2 } },
    banner: { name: '대장기', type: 'power', cost: 2, rar: 'rare', tag: 'assault', power: { id: 'banner', n: 1 }, up: { cost: 1 } },
    counter: { name: '반격 자세', type: 'power', cost: 1, rar: 'rare', tag: 'guard', power: { id: 'counter', n: 3 }, up: { power: { id: 'counter', n: 5 } } },
    dump: { name: '탑 비우기', type: 'skill', cost: 1, rar: 'rare', tag: 'trick', dump: true, exhaust: true, note: '이번 차례 끝에 탑 속 큐브를 모두 쏟음', up: { cost: 0 } },
    traitor: { name: '내통', type: 'skill', cost: 2, rar: 'rare', tag: 'trick', traitor: 2, note: '탑 속 검은 큐브를 내 붉은 큐브로', up: { traitor: 3 } },
    fire: { name: '화공', type: 'atk', cost: 2, rar: 'rare', tag: 'ambush', dmgAll: 9, exhaust: true, up: { dmgAll: 13 } },
    initiative: { name: '선수필승', type: 'skill', cost: 0, rar: 'rare', energy: 2, exhaust: true, up: { energy: 2, draw: 2 } },
    secondwind: { name: '기사회생', type: 'skill', cost: 1, rar: 'rare', heal: 10, exhaust: true, up: { heal: 15 } },

    doubt: { name: '번뇌', type: 'junk', cost: -1, rar: 'junk', note: '쓸 수 없음' },
    wound: { name: '상처', type: 'junk', cost: -1, rar: 'junk', note: '쓸 수 없음. 전투가 끝나면 사라짐', temp: true },

    // ── v8 가문 카드(house). 가문 법칙: rapid 연사 · mark+chain 풍림화산 연계 · duel 본진 겨냥 · trio 세 화살 · sp 특수(아래 playStat·play)
    oda_gun: { name: '철포대', type: 'atk', cost: 1, rar: 'common', tag: 'assault', house: 'oda', red: 1, at: 'bottom', rapid: 1, up: { red: 2 } },
    oda_pistol: { name: '조총', type: 'atk', cost: 0, rar: 'common', tag: 'assault', house: 'oda', red: 2, up: { red: 3 } },
    oda_naga: { name: '나가시노 삼단', type: 'atk', cost: 2, rar: 'uncommon', tag: 'assault', house: 'oda', red: 2, at: 'bottom', rapid: 1, sp: 'naga', up: { red: 3 } },
    oda_tenka: { name: '천하포무', type: 'power', cost: 2, rar: 'uncommon', tag: 'assault', house: 'oda', power: { id: 'tenka', n: 1 }, up: { cost: 1 } },
    oda_raku: { name: '라쿠이치', type: 'skill', cost: 0, rar: 'common', house: 'oda', sp: 'raku', draw: 1, exhaust: true, up: { draw: 2 } },
    oda_ship: { name: '철갑선', type: 'atk', cost: 2, rar: 'rare', tag: 'assault', house: 'oda', dmgAll: 4, rapidAll: 2, up: { dmgAll: 6 } },

    tk_wind: { name: '질풍', mark: '풍', type: 'atk', cost: 0, rar: 'common', tag: 'assault', house: 'takeda', red: 1, chain: { draw: 1 }, up: { red: 2 } },
    tk_forest: { name: '숲의 정적', mark: '림', type: 'skill', cost: 1, rar: 'common', tag: 'guard', house: 'takeda', blue: 2, chain: { blue: 1, at: 'bottom' }, up: { blue: 3 } },
    tk_fire: { name: '침략', mark: '화', type: 'atk', cost: 1, rar: 'common', tag: 'assault', house: 'takeda', red: 2, chain: { red: 2 }, up: { red: 3 } },
    tk_mount: { name: '부동', mark: '산', type: 'skill', cost: 1, rar: 'uncommon', tag: 'guard', house: 'takeda', block: 6, chain: { keep: 1 }, sp: 'fuurin', up: { block: 9 } },
    tk_scout: { name: '바람의 척후', mark: '풍', type: 'skill', cost: 0, rar: 'common', tag: 'trick', house: 'takeda', peek: 3, chain: { energy: 1 }, up: { peek: 5 } },
    tk_cav: { name: '기마 돌파', mark: '화', type: 'atk', cost: 2, rar: 'uncommon', tag: 'assault', house: 'takeda', red: 4, at: 'bottom', chain: { vuln: 2 }, up: { red: 5 } },
    tk_camp: { name: '산의 진', type: 'power', cost: 1, rar: 'rare', tag: 'guard', house: 'takeda', power: { id: 'mtn', n: 4 }, up: { cost: 0 } },

    us_blade: { name: '의(義)의 칼', type: 'atk', cost: 1, rar: 'common', tag: 'assault', house: 'uesugi', dmg: 5, duel: { vuln: 1 }, up: { dmg: 7 } },
    us_wheel: { name: '차륜진', type: 'atk', cost: 2, rar: 'common', tag: 'assault', house: 'uesugi', red: 3, wheel: true, up: { red: 4 } },
    us_duel: { name: '일기토', type: 'atk', cost: 2, rar: 'uncommon', tag: 'assault', house: 'uesugi', dmg: 7, sp: 'duel', up: { dmg: 10 } },
    us_kawa: { name: '가와나카지마', type: 'atk', cost: 1, rar: 'uncommon', house: 'uesugi', dmg: 7, duel: { breakBlock: 1 }, up: { dmg: 10 } },
    us_god: { name: '군신의 가호', type: 'power', cost: 2, rar: 'rare', house: 'uesugi', power: { id: 'kenshin', n: 2 }, up: { cost: 1 } },
    us_salt: { name: '소금을 보내다', type: 'skill', cost: 1, rar: 'common', house: 'uesugi', heal: 6, weak: 2, up: { heal: 9 } },

    mo_arrow: { name: '한 화살', type: 'atk', cost: 1, rar: 'common', tag: 'trick', house: 'mori', red: 2, at: 'bottom', trio: { dmg: 4 }, up: { red: 3 } },
    mo_shield: { name: '방패 화살', type: 'skill', cost: 1, rar: 'common', tag: 'guard', house: 'mori', blue: 2, at: 'bottom', trio: { draw: 1 }, up: { blue: 3 } },
    mo_oath: { name: '삼시의 맹세', type: 'skill', cost: 1, rar: 'uncommon', tag: 'trick', house: 'mori', sp: 'oath', trio: { dmg: 6 }, up: { trio: { dmg: 9 } } },
    mo_itsu: { name: '이쓰쿠시마 기습', type: 'atk', cost: 1, rar: 'uncommon', tag: 'ambush', house: 'mori', red: 3, at: 'bottom', trio: { heavyize: 3 }, up: { red: 4 } },
    mo_block: { name: '수군 봉쇄', type: 'skill', cost: 1, rar: 'common', tag: 'trick', house: 'mori', wedge: 2, trio: { wedge: 2 }, up: { wedge: 3 } },
    mo_silver: { name: '이와미 은광', type: 'power', cost: 1, rar: 'rare', house: 'mori', power: { id: 'silver', n: 15 }, up: { cost: 0 } },

    sh_feint: { name: '거짓 퇴각', type: 'skill', cost: 1, rar: 'common', tag: 'ambush', house: 'shimazu', heavy: 1, at: 'top', draw: 1, up: { heavy: 2 } },
    sh_signal: { name: '복병 신호', type: 'skill', cost: 1, rar: 'common', tag: 'ambush', house: 'shimazu', blue: 1, sp: 'decoy', draw: 1, up: { blue: 2 } },
    sh_satsuma: { name: '사쓰마 돌격', type: 'atk', cost: 2, rar: 'uncommon', tag: 'ambush', house: 'shimazu', heavy: 1, at: 'bottom', signal: true, up: { heavy: 2 } },
    sh_wrath: { name: '귀신의 분노', type: 'power', cost: 1, rar: 'rare', house: 'shimazu', power: { id: 'oniwrath', n: 3 }, up: { cost: 0 } },
    sh_break: { name: '퇴각 돌파', type: 'atk', cost: 1, rar: 'common', tag: 'ambush', house: 'shimazu', red: 2, sp: 'desperate', up: { red: 3 } },
    sh_stake: { name: '목책 매복', type: 'skill', cost: 1, rar: 'common', tag: 'guard', house: 'shimazu', block: 5, heavy: 1, at: 'top', up: { block: 7 } },

    tg_wait: { name: '때를 기다림', type: 'skill', cost: 1, rar: 'common', tag: 'trick', house: 'tokugawa', red: 2, blue: 1, at: 'top', up: { red: 3 } },
    tg_cuckoo: { name: '두견새', type: 'skill', cost: 0, rar: 'common', tag: 'trick', house: 'tokugawa', sp: 'hold', draw: 1, up: { draw: 2 } },
    tg_seki: { name: '세키가하라', type: 'skill', cost: 2, rar: 'uncommon', tag: 'trick', house: 'tokugawa', dump: true, sp: 'seki', exhaust: true, up: { cost: 1 } },
    tg_edo: { name: '에도 축성', type: 'power', cost: 2, rar: 'uncommon', tag: 'guard', house: 'tokugawa', power: { id: 'lurk', n: 1 }, up: { power: { id: 'lurk', n: 2 } } },
    tg_ally: { name: '오랜 동맹', type: 'skill', cost: 1, rar: 'common', house: 'tokugawa', sp: 'ally', up: { cost: 0 } },
    tg_dream: { name: '천하의 꿈', type: 'atk', cost: 3, rar: 'rare', house: 'tokugawa', sp: 'dream', exhaust: true, up: { cost: 2 } },
  };
  // v8 가문 6개(본편 6가문). 시작 덱 = 베기 3 · 막기 3 + start 4장. pool은 보상에 나오는 가문 카드
  const HOUSES = {
    oda: { name: '오다', face: 'oda', law: '연사', lawText: '이번 차례에 앞서 쓴 공격 카드 1장마다 🟥 +1 (최대 +3)', power: '낙시낙좌', powerText: '전투 금 +50% · 상점 카드 값 −20%', line: '싼 공격을 쌓아 한 차례에 터뜨린다',
      start: ['oda_gun', 'oda_gun', 'oda_pistol', 'oda_naga'], pool: ['oda_gun', 'oda_pistol', 'oda_naga', 'oda_tenka', 'oda_raku', 'oda_ship', 'twin', 'melee', 'kiai', 'charge', 'drum'] },
    takeda: { name: '다케다', face: 'takeda', law: '풍림화산', lawText: '바로 앞 카드의 다음 글자(풍→림→화→산→풍) 카드를 이어 쓰면 연계 효과', power: '기마 군단', powerText: '전투 첫 차례에 🟥3 맨 아래', line: '손패 순서를 맞춰 이어 친다',
      start: ['tk_wind', 'tk_forest', 'tk_fire', 'tk_mount'], pool: ['tk_wind', 'tk_forest', 'tk_fire', 'tk_mount', 'tk_scout', 'tk_cav', 'tk_camp', 'charge', 'breath'] },
    uesugi: { name: '우에스기', face: 'uesugi', law: '본진 겨냥', lawText: '본진(장수의 무리)을 대상으로 쓰면 추가 효과', power: '군신', powerText: '본진에 주는 바로 피해 +1 · 전투 시작 방어 2', line: '지휘를 끊고 본진을 곧장 친다',
      start: ['us_blade', 'us_blade', 'us_wheel', 'us_duel'], pool: ['us_blade', 'us_wheel', 'us_duel', 'us_kawa', 'us_god', 'us_salt', 'feint', 'volley', 'cleave'] },
    mori: { name: '모리', face: 'mori', law: '세 화살', lawText: '탑 아래 보이는 곳에 내 큐브(🟥·🟦)가 3개 이상이면 추가 효과', power: '수군 교역', powerText: '전투 금 +10 · 탑 아래 보기 +2', line: '맨 아래를 내 큐브로 채워 터뜨린다',
      start: ['mo_arrow', 'mo_arrow', 'mo_shield', 'mo_oath'], pool: ['mo_arrow', 'mo_shield', 'mo_oath', 'mo_itsu', 'mo_block', 'mo_silver', 'formation', 'charge', 'wedge'] },
    shimazu: { name: '시마즈', face: 'shimazu', law: '되치기', lawText: '차례마다 처음 검은 큐브에 맞으면(막아도) 탑의 무거운 🟥 1개가 맨 아래로 내려온다', power: '귀신 시마즈', powerText: '되치기 때 탑에 무거운 🟥가 없으면 맨 위에 하나 숨김 · HP 절반 이하면 🟥 피해 +2', line: '숨겨 두고, 맞아 주고, 한꺼번에 내린다',
      start: ['sh_feint', 'sh_feint', 'sh_signal', 'sh_satsuma'], pool: ['sh_feint', 'sh_signal', 'sh_satsuma', 'sh_wrath', 'sh_break', 'sh_stake', 'ambush', 'hidden', 'signal'] },
    tokugawa: { name: '도쿠가와', face: 'tokugawa', law: '묵힘', lawText: '탑에 한 차례 넘게 걸려 있던 내 큐브는 떨어질 때 🟥 피해 +5 · 🟦 방어 +5', power: '인내', powerText: '전투 시작 때 탑 맨 위에 🟦4 · 휴식 회복 +10', line: '묵혀 두었다가 한 번에 뒤집는다',
      start: ['tg_wait', 'tg_wait', 'tg_cuckoo', 'tg_seki'], pool: ['tg_wait', 'tg_cuckoo', 'tg_seki', 'tg_edo', 'tg_ally', 'tg_dream', 'lurk', 'scheme', 'palisade'] },
  };
  const V8H = { kenshin: 1, gunshin: 2, moriPeek: 2, takedaRed: 4, shimazu: 2, shimazuAt: 0.5, aged: 5, retortHide: 1, tgBlue: 4, odaGold: 1.5 }; // shimazu: HP 낮을 때 🟥 보너스(측정 뒤 0으로 끔) // 가문 수치 손잡이(측정으로 맞춤)
  const HOUSE_SP = { naga: '이번 차례 공격 3장째면 기력 +1', raku: '금 +12', fuurin: '풍림화산 네 장을 다 이으면 기력 +1', duel: '본진에게 · 가장 센 지휘 1개를 이번 전투 동안 끊음',
    oath: '보이는 내 큐브 1개당 방어 2', decoy: '이번 차례 검은 큐브에 맞을 때마다 탑의 무거운 🟥 1개를 더 맨 아래로', desperate: 'HP 절반 이하면 무거운 🟥로',
    hold: '이번 차례 쏟아지는 수 −2', seki: '이번 차례 끝에 탑을 모두 쏟음 · 묵힌 큐브 효과 2배', ally: '탑 속 회색 2개 → 🟦', dream: '탑 속 내 큐브 1개당 바로 3 피해' };
  const MARK_PREV = { 풍: '산', 림: '풍', 화: '림', 산: '화' };
  function bonusText(o) {
    const p = [];
    if (o.red) p.push(`🟥+${o.red}`); if (o.blue) p.push(`🟦+${o.blue}`); if (o.at === 'bottom') p.push('맨 아래');
    if (o.dmg) p.push(`바로 ${o.dmg} 피해`); if (o.draw) p.push(`${o.draw}장 뽑기`); if (o.energy) p.push(`기력 +${o.energy}`);
    if (o.vuln) p.push(`허점 ${o.vuln}`); if (o.wedge) p.push(`쐐기 +${o.wedge}`); if (o.keep) p.push('방어가 다음 차례까지 남음');
    if (o.breakBlock) p.push('본진 방어를 0으로'); if (o.heavyize) p.push(`넣은 🟥 ${o.heavyize}개를 무거운으로`);
    return p.join(' · ');
  }
  const TAGS = { assault: '돌격', guard: '수비', trick: '탑술', ambush: '매복' };
  const TYPE_NAME = { atk: '공격', skill: '기술', power: '비전', junk: '잡념' };
  const RAR_NAME = { start: '기본', common: '일반', uncommon: '고급', rare: '희귀', junk: '잡념' };

  function cardStat(id, up) {
    const c = CARDS[id];
    const s = Object.assign({}, c);
    delete s.up;
    if (up && c.up) Object.assign(s, c.up);
    s.id = id; s.upgraded = !!up;
    return s;
  }

  // 카드 설명. ctx(전투 중)가 있으면 기세·굳건을 반영한 큐브 1개 값을 쓴다.
  function cardText(id, up, ctx) {
    const s = cardStat(id, up);
    const parts = [];
    const where = s.at === 'bottom' ? ' (맨 아래)' : s.at === 'top' ? ' (맨 위)' : '';
    if (s.hpLoss) parts.push(`HP ${s.hpLoss} 잃음`);
    if (s.energy) parts.push(`기력 +${s.energy}`);
    if (s.red) parts.push(`🟥×${s.red}${where}`);
    if (s.heavy) parts.push(`무거운 🟥×${s.heavy}${where}`);
    if (s.blue) parts.push(`🟦×${s.blue}${where}`);
    if (s.dmg != null) parts.push(`바로 ${ctx ? ctx.directDmg(s.dmg) : s.dmg} 피해`);
    if (s.dmgAll != null) parts.push(`모든 적에 바로 ${s.dmgAll} 피해`);
    if (s.block != null) parts.push(`바로 방어 ${s.block}`);
    if (s.vuln) parts.push(`허점 ${s.vuln}`);
    if (s.weak) parts.push(`위축 ${s.weak}`);
    if (s.str) parts.push(`기세 +${s.str}`);
    if (s.heal) parts.push(`HP ${s.heal} 회복`);
    if (s.shake) parts.push(`이번에 ${s.shake}개 더 쏟음`);
    if (s.peek) parts.push(`탑 아래 ${s.peek}개 더 보기`);
    if (s.wedge) parts.push(`검은 큐브 ${s.wedge}개 → 회색`);
    if (s.lift) parts.push(`검은 큐브 ${s.lift}개 → 맨 위`);
    if (s.convertGray) parts.push(`회색 ${s.convertGray}개 → 🟥`);
    if (s.traitor) parts.push(`검은 큐브 ${s.traitor}개 → 🟥`);
    if (s.power) parts.push(STATUS[s.power.id].name === s.name ? STATUS[s.power.id].text(s.power.n) : `${STATUS[s.power.id].name}: ${STATUS[s.power.id].text(s.power.n)}`);
    if (s.note && !/맨 (아래|위)에/.test(s.note)) parts.push(s.note);
    else if (s.note && (s.at === 'bottom' || s.at === 'top')) parts.push(s.at === 'bottom' ? '이번에 꼭 떨어짐' : '나중에 떨어짐(2배)');
    if (s.draw) parts.push(`${s.draw}장 뽑기`);
    if (s.sp && HOUSE_SP[s.sp]) parts.push(HOUSE_SP[s.sp]);
    if (s.rapid) parts.push('연사: 앞서 쓴 공격 1장당 🟥+1(최대 3)');
    if (s.rapidAll) parts.push(`연사: 앞선 공격 1장당 모두 +${s.rapidAll}`);
    if (s.wheel) parts.push('떨어질 때마다 다음 적으로 돌아감');
    if (s.chain) parts.push(`연계(${MARK_PREV[s.mark]} 다음): ${bonusText(s.chain)}`);
    if (s.duel) parts.push(`본진 겨냥: ${bonusText(s.duel)}`);
    if (s.trio) parts.push(`세 화살: ${bonusText(s.trio)}`);
    if (s.exhaust) parts.push('소멸');
    return (s.mark ? `[${s.mark}] ` : '') + parts.join(' · ');
  }

  // ───────── 가보 ─────────
  const RELICS = {
    charm: { name: '가문의 부적', rar: 'start', text: '전투가 끝나면 HP 6 회복' },
    whetstone: { name: '숫돌', rar: 'common', tag: 'assault', text: '전투 시작 때 기세 +1' },
    plate: { name: '철갑 조각', rar: 'common', tag: 'guard', text: '전투 시작 때 방어 10' },
    herbs: { name: '약초 주머니', rar: 'common', text: '휴식 칸 회복량 +15' },
    coins: { name: '엽전 꾸러미', rar: 'common', text: '전투 보상 금 50% 증가' },
    brush: { name: '붓통', rar: 'common', text: '카드 보상 선택지 4장' },
    teapot: { name: '찻주전자', rar: 'common', text: '전투 첫 차례 기력 +1' },
    beads: { name: '염주', rar: 'common', text: '얻을 때 최대 HP +8' },
    lookout: { name: '망루', rar: 'common', tag: 'trick', text: '탑 아래 보이는 큐브 +2' },
    broom: { name: '대나무 비', rar: 'common', tag: 'trick', text: '전투 시작 때 탑 속 회색 큐브 3개를 치움' },
    cord: { name: '붉은 끈', rar: 'common', tag: 'ambush', text: '전투 시작 때 탑 맨 위에 무거운 붉은 큐브 2개' },
    arrows: { name: '불화살통', rar: 'uncommon', tag: 'assault', text: '전투 시작 때 모든 적에 4 피해' },
    shell: { name: '거북 등껍질', rar: 'uncommon', tag: 'guard', text: '방어 없이 차례를 마치면 탑이 쏟아지기 전에 방어 6' },
    tiger: { name: '범 가죽', rar: 'uncommon', tag: 'assault', text: '정예·보스 전투 시작 때 기세 +2' },
    helmet: { name: '낡은 투구', rar: 'uncommon', tag: 'guard', text: '검은 큐브 피해가 매번 1 줄어듦' },
    abacus: { name: '주판', rar: 'uncommon', tag: 'trick', text: '차례마다 처음 쓰는 탑술 카드의 비용 0' },
    // 보스 가보: 기력 +1과 대가
    seal: { name: '쇼군의 인장', rar: 'boss', text: '기력 +1. 휴식 칸에서 회복할 수 없음' },
    pact: { name: '피의 맹약', rar: 'boss', text: '기력 +1. 전투 보상 금이 없음' },
    fan: { name: '금박 부채', rar: 'boss', text: '기력 +1. 카드 보상 선택지가 2장' },
    mist: { name: '안개 항아리', rar: 'boss', text: '기력 +1. 전투 시작 때 탑에 회색 큐브 4개' },
  };

  // ───────── 적: 부대(유닛)와 장수 ─────────
  // 부대 행동(moves)은 차례 시작에 검은 큐브를 탑에 넣는다(cubes × dmg). at:'bottom'이면 꼭 떨어짐.
  // 그 밖의 행동은 큐브가 쏟아진 뒤 처리: block(자기), guardGen(장수 방어), heal(장수), rally(모든 부대 사기 +), gray(탑에 회색), junk(내 덱에 잡념)
  const UNITS = {
    yari: { name: '창병', hp: 14, moves: [{ name: '창 찌르기', cubes: 2, dmg: 3 }] },
    yumi: { name: '궁병', hp: 10, moves: [{ name: '일제 사격', cubes: 3, dmg: 2 }] },
    kiba: { name: '기마병', hp: 18, moves: [{ name: '돌진', cubes: 4, dmg: 3 }, { name: '말 돌리기', block: 6 }] },
    teppo: { name: '철포병', hp: 12, moves: [{ name: '장전', block: 4 }, { name: '발포', cubes: 3, dmg: 5 }] },
    tate: { name: '방패병', hp: 20, moves: [{ name: '장수 엄호', guardGen: 7 }] },
    shinobi: { name: '닌자', hp: 10, moves: [{ name: '숨은 칼', cubes: 2, dmg: 3, at: 'bottom' }] },
    sohei: { name: '승병', hp: 16, moves: [{ name: '철퇴', cubes: 2, dmg: 3 }, { name: '독경', heal: 6 }] },
    taiko: { name: '북잡이', hp: 10, moves: [{ name: '진격의 북', rally: 1 }] },
    sanzoku: { name: '산적', hp: 12, moves: [{ name: '칼질', cubes: 2, dmg: 3 }] },
    jutsu: { name: '요술사', hp: 12, moves: [{ name: '흙먼지 부적', gray: 3 }, { name: '저주', junk: 'doubt', cubes: 1, dmg: 3 }] },
  };
  // 장수: hp, 자기 행동(moves 순환), 거느린 부대
  const GENERALS = {
    banditLeader: { name: '산적 두령', act: 1, kind: 'normal', hp: 30, units: ['sanzoku', 'sanzoku'], moves: [{ name: '도끼질', cubes: 2, dmg: 4 }, { name: '호통', rally: 1, block: 4 }] },
    roninCaptain: { name: '낭인 대장', act: 1, kind: 'normal', hp: 32, units: ['yari', 'yumi'], moves: [{ name: '발도', cubes: 2, dmg: 4 }, { name: '칼집 자세', block: 8 }] },
    poacherBoss: { name: '야적 무리장', act: 1, kind: 'normal', hp: 26, units: ['yumi', 'yumi'], moves: [{ name: '독화살', cubes: 2, dmg: 3 }] },
    banditChief: { name: '산적 두목', act: 1, kind: 'elite', hp: 46, units: ['sanzoku', 'taiko'], moves: [{ name: '큰도끼', cubes: 3, dmg: 4 }, { name: '호령', rally: 1, block: 8 }] },
    warMonk: { name: '철퇴 승병장', act: 1, kind: 'elite', hp: 56, units: ['sohei', 'sohei'], moves: [{ name: '내려치기', cubes: 3, dmg: 4 }, { name: '염불', block: 10 }] },
    oni: { name: '오니가면 산채대장', act: 1, kind: 'boss', hp: 76, units: ['sanzoku', 'taiko', 'yumi'], moves: [{ name: '포효', rally: 1, block: 10 }, { name: '내려찍기', cubes: 3, dmg: 4 }, { name: '난타', cubes: 4, dmg: 3 }] },

    borderCaptain: { name: '국경 수비대장', act: 2, kind: 'normal', hp: 40, units: ['tate', 'yari'], moves: [{ name: '창끝 지휘', cubes: 3, dmg: 4 }, { name: '진지 구축', block: 10 }] },
    ninjaMaster: { name: '닌자 두령', act: 2, kind: 'normal', hp: 34, units: ['shinobi', 'shinobi'], moves: [{ name: '표창', cubes: 3, dmg: 3 }, { name: '연막', block: 8 }] },
    gunCaptain: { name: '철포 조장', act: 2, kind: 'normal', hp: 38, units: ['teppo', 'yari'], moves: [{ name: '지휘도', cubes: 2, dmg: 5 }] },
    redArmor: { name: '붉은 갑주 무사', act: 2, kind: 'elite', hp: 70, units: ['kiba', 'kiba'], moves: [{ name: '대검', cubes: 3, dmg: 5 }, { name: '갑주 방어', block: 14 }, { name: '돌격 명령', rally: 1 }] },
    kunoichi: { name: '쌍검 쿠노이치', act: 2, kind: 'elite', hp: 60, units: ['shinobi', 'shinobi', 'shinobi'], moves: [{ name: '검무', cubes: 4, dmg: 3, at: 'bottom' }, { name: '잔상', block: 12 }] },
    lord: { name: '국경 성주', act: 2, kind: 'boss', hp: 130, units: ['teppo', 'tate', 'yumi', 'yumi'], moves: [{ name: '봉화', junk: 'wound', rally: 1 }, { name: '일제 사격 명령', cubes: 4, dmg: 4 }, { name: '공성추', cubes: 3, dmg: 7 }] },

    guardCaptain: { name: '친위 무사대장', act: 3, kind: 'normal', hp: 52, units: ['kiba', 'yari', 'yumi'], moves: [{ name: '베어 가르기', cubes: 3, dmg: 5 }, { name: '수비 자세', block: 12 }] },
    onmyoji: { name: '음양사', act: 3, kind: 'normal', hp: 44, units: ['jutsu', 'sohei'], moves: [{ name: '여우불', cubes: 3, dmg: 4 }, { name: '결계', block: 12 }] },
    cavalryCaptain: { name: '기마 대장', act: 3, kind: 'normal', hp: 50, units: ['kiba', 'kiba'], moves: [{ name: '창기병 돌진', cubes: 4, dmg: 4 }] },
    swordMaster: { name: '검술 사범', act: 3, kind: 'elite', hp: 90, units: ['yari', 'yari', 'tate'], moves: [{ name: '거합', cubes: 3, dmg: 7, at: 'bottom' }, { name: '가르침', rally: 1, block: 10 }] },
    haunted: { name: '원귀 갑옷', act: 3, kind: 'elite', hp: 96, units: ['jutsu', 'jutsu', 'sohei'], moves: [{ name: '원한의 손', cubes: 4, dmg: 4 }, { name: '곡소리', junk: 'doubt', block: 12 }] },
    daimyo: { name: '적 다이묘', act: 3, kind: 'boss', hp: 180, units: ['teppo', 'kiba', 'tate', 'taiko'], moves: [{ name: '천하 호령', rally: 1, block: 15 }, { name: '친위 돌격', cubes: 5, dmg: 4 }, { name: '명검', cubes: 3, dmg: 8, at: 'bottom' }, { name: '공포', junk: 'doubt', cubes: 3, dmg: 4 }] },
  };

  // ───────── 사건 ─────────
  const EVENTS = {
    monk: { title: '떠돌이 승려', text: '“번뇌를 내려놓으시겠소?” 승려가 시주를 청한다.', opts: [
      { label: '금 50 시주 — 카드 1장 없애기', need: g => g.gold >= 50 && g.deck.length > 1, act: g => { g._pickCard('remove'); g.pick.cost = 50; } },
      { label: '그냥 지나간다', act: () => {} }] },
    shrine: { title: '버려진 사당', text: '이끼 낀 사당에 낡은 상자가 놓여 있다.', opts: [
      { label: '상자를 연다 — 가보를 얻고 번뇌 1장', act: g => { g._gainRelic(g._randRelic(['common', 'uncommon'])); g._addCard('doubt'); } },
      { label: '합장하고 지나간다 — HP 5 회복', act: g => { g._heal(5); } }] },
    well: { title: '맑은 우물', text: '시원한 물이 솟는 우물이다.', opts: [
      { label: '마신다 — HP 1/4 회복', act: g => { g._heal(Math.floor(g.maxHp / 4)); } },
      { label: '몸을 씻는다 — 최대 HP +5, HP 7 잃음', act: g => { g.maxHp += 5; g._lose(7); } }] },
    dice: { title: '노름판', text: '주막 뒷방에서 주사위 소리가 난다.', opts: [
      { label: '금 30 건다 — 반반 확률로 금 80', need: g => g.gold >= 30, act: g => { g.gold -= 30; const w = g.rng() < 0.5; if (w) g.gold += 80; g._note(w ? '이겼다! 금 +80' : '졌다…'); } },
      { label: '구경만 한다', act: () => {} }] },
    smith: { title: '시골 대장간', text: '대장장이가 칼을 갈아 주겠다고 한다.', opts: [
      { label: '카드 1장 강화', need: g => g._upgradable().length > 0, act: g => { g._pickCard('upgrade'); } },
      { label: 'HP 6 잃고 무작위 2장 강화', need: g => g._upgradable().length > 0, act: g => { g._lose(6); sampleN(g.rng, g._upgradable(), 2).forEach(i => { g.deck[i].up = true; }); } }] },
    towerKeeper: { title: '탑지기 노인', text: '낡은 탑을 지키는 노인이 탑 속을 정리해 주겠다고 한다.', opts: [
      { label: '회색 큐브를 모두 치운다', act: g => { g.tower = g.tower.filter(c => c.c !== 'g'); g._note('탑이 깨끗해졌다'); } },
      { label: '금 20 — 탑에 무거운 붉은 큐브 3개를 숨겨 둔다', need: g => g.gold >= 20, act: g => { g.gold -= 20; for (let i = 0; i < 3; i++) g.tower.push({ c: 'R' }); } }] },
    dojo: { title: '산속 도장', text: '노사범이 한 수 가르쳐 주겠다고 한다.', opts: [
      { label: 'HP 8 잃고 희귀 카드 1장 고르기', act: g => { g._lose(8); g._cardChoice('rare'); } },
      { label: '정중히 사양한다', act: () => {} }] },
    merchant: { title: '행상인', text: '등짐을 진 행상인이 물건을 펼친다.', opts: [
      { label: '금 40 — 무작위 가보', need: g => g.gold >= 40, act: g => { g.gold -= 40; g._gainRelic(g._randRelic(['common'])); } },
      { label: '금 15 — HP 12 회복', need: g => g.gold >= 15, act: g => { g.gold -= 15; g._heal(12); } },
      { label: '지나간다', act: () => {} }] },
  };

  // ───────── v8 단계 3: 지역·지도 모양 ─────────
  // 지역마다 그 지역 전투의 장수가 거느린 마지막 부대를 지역 부대로 바꾼다(→ 지휘가 달라짐), 가보·칸 비율·금이 다르다.
  const REGIONS = {
    mountain: { name: '산지', icon: '⛰', units: ['sohei', 'shinobi', 'jutsu'], relicTags: ['guard', 'trick'], roll: { fight: -0.12, event: 0.07, rest: 0.05 }, text: '승병·닌자·요술사 · 수비·탑술 가보 · 사건·휴식 많음' },
    plains: { name: '평야', icon: '🌾', units: ['kiba', 'yari', 'taiko'], relicTags: ['assault'], roll: { fight: 0.04, elite: 0.08, event: -0.12 }, text: '기마병·창병·북잡이 · 돌격 가보 · 정예 많음' },
    coast: { name: '해안', icon: '🌊', units: ['teppo', 'yumi'], relicTags: ['ambush'], gold: 1.3, roll: { shop: 0.08, event: -0.08 }, text: '철포병·궁병 · 매복 가보 · 상점 많음 · 금 +30%' },
    town: { name: '성하마을', icon: '🏘', units: ['tate', 'sanzoku'], relicTags: null, roll: { shop: 0.06, event: 0.06, elite: -0.08, fight: -0.04 }, text: '방패병·산적 · 상점·사건 많음 · 정예 적음' },
  };
  const MAP_PATTERNS = { field: '넓은 들판', canyon: '협곡', river: '갈라진 강' };
  // ───────── v8 단계 4: 영지 발전 ─────────
  // 막 끝(영지 정비)에 하나를 무료로 1단계, 성 칸에서 금으로. 정본: docs/spec/shogun-campaign-v8.md §4-3
  const BUILDINGS = {
    tenshu: { name: '천수각', icon: '🏯', lv: ['최대 HP +8', '최대 HP +8 · 전투에서 이기면 HP 3 회복'] },
    yagura: { name: '망루', icon: '🗼', lv: ['탑 아래 보기 +1', '전투 첫 차례에 검은 큐브 1개 → 회색(쐐기)'] },
    heiei: { name: '병영', icon: '⛺', lv: ['전투 시작 때 🟥1을 탑 맨 아래에', '🟥 +1 더(전투 시작 🟥2)'] },
    kura: { name: '곳간', icon: '🌾', lv: ['전투 금 +10', '휴식 회복 +10'] },
    shrine: { name: '가문 사당', icon: '⛩', lv: ['덱의 가문 카드 3장 강화(지을 때)', '가문 카드 보상 확률 40% → 70%'] },
  };
  const CASTLE_COST = [80, 140];
  const NODE_BASE = { fight: 0.47, event: 0.22, elite: 0.12, rest: 0.09, shop: 0.10 };

  const NODE_NAME = { fight: '전투', elite: '정예', event: '사건', shop: '상점', rest: '휴식', chest: '보물', boss: '보스', castle: '성' };

  // ───────── 도감(판 사이 해금) ─────────
  const STARTER_CARDS = ['twin', 'melee', 'kiai', 'volley', 'feint', 'wall', 'formation', 'palisade', 'smoke', 'breath', 'shake', 'wedge', 'ambush', 'charge', 'warcry', 'ironwall', 'flip', 'hidden', 'cleave', 'fire'];
  const STARTER_RELICS = ['whetstone', 'plate', 'herbs', 'coins', 'teapot', 'beads', 'lookout', 'broom', 'cord', 'helmet', 'seal', 'pact', 'fan', 'mist'];
  const UNLOCK_ORDER = ['drum', 'r:shell', 'signal', 'bash', 'scheme', 'r:arrows', 'discipline', 'lurk', 'r:brush', 'dump', 'banner', 'r:tiger', 'counter', 'traitor', 'r:abacus', 'initiative', 'secondwind'];
  function poolFor(n) {
    const cards = STARTER_CARDS.slice(), relics = STARTER_RELICS.slice();
    UNLOCK_ORDER.slice(0, Math.max(0, n)).forEach(k => { if (k.startsWith('r:')) relics.push(k.slice(2)); else cards.push(k); });
    return { cards, relics };
  }
  function fullPool() { return poolFor(UNLOCK_ORDER.length); }
  function unlockGain(actsCleared, win) { return 1 + actsCleared + (win ? 1 : 0); }

  // ───────── 지도 생성 ─────────
  function genMap(r, act) {
    const rows = [];
    for (let y = 0; y < ROWS - 1; y++) rows.push(new Map());
    const edges = [];
    const starts = sampleN(r, [0, 1, 2, 3], 2).concat([ri(r, LANES), ri(r, LANES)]);
    starts.forEach(x0 => {
      let x = x0;
      rows[0].set(x, true);
      for (let y = 0; y < ROWS - 2; y++) {
        let opts = [x - 1, x, x + 1].filter(v => v >= 0 && v < LANES);
        opts = opts.filter(nx => !(nx !== x && edges.some(e => e.y === y && e.a === nx && e.b === x)));
        const nx = pickOne(r, opts);
        if (!edges.some(e => e.y === y && e.a === x && e.b === nx)) edges.push({ y, a: x, b: nx });
        rows[y + 1].set(nx, true);
        x = nx;
      }
    });
    const typed = rows.map((m, y) => [...m.keys()].sort((a, b) => a - b).map(x => ({ x, y, type: 'fight', next: [] })));
    edges.forEach(e => { const n = typed[e.y].find(o => o.x === e.a); if (!n.next.includes(e.b)) n.next.push(e.b); });
    typed.forEach(row => row.forEach(n => n.next.sort((a, b) => a - b)));
    typed.forEach((row, y) => row.forEach(n => {
      if (y === 0) n.type = 'fight';
      else if (y === 5) n.type = 'chest';
      else if (y === ROWS - 2) n.type = 'rest';
      else {
        const roll = r();
        let t = roll < 0.47 ? 'fight' : roll < 0.69 ? 'event' : roll < 0.81 ? 'elite' : roll < 0.9 ? 'rest' : 'shop';
        if (t === 'elite' && y < 3) t = 'fight';
        if (t === 'rest' && (y < 3 || y === ROWS - 3)) t = 'event';
        n.type = t;
      }
    }));
    if (!typed.some(row => row.some(n => n.type === 'shop'))) {
      const row = typed[pickOne(r, [3, 4, 6, 7])];
      pickOne(r, row).type = 'shop';
    }
    typed[ROWS - 2].forEach(n => { n.next = [1]; });
    typed.push([{ x: 1, y: ROWS - 1, type: 'boss', next: [] }]);
    return { act, rows: typed };
  }

  // v8 지도: 지도 모양(들판·협곡·강)과 왼쪽·오른쪽 두 지역. 칸 종류는 지역 비율로 뽑는다.
  function genMapV8(r, act) {
    const pattern = pickOne(r, Object.keys(MAP_PATTERNS));
    const regs = sampleN(r, Object.keys(REGIONS), 2);
    const side = x => (x < 2 ? 0 : 1);
    const cx = pickOne(r, [1, 2]); // 협곡 목
    const allowed = (y, x, nx) => {                      // y층 → y+1층
      if (pattern === 'river' && y + 1 < 8 && side(nx) !== side(x)) return false;
      if (pattern === 'canyon' && y + 1 === 5 && Math.abs(nx - cx) > 1) return false;
      if (pattern === 'canyon' && y + 1 === 6 && nx !== cx) return false;
      return true;
    };
    const rows = [];
    for (let y = 0; y < ROWS - 1; y++) rows.push(new Map());
    const edges = [];
    const starts = [pickOne(r, [0, 1]), pickOne(r, [2, 3]), ri(r, LANES), ri(r, LANES)];
    starts.forEach(x0 => {
      let x = x0;
      rows[0].set(x, true);
      for (let y = 0; y < ROWS - 2; y++) {
        const base = [x - 1, x, x + 1].filter(v => v >= 0 && v < LANES && allowed(y, x, v));
        let opts = base.filter(nx => !(nx !== x && edges.some(e => e.y === y && e.a === nx && e.b === x)));
        if (!opts.length) opts = base;
        const nx = pickOne(r, opts);
        if (!edges.some(e => e.y === y && e.a === x && e.b === nx)) edges.push({ y, a: x, b: nx });
        rows[y + 1].set(nx, true);
        x = nx;
      }
    });
    const typed = rows.map((m, y) => [...m.keys()].sort((a, b) => a - b).map(x => ({ x, y, type: 'fight', next: [], region: regs[side(x)] })));
    edges.forEach(e => { const n = typed[e.y].find(o => o.x === e.a); if (!n.next.includes(e.b)) n.next.push(e.b); });
    typed.forEach(row => row.forEach(n => n.next.sort((a, b) => a - b)));
    typed.forEach((row, y) => row.forEach(n => {
      if (y === 0) n.type = 'fight';
      else if (y === 5) n.type = 'chest';
      else if (y === ROWS - 2) n.type = 'rest';
      else {
        const w = Object.assign({}, NODE_BASE);
        const adj = REGIONS[n.region].roll;
        for (const k of Object.keys(adj)) w[k] = Math.max(0.01, w[k] + adj[k]);
        const tot = Object.values(w).reduce((a, b) => a + b, 0);
        let roll = r() * tot, t = 'fight';
        for (const k of Object.keys(w)) { if (roll < w[k]) { t = k; break; } roll -= w[k]; }
        if (t === 'elite' && y < 3) t = 'fight';
        if (t === 'rest' && (y < 3 || y === ROWS - 3)) t = 'event';
        n.type = t;
      }
    }));
    if (!typed.some(row => row.some(n => n.type === 'shop'))) { const row = typed[pickOne(r, [3, 4, 6, 7])]; pickOne(r, row).type = 'shop'; }
    { // 성 칸 1~2개: 2층~보스 셋째 앞 층의 전투·사건 칸을 바꾼다
      const cand = [];
      typed.forEach((row, y) => { if (y >= 2 && y <= ROWS - 3 && y !== 5) row.forEach(n => { if (n.type === 'fight' || n.type === 'event') cand.push(n); }); });
      sampleN(r, cand, Math.min(cand.length, V8.castleNodes[0] + (r() < V8.castleNodes[1] ? 1 : 0))).forEach(n => { n.type = 'castle'; });
    }
    typed[ROWS - 2].forEach(n => { n.next = [1]; });
    typed.push([{ x: 1, y: ROWS - 1, type: 'boss', next: [], region: null }]);
    return { act, rows: typed, pattern, regions: regs };
  }

  // ───────── 한 판 ─────────
  class Run {
    constructor(opts) {
      opts = opts || {};
      this.seed = opts.seed != null ? opts.seed : (Date.now() & 0xffffffff);
      this.rng = rng32(this.seed);
      this.trng = rng32(opts.towerSeed != null ? opts.towerSeed : (this.seed ^ 0x5bd1e995) + 17); // 탑 운
      this.diffKey = DIFFS[opts.diff] ? opts.diff : 'normal';
      this.diff = DIFFS[this.diffKey];
      this.pool = opts.pool || fullPool();
      this.v8 = opts.mode === 'v8';
      this.stragglers = []; // v8: 도망친 부대(같은 막 다음 일반·정예 전투에 합류)
      this.house = this.v8 && HOUSES[opts.house] ? opts.house : null; // v8: 고른 가문
      this.castle = this.v8 ? { tenshu: 0, yagura: 0, heiei: 0, kura: 0, shrine: 0 } : null; // v8: 영지 건물 단계
      this._clock = 0; // 차례 시계(도쿠가와 묵힘)
      if (this.house) this.pool = { cards: this.pool.cards.concat(HOUSES[this.house].pool.filter(id => !this.pool.cards.includes(id))), relics: this.pool.relics };
      this.maxHp = START_HP; this.hp = START_HP; this.gold = START_GOLD;
      this.deck = [];
      (this.house ? ['slash', 'slash', 'slash', 'guard', 'guard', 'guard'].concat(HOUSES[this.house].start)
        : ['slash', 'slash', 'slash', 'slash', 'guard', 'guard', 'guard', 'guard', 'iai', 'peek']).forEach(id => this.deck.push({ id, up: false }));
      this.relics = ['charm'];
      this.tower = []; for (let i = 0; i < TOWER_START; i++) this.tower.push({ c: 'g' });
      this.act = 1; this.floor = -1; this.x = null;
      this.removeCount = 0;
      this.stats = { kills: 0, elites: 0, bosses: 0, floors: 0, picked: [], skipped: 0, comebacks: 0, drops: 0 };
      this.events = [];
      this.notes = [];
      this.result = null;
      this._uid = 1;
      this._seenEvents = [];
      this._enemyBag = {};
      this.adapt = this.v8 ? adaptFrom(opts.habits, opts.adaptLevel != null ? opts.adaptLevel : ADAPT.levels[this.diffKey]) : null; // 버릇 학습
      this.arng = this.adapt ? rng32((this.seed ^ 0x2c1b3c6d) + 5) : null; // 적응 전용 난수(다른 운에 손대지 않음)
      this.hb = { mf: 0, mfN: 0, red: 0, blue: 0, peekT: 0, turns: 0, sc: 0, scN: 0, fights: 0, long: 0, tags: {} }; // 버릇 신호(결과에 영향 없음)
      this._newAct();
    }

    // 버릇 학습: 이 판의 신호(0~1, 자료 없으면 null). 화면이 mixHabits로 프로필에 섞어 저장한다
    habitSample() {
      const h = this.hb, q = (a, b) => (b ? r3(a / b) : null);
      const tagN = Object.values(h.tags).reduce((a, b) => a + b, 0);
      const pack = {}; Object.keys(TAGS).forEach(k => { pack[k] = tagN ? r3((h.tags[k] || 0) / tagN) : 0; });
      return { mainFirst: q(h.mf, h.mfN), redShare: q(h.red, h.red + h.blue), peekUse: q(h.peekT, h.turns), scoutRoute: q(h.sc, h.scN), longFights: q(h.long, h.fights), pack: tagN ? pack : null };
    }
    // ── 공통 도우미 ──
    has(rel) { return this.relics.includes(rel); }
    bld(k) { return this.castle ? this.castle[k] : 0; } // v8 영지 건물 단계(v7은 늘 0)
    buildCost(k) {
      const lv = this.bld(k); if (!this.castle || lv >= 2) return null;
      return this.house === 'mori' ? Math.round(CASTLE_COST[lv] * 0.75) : CASTLE_COST[lv];
    }
    canBuild(k) { return this.phase === 'castle' && this.buildCost(k) != null && this.gold >= this.buildCost(k); }
    buildAt(k) { // 성 칸: 금으로 올리기
      if (!this.canBuild(k)) return false;
      this.gold -= this.buildCost(k); this._build(k); return true;
    }
    buildFree(k) { // 영지 정비: 막 끝 무료 1단계
      if (this.phase !== 'domain' || this.buildCost(k) == null) return false;
      this._build(k); this._nextAct(); return true;
    }
    _build(k) {
      this.castle[k] += 1; const lv = this.castle[k];
      if (k === 'tenshu') { this.maxHp += V8.tenshuHp; this.hp += V8.tenshuHp; }
      if (k === 'shrine' && lv === 1) { let n = V8.shrineUp; this.deck.forEach(c => { if (n > 0 && !c.up && CARDS[c.id].house && CARDS[c.id].up) { c.up = true; n--; } }); }
      this.stats.builds = (this.stats.builds || 0) + 1;
      this._emit({ type: 'build', k, lv });
    }
    _afterBoss() { // v8: 다음 막 전에 영지 정비
      if (this.castle && Object.keys(BUILDINGS).some(k => this.bld(k) < 2)) { this.phase = 'domain'; return; }
      this._nextAct();
    }
    get maxEnergy() { return ENERGY + this.relics.filter(k => RELICS[k].rar === 'boss').length; }
    _emit(ev) { this.events.push(ev); }
    drainEvents() { const e = this.events; this.events = []; return e; }
    _note(t) { this.notes.push(t); this._emit({ type: 'note', text: t }); }
    _heal(n) { const before = this.hp; this.hp = Math.min(this.maxHp, this.hp + n); if (this.hp > before) this._emit({ type: 'heal', who: 'player', n: this.hp - before }); }
    _lose(n) { this.hp = Math.max(0, this.hp - n); this._emit({ type: 'hploss', who: 'player', n }); if (this.hp <= 0) this._die(); }
    _addCard(id, up) { this.deck.push({ id, up: !!up }); this._emit({ type: 'addcard', id }); }
    _upgradable() { return this.deck.map((c, i) => i).filter(i => !this.deck[i].up && CARDS[this.deck[i].id].up && CARDS[this.deck[i].id].rar !== 'junk'); }
    _randCard(filter, rar) {
      let list = this.pool.cards.filter(id => CARDS[id] && (!CARDS[id].house || CARDS[id].house === this.house) && (!filter || filter(id)));
      if (rar) { const l2 = list.filter(id => CARDS[id].rar === rar); if (l2.length) list = l2; }
      return pickOne(this.rng, list);
    }
    _rollRarity(elite) {
      const r = this.rng();
      if (elite) return r < 0.12 ? 'rare' : r < 0.55 ? 'uncommon' : 'common';
      return r < 0.04 ? 'rare' : r < 0.36 ? 'uncommon' : 'common';
    }
    _randRelic(rars) {
      let list = this.pool.relics.filter(k => RELICS[k] && rars.includes(RELICS[k].rar) && !this.has(k));
      const rg = this.v8 && this.region && REGIONS[this.region].relicTags;
      if (rg) { const l2 = list.filter(k => rg.includes(RELICS[k].tag)); if (l2.length) list = l2; } // v8: 지역 가보 풀
      return list.length ? pickOne(this.rng, list) : null;
    }
    _gainRelic(k) {
      if (!k) { this.gold += 30; this._note('가보가 바닥났다 — 금 +30'); return; }
      this.relics.push(k);
      if (k === 'beads') { this.maxHp += 8; this.hp += 8; }
      this._emit({ type: 'relic', id: k });
    }
    _die() { if (this.phase === 'done') return; this.hp = 0; this._finish(false); }
    _finish(win) {
      this.phase = 'done';
      this.combat = null;
      const actsCleared = win ? 3 : this.act - 1;
      const score = this.stats.floors * 5 + this.stats.elites * 15 + this.stats.bosses * 50 + (win ? 100 + this.hp : 0);
      this.result = { win, act: this.act, floor: this.floor, actsCleared, score, deckSize: this.deck.length, relics: this.relics.slice(), tags: this.tagCounts(), comebacks: this.stats.comebacks };
      this._emit({ type: 'end', win });
    }

    // ── 지도 ──
    _newAct() {
      this.map = this.v8 ? genMapV8(this.rng, this.act) : genMap(this.rng, this.act);
      if (this.v8) this.map.rows.forEach(row => row.forEach(n => { // 정찰용: 전투 칸의 적을 미리 정해 둔다(지역 부대로 마지막 부대 교체)
        if (n.type !== 'fight' && n.type !== 'elite') return;
        n.gen = this._nextEnemy(n.type === 'fight' ? 'normal' : 'elite');
        const u = GENERALS[n.gen].units.slice();
        const ru = pickOne(this.rng, REGIONS[n.region].units);
        if (V8.regionAdd && this.act >= V8.regionAdd) u.push(ru); else u[u.length - 1] = ru; // 지역 부대: regionAdd막부터 덧붙이고, 그 전에는 마지막 부대와 바꾼다
        if (this.adapt && this.adapt.tateJoin && u[u.length - 1] !== 'tate' && this.arng() < this.adapt.tateJoin) { u[u.length - 1] = 'tate'; n.adapted = 'redHi'; } // 버릇 학습: 🟥만 넣는 사람에게(방패 지휘 = 붉은 큐브 피해 −)
        if (this.adapt && this.adapt.curseAdd && this.arng() < this.adapt.curseAdd) { u[u.length - 1] = pickOne(this.arng, ['jutsu', 'taiko']); n.adapted = 'redLo'; } // 버릇 학습: 🟦만 넣는 사람에게
        n.units = u;
      }));
      this.floor = -1; this.x = null;
      this.phase = 'map';
    }
    mapChoices() {
      if (this.phase !== 'map') return [];
      if (this.floor < 0) return this.map.rows[0].map(n => n.x);
      const cur = this.map.rows[this.floor].find(n => n.x === this.x);
      return cur ? cur.next.slice() : [];
    }
    nodeAt(y, x) { const row = this.map.rows[y]; return row ? row.find(n => n.x === x) : null; }
    travel(x) {
      if (!this.mapChoices().includes(x)) return false;
      if (this.v8) { // 버릇 신호: 전투 칸이 둘 이상일 때 가장 약한(정찰로 보인) 적을 골랐나
        const risk = n => GENERALS[n.gen].hp + n.units.reduce((a, u) => a + UNITS[u].hp, 0);
        const fs = this.mapChoices().map(nx => this.nodeAt(this.floor + 1, nx)).filter(n => n && n.gen);
        const me = this.nodeAt(this.floor + 1, x);
        if (fs.length >= 2 && me && me.gen) { this.hb.scN += 1; if (risk(me) <= Math.min(...fs.map(risk))) this.hb.sc += 1; }
      }
      this.floor += 1; this.x = x;
      this.stats.floors += 1;
      const node = this.nodeAt(this.floor, x);
      this.region = node.region || null;
      this._emit({ type: 'travel', floor: this.floor, x, node: node.type });
      if (this.v8 && node.gen) { this.room = node.type; this._startCombat(node.gen, node.type === 'fight' ? 'fight' : 'elite', node.units); return true; }
      this._enter(node.type);
      return true;
    }
    _enter(type) {
      this.room = type;
      if (type === 'fight') this._startCombat(this._nextEnemy('normal'), 'fight');
      else if (type === 'elite') this._startCombat(this._nextEnemy('elite'), 'elite');
      else if (type === 'boss') this._startCombat(this._nextEnemy('boss'), 'boss');
      else if (type === 'rest') { this.phase = 'rest'; }
      else if (type === 'shop') this._openShop();
      else if (type === 'chest') { this.phase = 'chest'; this.chest = { relic: this._randRelic(['common', 'uncommon']), gold: 20 + ri(this.rng, 20), opened: false }; }
      else if (type === 'event') this._openEvent();
      else if (type === 'castle') { this.phase = 'castle'; }
    }
    _nextEnemy(kind) {
      const key = this.act + kind;
      if (!this._enemyBag[key] || !this._enemyBag[key].length) {
        const ids = Object.keys(GENERALS).filter(id => GENERALS[id].act === this.act && GENERALS[id].kind === kind);
        this._enemyBag[key] = shuffle(this.rng, ids);
      }
      return this._enemyBag[key].pop();
    }

    // ── 탑 ──
    towerCounts() {
      const t = { r: 0, R: 0, b: 0, k: 0, g: 0 };
      this.tower.forEach(c => { t[c.c] += 1; });
      return t;
    }
    // 탑 아래에서 지금 보이는 큐브(아래부터). 기본 2개 + 망루 + 이번 차례 들여다보기
    visibleBottom() {
      let n = PEEK_BASE + (this.has('lookout') ? 2 : 0) + (this.combat ? this.combat.peek : 0);
      if (this.house === 'mori') n += V8H.moriPeek;
      if (this.bld('yagura') >= 1) n += 1;
      if (this.v8) n = Math.max(1, n - (this.commands().peekCut || 0) - (this.combat ? this.combat.adPeek || 0 : 0));
      return this.tower.slice(0, n);
    }
    _insert(cube, at) {
      if (this.house === 'tokugawa' && (cube.c === 'r' || cube.c === 'R' || cube.c === 'b')) cube.t = this._clock;
      if (at === 'bottom') this.tower.unshift(cube);
      else if (at === 'top') this.tower.push(cube);
      else this.tower.splice(ri(this.trng, this.tower.length + 1), 0, cube);
      if (this.combat) this.combat.put += 1;
    }
    // 이번 차례 끝에 쏟아질 수
    dropCount() {
      const c = this.combat; if (!c) return 0;
      if (c.dump) return this.tower.length;
      return Math.min(this.tower.length, Math.max(0, c.put + c.shake - (c.hold || 0)));
    }

    // ── 전투 ──
    // v8 정찰: 다음 두 층까지 전투 칸의 적(장수·부대)이 보인다
    scout(y, x) {
      if (!this.v8 || this.phase === 'done') return null;
      if (y <= this.floor || y > this.floor + 2) return null;
      const n = this.nodeAt(y, x);
      if (!n || !n.gen) return null;
      const units = n.units.slice();
      if (this.adapt && this.adapt.scoutHide) for (let k = 0; k < this.adapt.scoutHide && k < units.length; k++) units[(y * 7 + x + k) % units.length] = '?'; // 버릇 학습: 정찰대로만 가는 사람에게
      return { gen: n.gen, units, hidden: units.includes('?') };
    }
    _startCombat(genId, kind, unitsOverride) {
      const G = GENERALS[genId];
      const hpM = this.diff.hp * (this.act === 1 && kind === 'fight' && this.floor <= 1 ? 0.85 : 1);
      const foes = [];
      const mk = (role, id, def, hp) => ({ role, id, name: def.name, hp, maxHp: hp, block: 0, status: {}, moveIdx: 0, intent: null, alive: true });
      const actM = this.v8 ? V8.actHp[this.act - 1] : 1;
      foes.push(mk('general', genId, G, Math.round(G.hp * hpM * (this.v8 ? V8.genHp * actM * (kind === 'boss' ? V8.bossHp : 1) : 1))));
      let groups = null;
      const ad = this.v8 && kind !== 'boss' ? this.adapt : null; // 버릇 학습(보스 제외)
      const adNote = [[], [], [], []]; // 무리별 대응 설명(👁)
      if (ad && ad.tateAdd && this.arng() < ad.tateAdd) { const u = (unitsOverride || G.units).slice(); if (u[0] !== 'tate') { u[0] = 'tate'; unitsOverride = u; adNote[0].push('본진에 방패병'); } }
      if (this.v8) { // 무리: 본진(장수 + 첫 부대) · 별동대(나머지 부대 1~3기씩). 잔당은 생기지 않는다(무리를 모두 물리쳐야 끝).
        this.stragglers = [];
        groups = [];
        splitHordes(unitsOverride || G.units).forEach((ids, gi) => {
          const members = gi === 0 ? [0] : [];
          ids.forEach(u => { members.push(foes.length); foes.push(mk('unit', u, UNITS[u], Math.round(UNITS[u].hp * hpM * actM * V8.unitHp))); });
          if (!members.length) return;
          let leader = members[0];
          if (gi > 0) members.forEach(k => { if (unitPower(foes[k].id) > unitPower(foes[leader].id)) leader = k; });
          const same = ids.length > 1 && ids.every(u => u === ids[0]);
          groups.push({ leader, members, name: gi === 0 ? G.name : ids.length === 1 ? UNITS[ids[0]].name : same ? UNITS[ids[0]].name + ' 무리' : '별동대' });
        });
        groups.forEach((gr, gi) => gr.members.forEach(k => { foes[k].g = gi; }));
        if (ad && ad.sideHp) groups.forEach((gr, gi) => { if (gi > 0) { gr.members.forEach(k => { const f = foes[k]; f.hp = f.maxHp = Math.round(f.maxHp * (1 + ad.sideHp)); }); adNote[gi].push(`HP +${Math.round(ad.sideHp * 100)}%`); } });
        if (ad && ad.sideCmd) groups.forEach((gr, gi) => { if (gi > 0 && gr.members.length > 1) adNote[gi].push(`지휘 +${Math.round(ad.sideCmd * 100)}%`); });
      } else (unitsOverride || G.units).forEach(u => foes.push(mk('unit', u, UNITS[u], Math.round(UNITS[u].hp * hpM * actM))));
      if (this.v8 && kind !== 'boss' && this.stragglers.length) {
        this.stragglers.forEach(u => { const f = mk('unit', u, UNITS[u], Math.max(1, Math.round(UNITS[u].hp * hpM * actM * V8.stragglerHp))); f.straggler = true; foes.push(f); });
        this.stragglers = [];
      }
      // 부대마다 시작 행동을 어긋나게(같은 부대 둘이 똑같이 움직이지 않게)
      foes.forEach((f, i) => { const mv = f.role === 'general' ? G.moves : UNITS[f.id].moves; f.moveIdx = (i + ri(this.rng, 2)) % mv.length; });
      foes[0].moveIdx = 0;
      if (ad && groups) {
        if (ad.guardOpen) groups.forEach((gr, gi) => {
          const f = foes[gr.leader], mv = f.role === 'general' ? G.moves : UNITS[f.id].moves;
          const k = mv.findIndex(m => m.block || m.guardGen);
          if (k >= 0 && this.arng() < ad.guardOpen) { f.moveIdx = k; adNote[gi].push('막기로 시작'); }
        });
        if (ad.mainBlock) { foes[0].block += ad.mainBlock; adNote[0].push(`시작 방어 +${ad.mainBlock}`); }
        if (ad.sideBlock) groups.forEach((gr, gi) => { if (gi > 0) { foes[gr.leader].block += ad.sideBlock; adNote[gi].push(`시작 방어 +${ad.sideBlock}`); } });
        if (ad.guardBlock) groups.forEach((gr, gi) => { foes[gr.leader].block += ad.guardBlock; adNote[gi].push(`막기 자세 +${ad.guardBlock}`); });
        groups.forEach((gr, gi) => { if (adNote[gi].length) gr.adapt = adNote[gi]; });
      }
      const draw = shuffle(this.rng, this.deck.map(c => ({ uid: this._uid++, id: c.id, up: c.up })));
      this.combat = { kind, gen: genId, foes, groups, target: this.v8 ? 0 : Math.min(1, foes.length - 1), hand: [], draw, discard: [], exhaust: [], powers: [], block: 0, energy: 0, status: {}, turn: 0, played: 0, put: 0, shake: 0, peek: 0, dump: false, trickFree: false, won: false, hpLow: this.hp, lastDrop: [], cut: [] };
      if (ad) { this.combat.sideCmd = ad.sideCmd || 0; this.combat.adPeek = ad.peekCut || 0; }
      this.combat.longAt = V8.longFight - (ad ? ad.longFight || 0 : 0); // 지구전 시작 차례
      this.phase = 'combat';
      this._emit({ type: 'combat', gen: genId, kind });
      const c = this.combat;
      if (this.has('whetstone')) c.status.str = (c.status.str || 0) + 1;
      if (this.has('tiger') && (kind === 'elite' || kind === 'boss')) c.status.str = (c.status.str || 0) + 2;
      if (this.has('plate')) c.block += 10;
      if (this.has('broom')) { let n = 3; this.tower = this.tower.filter(x => !(x.c === 'g' && n-- > 0)); }
      if (this.has('cord')) { this.tower.push({ c: 'R' }, { c: 'R' }); }
      if (this.has('mist')) for (let i = 0; i < 4; i++) this.tower.splice(ri(this.trng, this.tower.length + 1), 0, { c: 'g' });
      if (this.has('arrows')) (this.v8 ? groups.map(x => x.leader) : foes.map((f, i) => i)).forEach(i => this._hitFoe(i, 4, 'arrows'));
      if (this.house === 'uesugi') c.block += V8H.gunshin;
      if (c.block > 0) c.keepBlock = true; // 전투 시작 방어(철갑 조각·군신)가 첫 차례에 지워지지 않게 (v7도 2026-12-13 고침, 황금 기준 다시 뜸)
      if (this.house === 'tokugawa') { for (let k = 0; k < V8H.tgBlue; k++) this.tower.push({ c: 'b', t: this._clock }); }
      c.oniGain = 0;
      this._startTurn();
    }
    // v7: 살아 있는 적 번호 · v8: 살아 있는 무리의 무리장 번호(대상은 무리 하나)
    alive() {
      const c = this.combat; if (!c) return [];
      if (c.groups) return c.groups.map(x => x.leader).filter(i => c.foes[i].alive);
      return c.foes.map((f, i) => i).filter(i => c.foes[i].alive);
    }
    leaderOf(i) { const c = this.combat; return c && c.groups && c.foes[i] ? c.groups[c.foes[i].g].leader : i; }
    // 무리 합계(HP·최대 HP·방어). v7에서는 그 적 하나
    hordeOf(i) {
      const c = this.combat; if (!c || !c.foes[i]) return null;
      const ids = c.groups ? c.groups[c.foes[i].g].members : [i];
      const live = ids.filter(k => c.foes[k].alive);
      return { gi: c.groups ? c.foes[i].g : i, leader: this.leaderOf(i), members: ids, alive: live.length > 0, hp: live.reduce((a, k) => a + c.foes[k].hp, 0), maxHp: ids.reduce((a, k) => a + c.foes[k].maxHp, 0), block: live.reduce((a, k) => a + c.foes[k].block, 0) };
    }
    setTarget(i) {
      const c = this.combat; if (!c || !c.foes[i]) return false;
      i = this.leaderOf(i);
      if (!c.foes[i].alive) return false;
      c.target = i; return true;
    }
    _fixTarget() {
      const c = this.combat;
      if (c.foes[c.target] && c.foes[c.target].alive) return;
      c.target = c.foes[0].alive ? 0 : (this.alive()[0] != null ? this.alive()[0] : 0);
    }
    _isLead(i) { const c = this.combat; return c.groups ? c.groups[c.foes[i].g].leader === i : i === 0; }
    // 전투가 끝났나: v7은 장수가 쓰러지면, v8은 무리를 모두 물리치면
    _foesDown() { const c = this.combat; return c.groups ? c.foes.every(f => !f.alive) : !c.foes[0].alive; }
    // v8: 무리 HP 회복(쓰러진 부대원은 돌아오지 않음, 무리장부터)
    _healHorde(i, n) {
      const c = this.combat, gr = c.groups[c.foes[i].g];
      let left = n;
      [gr.leader].concat(gr.members.filter(k => k !== gr.leader)).forEach(k => { const f = c.foes[k]; if (!f.alive || left <= 0) return; const h = Math.min(left, f.maxHp - f.hp); f.hp += h; left -= h; });
      return n - left;
    }
    _moveOf(f) {
      const mv = f.role === 'general' ? GENERALS[f.id].moves : UNITS[f.id].moves;
      return mv[f.moveIdx % mv.length];
    }
    // v8 지휘: 무리 안의 살아 있는(끊기지 않은) 부대원이 그 무리장에게 주는 힘의 합. v7에서는 빈 객체.
    // gi: 그 무리 안의 지휘만(무리장이 받음) · 생략하면 모든 무리 합(그림자처럼 무리 밖에 미치는 것용)
    commands(gi) {
      const out = {}, c = this.combat;
      if (!this.v8 || !c) return out;
      c.foes.forEach((f, i) => {
        if (this._isLead(i) || !f.alive || c.cut.includes(i)) return;
        if (gi != null && f.g !== gi) return;
        const cm = COMMANDS[f.id]; if (!cm) return;
        const mul = V8.cmdMul + (f.g > 0 && c.sideCmd ? c.sideCmd : 0); // 버릇 학습: 별동대부터 치는 사람에게 별동대 지휘 +
        for (const k of Object.keys(cm)) if (typeof cm[k] === 'number') out[k] = (out[k] || 0) + (CMD_SCALE[k] ? Math.round(cm[k] * mul) : cm[k]);
      });
      return out;
    }
    // 부대의 검은 큐브 1개 피해(사기·위축·난이도 반영). 화면·봇용
    cubeDmg(i) {
      const c = this.combat, f = c.foes[i]; if (!f || !f.intent) return 0;
      let d = (f.intent.dmg || 0) + (f.status.rally || 0) + this.diff.dmg;
      if (this.v8) { d += V8.actDmg[this.act - 1]; if (f.role === 'unit') d = Math.max(1, d + V8.unitDmg); if (this._isLead(i)) d += this.commands(f.g).genDmg || 0; }
      if (f.status.weak) d -= 2;
      if (this.has('helmet')) d -= 1;
      return Math.max(0, d);
    }
    _startTurn() {
      const c = this.combat;
      c.turn += 1; c.played = 0; c.put = 0; c.shake = 0; c.peek = 0; c.dump = false; c.trickFree = this.has('abacus');
      if (!c.status.iron && !c.keepBlock) c.block = 0;
      c.keepBlock = false;
      if (this.house) { this._clock += 1; c.turnLog = []; c.hold = 0; c.decoy = 0; c.seki = false; c.retortUsed = false; c.atkFree = !!c.status.tenka; }
      c.energy = this.maxEnergy + (c.turn === 1 && this.has('teapot') ? 1 : 0);
      if (c.status.banner) c.status.str = (c.status.str || 0) + c.status.banner;
      // 적이 이번 차례 행동을 정하고 검은 큐브를 탑에 넣는다(차례 끝에 함께 쏟아짐)
      c.foes.forEach((f, i) => {
        if (!f.alive) { f.intent = null; return; }
        const mv = this._moveOf(f);
        f.intent = Object.assign({}, mv);
        if (mv.cubes) {
          const cm = this.v8 && this._isLead(i) ? this.commands(f.g) : {};
          const n = mv.cubes + (cm.genCubes || 0);
          if (this.v8) f.intent.cubes = n;
          for (let k = 0; k < n; k++) this._insert({ c: 'k', u: i }, k < (cm.genBottom || 0) ? 'bottom' : mv.at);
        }
      });
      if (c.status.drum) for (let k = 0; k < c.status.drum; k++) this._insert({ c: 'r' });
      if (this.house === 'takeda' && c.turn === 1) for (let k = 0; k < V8H.takedaRed; k++) this._insert({ c: 'r' }, 'bottom');
      if (c.turn === 1 && this.bld('heiei')) for (let k = 0; k < this.bld('heiei'); k++) this._insert({ c: 'r' }, 'bottom'); // 병영
      if (c.turn === 1 && this.bld('yagura') >= 2) { // 망루 2단계: 쐐기 1 (보이는 것 먼저)
        const vis = this.visibleBottom().length; let n = 1;
        for (let k = 0; k < vis && n > 0; k++) if (this.tower[k].c === 'k') { this.tower[k] = { c: 'g' }; n--; }
        for (let k = 0; k < this.tower.length && n > 0; k++) if (this.tower[k].c === 'k') { this.tower[k] = { c: 'g' }; n--; }
      }
      if (c.groups && c.turn > c.longAt) c.shake += c.turn - c.longAt; // 지구전: 오래 끌면 탑이 흔들려 더 쏟아진다
      let n = HAND + (c.turn === 1 && this.has('teapot') ? 0 : 0);
      this._draw(n);
      this._emit({ type: 'turn', turn: c.turn });
    }
    _draw(n) {
      const c = this.combat;
      for (let i = 0; i < n; i++) {
        if (c.hand.length >= HAND_MAX) break;
        if (!c.draw.length) {
          if (!c.discard.length) break;
          c.draw = shuffle(this.rng, c.discard); c.discard = [];
          this._emit({ type: 'reshuffle' });
        }
        c.hand.push(c.draw.pop());
      }
    }
    costOf(card) {
      const s = cardStat(card.id, card.up);
      if (this.combat && this.combat.trickFree && s.tag === 'trick' && s.cost > 0) return 0;
      if (this.combat && this.combat.atkFree && s.type === 'atk' && s.cost > 0) return 0;
      return s.cost;
    }
    canPlay(i) {
      const c = this.combat; if (!c || this.phase !== 'combat') return false;
      const card = c.hand[i]; if (!card) return false;
      const s = cardStat(card.id, card.up);
      if (s.type === 'junk' || s.cost < 0) return false;
      return this.costOf(card) <= c.energy;
    }
    directDmg(base) {
      const c = this.combat; if (!c) return base;
      const f = c.foes[c.target];
      let d = base + (c.status.str || 0) + (this.house === 'uesugi' && c.target === 0 ? V8H.kenshin : 0);
      if (f && f.status.vuln) d = Math.floor(d * 1.5);
      return d;
    }
    redValue(heavy) { const c = this.combat; return (RED_DMG + (c ? (c.status.str || 0) : 0) + (this.house === 'shimazu' && this.hp <= this.maxHp * V8H.shimazuAt ? V8H.shimazu : 0)) * (heavy ? 2 : 1); }
    // 가문 법칙을 지금 상황에 적용한 카드 수치(쓰기 전에 화면·봇도 같은 값을 본다). 가문 없는 판에서는 cardStat 그대로.
    playStat(card) {
      const s = cardStat(card.id, card.up);
      const c = this.combat;
      if (!this.house || !c || !s.house) return s;
      const add = o => { for (const k of Object.keys(o)) { if (typeof o[k] === 'number' && k !== 'heavyize') s[k] = (s[k] || 0) + o[k]; else s[k] = o[k]; } };
      const log = c.turnLog || [];
      const atks = log.filter(x => x.type === 'atk').length;
      s.kw = [];
      if (s.rapid && atks) { s.red = (s.red || 0) + Math.min(3, atks) * s.rapid; s.kw.push('연사'); }
      if (s.rapidAll && atks) { s.dmgAll += Math.min(3, atks) * s.rapidAll; s.kw.push('연사'); }
      if (s.mark && log.length && log[log.length - 1].mark === MARK_PREV[s.mark]) { add(s.chain || {}); s.chained = true; s.kw.push('연계'); }
      if (s.duel && c.target === 0) { add(s.duel); s.kw.push('본진 겨냥'); }
      if (s.sp === 'duel') s.kw.push('본진 겨냥');
      if (s.sp === 'desperate' && this.hp * 2 <= this.maxHp) { s.heavy = (s.heavy || 0) + s.red; s.red = 0; }
      const mineVis = () => {
        const nb = s.at === 'bottom' ? (s.red || 0) + (s.heavy || 0) + (s.blue || 0) : 0;
        const vis = this.visibleBottom().length;
        const after = Array(nb).fill({ c: 'r' }).concat(this.tower).slice(0, vis);
        return after.filter(x => x.c === 'r' || x.c === 'R' || x.c === 'b').length;
      };
      if (s.sp === 'oath') s.block = 2 * mineVis();
      if (s.trio && mineVis() >= 3) { add(s.trio); s.trioOn = true; s.kw.push('세 화살'); }
      if (s.sp === 'dream') s.dmg = 3 * this.tower.filter(x => x.c === 'r' || x.c === 'R' || x.c === 'b').length;
      return s;
    }
    blueValue() { const c = this.combat; return BLUE_BLOCK + (c ? (c.status.dex || 0) : 0); }
    cardCtx() { return this.combat ? { directDmg: b => this.directDmg(b) } : null; }

    _hitFoe(i, n, src) {
      const c = this.combat, f = c.foes[i];
      if (!f || !f.alive) return 0;
      if (c.groups) { // v8 무리: 방어는 무리 합으로 막고, 피해는 부대원부터 차례로(무리장은 맨 나중)
        const gr = c.groups[f.g], order = gr.members.filter(k => k !== gr.leader).concat(gr.leader);
        let absorbed = 0, rem = n;
        for (const k of order.slice().reverse()) { const o = c.foes[k]; if (!o.alive || rem <= 0) continue; const a = Math.min(o.block, rem); o.block -= a; rem -= a; absorbed += a; }
        this._emit({ type: 'dmg', who: 'foe', i: gr.leader, n: rem, blocked: absorbed, src });
        for (const k of order) {
          const o = c.foes[k]; if (!o.alive || rem <= 0) continue;
          const d = Math.min(rem, o.hp); o.hp -= d; rem -= d;
          if (o.hp <= 0 && k === gr.leader && c.firstWipe == null && c.groups.length >= 2) c.firstWipe = f.g; // 버릇 신호: 먼저 무너뜨린 무리
          if (o.hp <= 0) { o.hp = 0; o.alive = false; this._emit({ type: 'rout', i: k, lead: gr.leader, wiped: k === gr.leader, general: o.role === 'general' }); }
        }
        return n - absorbed;
      }
      const absorbed = Math.min(f.block, n); f.block -= absorbed;
      const dealt = n - absorbed; f.hp -= dealt;
      this._emit({ type: 'dmg', who: 'foe', i, n: dealt, blocked: absorbed, src });
      if (f.hp <= 0) {
        f.hp = 0; f.alive = false;
        this._emit({ type: 'rout', i, general: f.role === 'general' });
      }
      return dealt;
    }
    _gainBlock(n) {
      this.combat.block += n;
      this._emit({ type: 'block', who: 'player', n });
    }
    play(i, target) {
      if (!this.canPlay(i)) return false;
      const c = this.combat;
      if (target != null) this.setTarget(target);
      this._fixTarget();
      if (this.house && CARDS[c.hand[i].id].sp === 'duel') this.setTarget(0); // 일기토: 본진(장수의 무리)으로
      const cost = this.costOf(c.hand[i]);
      const s = this.playStat(c.hand[i]);
      const card = c.hand.splice(i, 1)[0];
      if (s.tag === 'trick' && c.trickFree && s.cost > 0) c.trickFree = false;
      if (this.house && s.type === 'atk' && c.atkFree && s.cost > 0) c.atkFree = false;
      if (this.house) { c.turnLog.push({ id: card.id, type: s.type, mark: s.mark || null }); if (s.kw && s.kw.length) s.kw.forEach(kw => this._emit({ type: 'kw', kw, id: card.id })); }
      c.energy -= cost;
      this._emit({ type: 'play', id: card.id, up: card.up, uid: card.uid });
      if (s.hpLoss) { this._lose(s.hpLoss); if (this.phase !== 'combat') return true; }
      if (s.energy) c.energy += s.energy;
      // 탑에 큐브 넣기
      this.hb.red += (s.red || 0) + (s.heavy || 0); this.hb.blue += s.blue || 0; if (s.tag) this.hb.tags[s.tag] = (this.hb.tags[s.tag] || 0) + 1; // 버릇 신호
      for (let k = 0; k < (s.red || 0); k++) this._insert(s.wheel ? { c: 'r', wheel: true } : { c: 'r' }, s.at);
      for (let k = 0; k < (s.heavy || 0); k++) this._insert({ c: 'R' }, s.at);
      for (let k = 0; k < (s.blue || 0); k++) this._insert({ c: 'b' }, s.at);
      if (s.red || s.heavy || s.blue) this._emit({ type: 'insert', red: s.red || 0, heavy: s.heavy || 0, blue: s.blue || 0, at: s.at || 'mid' });
      // 탑 다루기
      if (s.shake) c.shake += s.shake;
      if (s.peek) c.peek += s.peek;
      if (s.dump) c.dump = true;
      if (s.wedge) {
        let n = s.wedge; const vis = this.visibleBottom().length;
        for (let k = 0; k < vis && n > 0; k++) if (this.tower[k].c === 'k') { this.tower[k] = { c: 'g' }; n--; }
        // 보이는 곳에 없으면 탑 아래쪽부터 찾아서
        for (let k = 0; k < this.tower.length && n > 0; k++) if (this.tower[k].c === 'k') { this.tower[k] = { c: 'g' }; n--; }
        this._emit({ type: 'tower', what: 'wedge' });
      }
      if (s.lift) {
        let n = s.lift; const moved = [];
        for (let k = 0; k < this.tower.length && n > 0; k++) if (this.tower[k].c === 'k') { moved.push(this.tower.splice(k, 1)[0]); k--; n--; }
        this.tower.push(...moved);
        this._emit({ type: 'tower', what: 'lift' });
      }
      if (s.convertGray) { let n = s.convertGray; for (let k = 0; k < this.tower.length && n > 0; k++) if (this.tower[k].c === 'g') { this.tower[k] = { c: 'r' }; n--; } this._emit({ type: 'tower', what: 'scheme' }); }
      if (s.traitor) { let n = s.traitor; for (let k = 0; k < this.tower.length && n > 0; k++) if (this.tower[k].c === 'k') { this.tower[k] = { c: 'r' }; n--; } this._emit({ type: 'tower', what: 'traitor' }); }
      if (s.signal) { const hv = this.tower.filter(x => x.c === 'R'); this.tower = hv.concat(this.tower.filter(x => x.c !== 'R')); this._emit({ type: 'tower', what: 'signal' }); }
      // 가문 특수
      if (this.house) {
        if (s.heavyize) { let n = s.heavyize; for (let k = 0; k < this.tower.length && n > 0; k++) if (this.tower[k].c === 'r') { this.tower[k] = Object.assign({}, this.tower[k], { c: 'R' }); n--; } }
        if (s.sp === 'raku') this.gold += 12;
        if (s.sp === 'naga' && c.turnLog.filter(x => x.type === 'atk').length >= 3) { c.energy += 1; this._emit({ type: 'kw', kw: '연사', id: card.id }); }
        if (s.sp === 'fuurin' && s.chained) {
          const L = c.turnLog; const seq = ['풍', '림', '화', '산'];
          if (L.length >= 4 && seq.every((m, k) => L[L.length - 4 + k].mark === m)) { c.energy += 1; this._emit({ type: 'kw', kw: '풍림화산', id: card.id }); }
        }
        if (s.keep) c.keepBlock = true;
        if (s.chained && s.mark === '산' && c.status.mtn) this._gainBlock(c.status.mtn);
        if (s.breakBlock && c.foes[0].alive) { if (c.groups) c.groups[0].members.forEach(k => { c.foes[k].block = 0; }); else c.foes[0].block = 0; }
        if (s.sp === 'duel') {
          const order = ['tate', 'yari', 'sohei', 'teppo', 'yumi', 'kiba', 'taiko', 'jutsu', 'shinobi', 'sanzoku'];
          const cand = c.foes.map((f, k) => ({ f, k })).filter(({ f, k }) => !this._isLead(k) && f.alive && !c.cut.includes(k) && COMMANDS[f.id]);
          cand.sort((a, b) => order.indexOf(a.f.id) - order.indexOf(b.f.id));
          if (cand.length) { c.cut.push(cand[0].k); this._emit({ type: 'cut', i: cand[0].k }); }
        }
        if (s.sp === 'decoy') c.decoy += 1;
        if (s.sp === 'hold') c.hold += 2;
        if (s.sp === 'seki') c.seki = true;
        if (s.sp === 'ally') { let n = 2; for (let k = 0; k < this.tower.length && n > 0; k++) if (this.tower[k].c === 'g') { this.tower[k] = { c: 'b', t: this._clock }; n--; } }
      }
      // 확정 효과
      if (s.block != null) this._gainBlock(s.block + (c.status.dex || 0));
      if (s.special === 'bash') this._hitFoe(c.target, this.directDmg(c.block), s.id);
      if (s.dmg != null) this._hitFoe(c.target, this.directDmg(s.dmg), s.id);
      if (s.dmgAll != null) { if (c.groups) this.alive().forEach(k => this._hitFoe(k, s.dmgAll + (c.status.str || 0), s.id)); else c.foes.forEach((f, k) => { if (f.alive) this._hitFoe(k, s.dmgAll + (c.status.str || 0), s.id); }); }
      const tf = c.foes[c.target];
      if (tf && tf.alive && !(this.v8 && this.commands(tf.g).ward)) {
        const hit = c.groups && V8.hordeDebuff ? c.groups[tf.g].members.map(k => c.foes[k]).filter(o => o.alive) : [tf]; // v8: 무리 전체에
        if (s.vuln) { hit.forEach(o => { o.status.vuln = (o.status.vuln || 0) + s.vuln; }); this._emit({ type: 'status', who: 'foe', i: c.target, id: 'vuln', n: s.vuln }); }
        if (s.weak) { hit.forEach(o => { o.status.weak = (o.status.weak || 0) + s.weak; }); this._emit({ type: 'status', who: 'foe', i: c.target, id: 'weak', n: s.weak }); }
      }
      if (s.str) { c.status.str = (c.status.str || 0) + s.str; this._emit({ type: 'status', who: 'player', id: 'str', n: s.str }); }
      if (s.heal) this._heal(s.heal);
      if (s.power) { c.status[s.power.id] = (c.status[s.power.id] || 0) + s.power.n; this._emit({ type: 'status', who: 'player', id: s.power.id, n: s.power.n }); }
      if (s.draw) this._draw(s.draw);
      c.played += 1;
      if (s.type === 'power') c.powers.push(card);
      else if (s.exhaust) c.exhaust.push(card);
      else c.discard.push(card);
      this._fixTarget();
      if (this._foesDown()) this._winCombat();
      return true;
    }

    // 차례 끝: 탑이 쏟아지고(푸른 → 붉은 → 검은 순), 적의 나머지 행동, 다음 차례
    endTurn() {
      if (this.phase !== 'combat') return false;
      const c = this.combat;
      c.discard.push(...c.hand); c.hand = [];
      this.hb.turns += 1; if (c.peek > 0) this.hb.peekT += 1; // 버릇 신호
      this._fixTarget();
      const K = this.dropCount();
      // 쏟기 전에: 거북 등껍질(방어 없으면 6), 잠복 진지(쏟고 남을 내 큐브 1개당 방어)
      if (this.has('shell') && c.block === 0) this._gainBlock(6);
      if (c.status.lurk) { const mine = this.tower.slice(K).filter(x => x.c === 'r' || x.c === 'R' || x.c === 'b').length; if (mine) this._gainBlock(mine * c.status.lurk); }
      const drop = this.tower.splice(0, K);
      c.lastDrop = drop.slice();
      this.stats.drops += 1;
      this._emit({ type: 'drop', cubes: drop.map(x => Object.assign({}, x)), left: this.tower.length });
      // 푸른: 방어
      const blues = drop.filter(x => x.c === 'b').length;
      if (blues) this._gainBlock(blues * this.blueValue());
      const aged = x => this.house === 'tokugawa' && x.t != null && x.t < this._clock;
      if (this.house === 'tokugawa') { const ab = drop.filter(x => x.c === 'b' && aged(x)).length; if (ab) { this._gainBlock(ab * V8H.aged * (c.seki ? 2 : 1)); this._emit({ type: 'kw', kw: '묵힘' }); } }
      let wheelAt = null;
      // 붉은: 대상에게
      for (const cube of drop) {
        if (cube.c !== 'r' && cube.c !== 'R') continue;
        this._fixTarget();
        const f = c.foes[c.target];
        if (!f || !f.alive) break;
        let tgt = c.target;
        if (cube.wheel) { // 차륜진: 떨어질 때마다 다음 살아 있는 적으로
          const al = this.alive();
          if (wheelAt == null) wheelAt = al.indexOf(c.target);
          tgt = al[((wheelAt % al.length) + al.length) % al.length]; wheelAt += 1;
        }
        const ff = c.foes[tgt];
        let d = this.redValue(cube.c === 'R');
        if (aged(cube)) { d += V8H.aged * (c.seki ? 2 : 1); this._emit({ type: 'kw', kw: '묵힘' }); }
        if (tgt === 0 && c.status.kenshin) d += c.status.kenshin;
        if (ff.status.vuln) d = Math.floor(d * 1.5);
        if (this.v8) { const cut = this.commands(ff.g).redCut || 0; if (cut) d = Math.max(1, d - cut * (cube.c === 'R' ? 2 : 1)); }
        this._hitFoe(tgt, d, cube.c);
        if (this._foesDown()) { this._winCombat(); return true; }
      }
      // 검은: 그 부대가 나를 친다
      for (const cube of drop) {
        if (cube.c !== 'k') continue;
        const f = c.foes[cube.u];
        if (!f || !f.alive || !f.intent) continue;
        const d = this.cubeDmg(cube.u);
        const absorbed = Math.min(c.block, d); c.block -= absorbed;
        const dealt = d - absorbed;
        this.hp = Math.max(0, this.hp - dealt);
        this._emit({ type: 'dmg', who: 'player', n: dealt, blocked: absorbed, from: cube.u });
        if (this.house && d > 0) {
          let moves = c.decoy || 0;
          if (this.house === 'shimazu' && !c.retortUsed) { moves += 1; c.retortUsed = true; }
          for (let k = 0; k < moves; k++) {
            const j = this.tower.findIndex(x => x.c === 'R');
            if (j > 0) { this.tower.unshift(this.tower.splice(j, 1)[0]); this._emit({ type: 'kw', kw: '되치기' }); }
            else if (j < 0 && this.house === 'shimazu' && V8H.retortHide) { this.tower.push({ c: 'R' }); this._emit({ type: 'kw', kw: '되치기' }); } // 숨길 게 없으면 맨 위에 하나 숨긴다
          }
          if (c.status.oniwrath && c.oniGain < c.status.oniwrath) { c.oniGain += 1; c.status.str = (c.status.str || 0) + 1; this._emit({ type: 'kw', kw: '되치기' }); }
        }
        if (absorbed === d && d > 0 && c.status.counter) { this._hitFoe(cube.u, c.status.counter, 'counter'); if (this._foesDown()) { this._winCombat(); return true; } }
        if (this.hp <= 0) { this._die(); return true; }
      }
      c.hpLow = Math.min(c.hpLow, this.hp);
      // 적의 큐브 밖 행동
      c.foes.forEach((f, i) => {
        if (!f.alive || !f.intent) return;
        const it = f.intent;
        const gi = c.groups ? this.leaderOf(i) : 0, gen = c.foes[gi]; // v8: 엄호·회복은 자기 무리의 무리장에게
        f.block = 0;
        if (it.block) { f.block += it.block; this._emit({ type: 'block', who: 'foe', i, n: it.block }); }
        if (this.v8 && this._isLead(i)) {
          const cmd = this.commands(f.g);
          if (cmd.genBlock) { f.block += cmd.genBlock; this._emit({ type: 'block', who: 'foe', i, n: cmd.genBlock, src: 'command' }); }
          if (cmd.genHeal) { const h = this._healHorde(i, cmd.genHeal); if (h) this._emit({ type: 'heal', who: 'foe', i, n: h, src: 'command' }); }
          if (cmd.genRally && c.turn % 2 === 0) { f.status.rally = (f.status.rally || 0) + cmd.genRally; this._emit({ type: 'status', who: 'foe', i, id: 'rally', n: cmd.genRally }); }
        }
        if (it.guardGen && gen.alive) { gen.block += it.guardGen; this._emit({ type: 'block', who: 'foe', i: gi, n: it.guardGen }); }
        if (it.heal && gen.alive) { const h = c.groups ? this._healHorde(gi, it.heal) : Math.min(it.heal, gen.maxHp - gen.hp); if (!c.groups) gen.hp += h; this._emit({ type: 'heal', who: 'foe', i: gi, n: h }); }
        if (it.rally) c.foes.forEach((o, k) => { if (o.alive) { o.status.rally = (o.status.rally || 0) + it.rally; } });
        if (it.rally) this._emit({ type: 'status', who: 'foe', i, id: 'rally', n: it.rally });
        if (it.gray) { for (let k = 0; k < it.gray; k++) this.tower.splice(ri(this.trng, this.tower.length + 1), 0, { c: 'g' }); this._emit({ type: 'tower', what: 'gray' }); }
        if (it.junk) { c.discard.push({ uid: this._uid++, id: it.junk, up: false }); this._emit({ type: 'junk', id: it.junk }); }
        ['vuln', 'weak'].forEach(k => { if (f.status[k]) { f.status[k] -= 1; if (!f.status[k]) delete f.status[k]; } });
        f.moveIdx += 1;
      });
      if (c.groups && c.turn >= c.longAt) { c.foes.forEach(f => { if (f.alive) f.status.rally = (f.status.rally || 0) + 1; }); this._emit({ type: 'kw', kw: '지구전' }); } // 무리 규칙: 오래 끌면 적이 매 차례 사기 +1 (끝없는 전투 방지)
      if (c.groups && !c.looted && c.turn >= V8.lootTurn && c.foes.some(f => f.alive && COMMANDS[f.id] && COMMANDS[f.id].loot)) { c.looted = true; this._emit({ type: 'kw', kw: '약탈' }); }
      this._emit({ type: 'endturn' });
      this._startTurn();
      return true;
    }
    _winCombat() {
      const c = this.combat;
      if (!c || c.won) return;
      c.won = true;
      this.stats.kills += 1;
      if (this.v8) { this.hb.fights += 1; if (c.turn > 6) this.hb.long += 1; if (c.firstWipe != null) { this.hb.mfN += 1; if (c.firstWipe === 0) this.hb.mf += 1; } } // 버릇 신호
      if (this.bld('tenshu') >= 2) this._heal(V8.tenshuWinHeal); // 천수각 2단계
      if (c.kind === 'elite') this.stats.elites += 1;
      if (c.kind === 'boss') this.stats.bosses += 1;
      if (c.hpLow <= this.maxHp * 0.25) this.stats.comebacks += 1;
      this._emit({ type: 'win', gen: c.gen, kind: c.kind });
      // 탑 정리: 적의 검은 큐브는 흙먼지(회색)가 되고, 회색은 GRAY_KEEP개만 남는다. 내 큐브는 다음 전투까지 탑에 걸려 있다.
      this.tower = this.tower.map(x => (x.c === 'k' ? { c: 'g' } : x));
      let grays = this.tower.filter(x => x.c === 'g').length;
      this.tower = this.tower.filter(x => !(x.c === 'g' && grays-- > GRAY_KEEP));
      const doubts = [...c.hand, ...c.draw, ...c.discard, ...c.exhaust].filter(x => x.id === 'doubt').length;
      const had = this.deck.filter(x => x.id === 'doubt').length;
      for (let i = had; i < doubts; i++) this.deck.push({ id: 'doubt', up: false });
      if (this.has('charm')) this._heal(6);
      // v8: 살아남은 부대는 잔당이 되어 다음 전투에 합류, 부대를 모두 잡았으면 완승, 산적이 살아 있으면 약탈
      let v8r = null;
      if (this.v8) {
        // 무리 규칙: 무리를 모두 물리쳐야 끝나므로 잔당·완승은 없다. 약탈은 산적이 lootTurn차례 끝까지 살아 있었을 때
        const loot = !!c.looted;
        v8r = { flawless: false, loot, fled: 0, silver: c.status.silver || 0 };
        this._emit({ type: 'aftermath', flawless: v8r.flawless, loot, fled: v8r.fled });
      }
      this.combat = null;
      if (c.kind === 'boss' && this.act >= ACTS) { this._finish(true); return; }
      this._makeReward(c.kind, v8r);
    }

    // ── 보상 ──
    _cardOffer(n, elite, forceRar) {
      const out = [];
      let guard = 0;
      if (this.house && n > 0 && !forceRar && this.rng() < (this.bld('shrine') >= 2 ? 0.7 : 0.4)) {
        const hp = HOUSES[this.house].pool;
        const id = pickOne(this.rng, hp);
        out.push({ id, up: this.act >= 2 && this.rng() < 0.12 * (this.act - 1) });
      }
      while (out.length < n && guard++ < 100) {
        const rar = forceRar || this._rollRarity(elite);
        const id = this._randCard(cid => !['start', 'junk'].includes(CARDS[cid].rar) && !out.some(o => o.id === cid), rar);
        if (id && !out.some(o => o.id === id)) out.push({ id, up: this.act >= 2 && this.rng() < 0.12 * (this.act - 1) });
      }
      return out;
    }
    _makeReward(kind, v8r) {
      let gold = kind === 'boss' ? 95 + ri(this.rng, 10) : kind === 'elite' ? 30 + ri(this.rng, 11) : 12 + ri(this.rng, 9);
      if (this.has('coins')) gold = Math.floor(gold * 1.5);
      if (v8r && v8r.flawless) gold = Math.floor(gold * V8.flawlessGold);
      if (v8r && v8r.loot) gold = Math.floor(gold * V8.lootGold);
      if (this.house === 'oda') gold = Math.floor(gold * V8H.odaGold);
      if (this.v8 && this.region && REGIONS[this.region].gold) gold = Math.floor(gold * REGIONS[this.region].gold);
      if (this.house === 'mori') gold += 10;
      if (v8r && v8r.silver) gold += v8r.silver;
      if (this.bld('kura') >= 1) gold += V8.kuraGold;
      if (this.has('pact')) gold = 0;
      const n = (this.has('fan') ? 2 : this.has('brush') ? 4 : 3) + (v8r && v8r.flawless ? V8.flawlessCards : 0);
      this.reward = {
        kind, gold, goldTaken: gold === 0, flawless: !!(v8r && v8r.flawless), loot: !!(v8r && v8r.loot), fled: v8r ? v8r.fled : 0,
        cards: this._cardOffer(n, kind !== 'fight', kind === 'boss' ? 'rare' : null), cardDone: false,
        relic: kind === 'elite' ? this._randRelic(['common', 'uncommon']) : null, relicTaken: false,
      };
      this.phase = 'reward';
    }
    takeGold() { if (this.phase !== 'reward' || this.reward.goldTaken) return false; this.gold += this.reward.gold; this.reward.goldTaken = true; return true; }
    takeCard(i) {
      if (this.phase !== 'reward' || this.reward.cardDone) return false;
      const c = this.reward.cards[i]; if (!c) return false;
      this.deck.push({ id: c.id, up: c.up }); this.reward.cardDone = true;
      this.stats.picked.push(c.id);
      this._emit({ type: 'addcard', id: c.id });
      return true;
    }
    skipCard() { if (this.phase !== 'reward' || this.reward.cardDone) return false; this.reward.cardDone = true; this.stats.skipped += 1; return true; }
    takeRelic() { if (this.phase !== 'reward' || !this.reward.relic || this.reward.relicTaken) return false; this._gainRelic(this.reward.relic); this.reward.relicTaken = true; return true; }
    leave() {
      if (this.phase === 'reward') {
        this.takeGold(); this.takeRelic();
        if (!this.reward.cardDone) this.skipCard();
        const kind = this.reward.kind; this.reward = null;
        if (kind === 'boss') { this._bossRelics(); return true; }
        this.phase = 'map'; return true;
      }
      if (['shop', 'rest', 'chest', 'event', 'castle'].includes(this.phase)) {
        if (this.phase === 'chest' && !this.chest.opened) this.openChest();
        this.shop = null; this.event = null; this.chest = null; this.phase = 'map'; return true;
      }
      return false;
    }
    _bossRelics() {
      const list = this.pool.relics.filter(k => RELICS[k].rar === 'boss' && !this.has(k));
      this.bossOffer = sampleN(this.rng, list, Math.min(3, list.length));
      this.phase = this.bossOffer.length ? 'bossRelic' : 'map';
      if (!this.bossOffer.length) this._afterBoss();
    }
    pickBossRelic(i) {
      if (this.phase !== 'bossRelic') return false;
      if (i != null && i >= 0) { const k = this.bossOffer[i]; if (!k) return false; this._gainRelic(k); }
      this.bossOffer = null;
      this._afterBoss();
      return true;
    }
    _nextAct() {
      this.act += 1;
      this.stragglers = [];
      const missing = this.maxHp - this.hp;
      this._heal(Math.ceil(missing * this.diff.actHeal));
      this._newAct();
      this._emit({ type: 'act', act: this.act });
    }

    // ── 휴식 ──
    canRestHeal() { return this.phase === 'rest' && !this.has('seal'); }
    restHealAmount() { return Math.floor(this.maxHp * REST_HEAL) + (this.has('herbs') ? 15 : 0) + (this.house === 'tokugawa' ? 10 : 0) + (this.bld('kura') >= 2 ? V8.kuraRest : 0); }
    rest(kind) {
      if (this.phase !== 'rest') return false;
      if (kind === 'heal') { if (!this.canRestHeal()) return false; this._heal(this.restHealAmount()); this.phase = 'map'; return true; }
      if (kind === 'upgrade') { if (!this._upgradable().length) return false; this._pickCard('upgrade', 'map'); return true; }
      return false;
    }

    // ── 덱에서 카드 고르기(없애기·강화) ──
    _pickCard(purpose, after) {
      this.pick = { purpose, after: after || 'map', back: this.phase };
      this.phase = 'pickCard';
    }
    pickChoices() {
      if (this.phase !== 'pickCard') return [];
      return this.pick.purpose === 'upgrade' ? this._upgradable() : this.deck.map((c, i) => i);
    }
    pickCard(i) {
      if (this.phase !== 'pickCard' || !this.pickChoices().includes(i)) return false;
      const c = this.deck[i];
      if (this.pick.cost) this.gold -= this.pick.cost;
      if (this.pick.purpose === 'upgrade') { c.up = true; this._emit({ type: 'upgrade', id: c.id }); }
      else { this.deck.splice(i, 1); this._emit({ type: 'remove', id: c.id }); }
      const p = this.pick; this.pick = null;
      this.phase = p.after === 'back' ? p.back : 'map';
      if (this.phase === 'event' || this.phase === 'eventDone') { this.event = null; this.phase = 'map'; }
      return true;
    }
    cancelPick() {
      if (this.phase !== 'pickCard') return false;
      const p = this.pick; this.pick = null;
      this.phase = (p.back === 'event' || p.back === 'eventDone') ? 'map' : p.back;
      if (p.purpose === 'remove' && p.back === 'shop' && this.shop) { this.gold += this.shop.removePrice; this.removeCount -= 1; this.shop.removed = false; this.shop.removePrice = REMOVE_BASE + REMOVE_STEP * this.removeCount; }
      return true;
    }

    // ── 상점 ──
    _openShop() {
      const cards = this._cardOffer(5, false).map((c, i) => {
        const base = { common: 50, uncommon: 75, rare: 140 }[CARDS[c.id].rar] || 60;
        return { id: c.id, up: c.up, price: Math.round(base * (0.9 + this.rng() * 0.2)), sold: false, sale: i === 0 };
      });
      if (cards[0]) cards[0].price = Math.floor(cards[0].price / 2);
      if (this.house === 'oda') cards.forEach(x => { x.price = Math.floor(x.price * 0.8); });
      const relics = [];
      for (let i = 0; i < 2; i++) {
        const k = this._randRelic(['common', 'uncommon']);
        if (k && !relics.some(x => x.id === k)) relics.push({ id: k, price: (RELICS[k].rar === 'uncommon' ? 190 : 150) + ri(this.rng, 20), sold: false });
      }
      this.shop = { cards, relics, removePrice: REMOVE_BASE + REMOVE_STEP * this.removeCount, removed: false, healPrice: 40, healed: false };
      this.phase = 'shop';
    }
    buyCard(i) {
      const it = this.shop && this.shop.cards[i];
      if (this.phase !== 'shop' || !it || it.sold || this.gold < it.price) return false;
      this.gold -= it.price; it.sold = true; this.deck.push({ id: it.id, up: it.up }); this.stats.picked.push(it.id);
      this._emit({ type: 'addcard', id: it.id });
      return true;
    }
    buyRelic(i) {
      const it = this.shop && this.shop.relics[i];
      if (this.phase !== 'shop' || !it || it.sold || this.gold < it.price) return false;
      this.gold -= it.price; it.sold = true; this._gainRelic(it.id);
      return true;
    }
    buyRemove() {
      if (this.phase !== 'shop' || this.shop.removed || this.gold < this.shop.removePrice || this.deck.length <= 1) return false;
      this.gold -= this.shop.removePrice; this.shop.removed = true; this.removeCount += 1;
      this._pickCard('remove', 'back');
      return true;
    }
    buyHeal() {
      if (this.phase !== 'shop' || this.shop.healed || this.gold < this.shop.healPrice || this.hp >= this.maxHp) return false;
      this.gold -= this.shop.healPrice; this.shop.healed = true; this._heal(Math.floor(this.maxHp * 0.25));
      return true;
    }

    // ── 보물 ──
    openChest() {
      if (this.phase !== 'chest' || this.chest.opened) return false;
      this.chest.opened = true;
      this.gold += this.chest.gold;
      this._gainRelic(this.chest.relic);
      return true;
    }

    // ── 사건 ──
    _openEvent() {
      let ids = Object.keys(EVENTS).filter(k => !this._seenEvents.includes(k));
      if (!ids.length) { this._seenEvents = []; ids = Object.keys(EVENTS); }
      const id = pickOne(this.rng, ids);
      this._seenEvents.push(id);
      const E = EVENTS[id];
      this.event = { id, title: E.title, text: E.text, options: E.opts.map(o => ({ label: o.label, ok: !o.need || o.need(this) })) };
      this.phase = 'event';
    }
    chooseEvent(i) {
      if (this.phase !== 'event') return false;
      const E = EVENTS[this.event.id], o = E.opts[i];
      if (!o || (o.need && !o.need(this))) return false;
      this.phase = 'eventDone';
      o.act(this);
      if (this.phase === 'eventDone') { this.event = null; this.phase = 'map'; }
      else if (this.phase === 'pickCard') this.pick.back = 'event';
      return true;
    }
    _cardChoice(rar) {
      this.reward = { kind: 'event', gold: 0, goldTaken: true, cards: this._cardOffer(3, true, rar), cardDone: false, relic: null, relicTaken: false };
      this.phase = 'reward';
    }

    // ── 화면용 요약 ──
    tagCounts() {
      const t = {};
      this.deck.forEach(c => { const g = CARDS[c.id].tag; if (g) t[g] = (t[g] || 0) + 1; });
      this.relics.forEach(k => { const g = RELICS[k].tag; if (g) t[g] = (t[g] || 0) + 1; });
      return t;
    }
  }

  return {
    Run, V8, V8H, ADAPT, mixHabits, adaptFrom, HABIT_KEYS, splitHordes, BUILDINGS, CASTLE_COST, COMMANDS, HOUSES, REGIONS, MAP_PATTERNS, genMapV8, CARDS, RELICS, UNITS, GENERALS, EVENTS, STATUS, TAGS, TYPE_NAME, RAR_NAME, NODE_NAME, DIFFS, CUBE_NAME,
    START_HP, START_GOLD, ENERGY, HAND, ACTS, ROWS, LANES, REST_HEAL, RED_DMG, BLUE_BLOCK, TOWER_START, GRAY_KEEP, PEEK_BASE,
    STARTER_CARDS, STARTER_RELICS, UNLOCK_ORDER, poolFor, fullPool, unlockGain,
    cardStat, cardText, genMap, rng32, shuffle,
  };
});
