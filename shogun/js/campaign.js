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
  const V8 = { genHp: 0.7, actHp: [0.8, 0.9, 1.1], actDmg: [0, 1, 2], stragglerMax: 2, stragglerHp: 0.5, flawlessGold: 1.5, flawlessCards: 1, lootGold: 0.5, unitDmg: -2, unitHp: 1, cmdMul: 1, bossHp: 0.75 }; // unitDmg: 부대 자기 검은 큐브 피해(최소 1) — v8 부대는 '지휘'가 주된 힘
  // 지휘: 부대가 살아 있는 동안 장수에게 주는 힘. 같은 부대가 둘이면 두 번 쌓인다.
  const COMMANDS = {
    yari: { name: '창벽', icon: '🛡', genBlock: 12, text: '장수 차례마다 방어 +12' },
    tate: { name: '방패', icon: '🪵', redCut: 3, text: '장수가 받는 붉은 큐브 피해 −3 (무거운 −6, 최소 1)' },
    yumi: { name: '엄호 사격', icon: '🏹', genDmg: 3, text: '장수 검은 큐브 피해 +3' },
    teppo: { name: '일제 사격', icon: '💥', genCubes: 3, text: '장수 공격에 검은 큐브 +3개' },
    kiba: { name: '돌격', icon: '🐎', genBottom: 1, text: '장수 검은 큐브 1개가 맨 아래(꼭 떨어짐)' },
    shinobi: { name: '그림자', icon: '🌫', peekCut: 1, text: '내 탑 아래 보이는 수 −1' },
    taiko: { name: '진군 북', icon: '🥁', genRally: 3, text: '2차례마다 장수 사기 +3' },
    sohei: { name: '독경', icon: '📿', genHeal: 9, text: '장수 차례 끝 HP +9' },
    jutsu: { name: '결계', icon: '🔮', ward: 1, text: '장수에게 허점·위축이 걸리지 않음' },
    sanzoku: { name: '약탈', icon: '💰', loot: 1, text: '살아서 끝나면 전투 금 −50%' },
  };
  const CMD_SCALE = { genBlock: 1, redCut: 1, genDmg: 1, genCubes: 1, genHeal: 1, genRally: 1 };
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
  };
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
    if (s.exhaust) parts.push('소멸');
    return parts.join(' · ');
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

  const NODE_NAME = { fight: '전투', elite: '정예', event: '사건', shop: '상점', rest: '휴식', chest: '보물', boss: '보스' };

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
      this.maxHp = START_HP; this.hp = START_HP; this.gold = START_GOLD;
      this.deck = [];
      ['slash', 'slash', 'slash', 'slash', 'guard', 'guard', 'guard', 'guard', 'iai', 'peek'].forEach(id => this.deck.push({ id, up: false }));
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
      this._newAct();
    }

    // ── 공통 도우미 ──
    has(rel) { return this.relics.includes(rel); }
    get maxEnergy() { return ENERGY + this.relics.filter(k => RELICS[k].rar === 'boss').length; }
    _emit(ev) { this.events.push(ev); }
    drainEvents() { const e = this.events; this.events = []; return e; }
    _note(t) { this.notes.push(t); this._emit({ type: 'note', text: t }); }
    _heal(n) { const before = this.hp; this.hp = Math.min(this.maxHp, this.hp + n); if (this.hp > before) this._emit({ type: 'heal', who: 'player', n: this.hp - before }); }
    _lose(n) { this.hp = Math.max(0, this.hp - n); this._emit({ type: 'hploss', who: 'player', n }); if (this.hp <= 0) this._die(); }
    _addCard(id, up) { this.deck.push({ id, up: !!up }); this._emit({ type: 'addcard', id }); }
    _upgradable() { return this.deck.map((c, i) => i).filter(i => !this.deck[i].up && CARDS[this.deck[i].id].up && CARDS[this.deck[i].id].rar !== 'junk'); }
    _randCard(filter, rar) {
      let list = this.pool.cards.filter(id => CARDS[id] && (!filter || filter(id)));
      if (rar) { const l2 = list.filter(id => CARDS[id].rar === rar); if (l2.length) list = l2; }
      return pickOne(this.rng, list);
    }
    _rollRarity(elite) {
      const r = this.rng();
      if (elite) return r < 0.12 ? 'rare' : r < 0.55 ? 'uncommon' : 'common';
      return r < 0.04 ? 'rare' : r < 0.36 ? 'uncommon' : 'common';
    }
    _randRelic(rars) {
      const list = this.pool.relics.filter(k => RELICS[k] && rars.includes(RELICS[k].rar) && !this.has(k));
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
      this.map = genMap(this.rng, this.act);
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
      this.floor += 1; this.x = x;
      this.stats.floors += 1;
      const node = this.nodeAt(this.floor, x);
      this._emit({ type: 'travel', floor: this.floor, x, node: node.type });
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
      if (this.v8) n = Math.max(1, n - (this.commands().peekCut || 0));
      return this.tower.slice(0, n);
    }
    _insert(cube, at) {
      if (at === 'bottom') this.tower.unshift(cube);
      else if (at === 'top') this.tower.push(cube);
      else this.tower.splice(ri(this.trng, this.tower.length + 1), 0, cube);
      if (this.combat) this.combat.put += 1;
    }
    // 이번 차례 끝에 쏟아질 수
    dropCount() {
      const c = this.combat; if (!c) return 0;
      if (c.dump) return this.tower.length;
      return Math.min(this.tower.length, c.put + c.shake);
    }

    // ── 전투 ──
    _startCombat(genId, kind) {
      const G = GENERALS[genId];
      const hpM = this.diff.hp * (this.act === 1 && kind === 'fight' && this.floor <= 1 ? 0.85 : 1);
      const foes = [];
      const mk = (role, id, def, hp) => ({ role, id, name: def.name, hp, maxHp: hp, block: 0, status: {}, moveIdx: 0, intent: null, alive: true });
      const actM = this.v8 ? V8.actHp[this.act - 1] : 1;
      foes.push(mk('general', genId, G, Math.round(G.hp * hpM * (this.v8 ? V8.genHp * actM * (kind === 'boss' ? V8.bossHp : 1) : 1))));
      G.units.forEach(u => foes.push(mk('unit', u, UNITS[u], Math.round(UNITS[u].hp * hpM * actM * (this.v8 ? V8.unitHp : 1)))));
      if (this.v8 && kind !== 'boss' && this.stragglers.length) {
        this.stragglers.forEach(u => { const f = mk('unit', u, UNITS[u], Math.max(1, Math.round(UNITS[u].hp * hpM * actM * V8.stragglerHp))); f.straggler = true; foes.push(f); });
        this.stragglers = [];
      }
      // 부대마다 시작 행동을 어긋나게(같은 부대 둘이 똑같이 움직이지 않게)
      foes.forEach((f, i) => { const mv = f.role === 'general' ? G.moves : UNITS[f.id].moves; f.moveIdx = (i + ri(this.rng, 2)) % mv.length; });
      foes[0].moveIdx = 0;
      const draw = shuffle(this.rng, this.deck.map(c => ({ uid: this._uid++, id: c.id, up: c.up })));
      this.combat = { kind, gen: genId, foes, target: Math.min(1, foes.length - 1), hand: [], draw, discard: [], exhaust: [], powers: [], block: 0, energy: 0, status: {}, turn: 0, played: 0, put: 0, shake: 0, peek: 0, dump: false, trickFree: false, won: false, hpLow: this.hp, lastDrop: [], cut: [] };
      this.phase = 'combat';
      this._emit({ type: 'combat', gen: genId, kind });
      const c = this.combat;
      if (this.has('whetstone')) c.status.str = (c.status.str || 0) + 1;
      if (this.has('tiger') && (kind === 'elite' || kind === 'boss')) c.status.str = (c.status.str || 0) + 2;
      if (this.has('plate')) c.block += 10;
      if (this.has('broom')) { let n = 3; this.tower = this.tower.filter(x => !(x.c === 'g' && n-- > 0)); }
      if (this.has('cord')) { this.tower.push({ c: 'R' }, { c: 'R' }); }
      if (this.has('mist')) for (let i = 0; i < 4; i++) this.tower.splice(ri(this.trng, this.tower.length + 1), 0, { c: 'g' });
      if (this.has('arrows')) foes.forEach((f, i) => this._hitFoe(i, 4, 'arrows'));
      this._startTurn();
    }
    alive() { return this.combat ? this.combat.foes.map((f, i) => i).filter(i => this.combat.foes[i].alive) : []; }
    setTarget(i) {
      const c = this.combat; if (!c || !c.foes[i] || !c.foes[i].alive) return false;
      c.target = i; return true;
    }
    _fixTarget() {
      const c = this.combat;
      if (c.foes[c.target] && c.foes[c.target].alive) return;
      c.target = c.foes[0].alive ? 0 : (this.alive()[0] != null ? this.alive()[0] : 0);
    }
    _moveOf(f) {
      const mv = f.role === 'general' ? GENERALS[f.id].moves : UNITS[f.id].moves;
      return mv[f.moveIdx % mv.length];
    }
    // v8 지휘: 살아 있는(끊기지 않은) 부대가 장수에게 주는 힘의 합. v7에서는 빈 객체.
    commands() {
      const out = {}, c = this.combat;
      if (!this.v8 || !c) return out;
      c.foes.forEach((f, i) => {
        if (i === 0 || !f.alive || c.cut.includes(i)) return;
        const cm = COMMANDS[f.id]; if (!cm) return;
        for (const k of Object.keys(cm)) if (typeof cm[k] === 'number') out[k] = (out[k] || 0) + (CMD_SCALE[k] ? Math.round(cm[k] * V8.cmdMul) : cm[k]);
      });
      return out;
    }
    // 부대의 검은 큐브 1개 피해(사기·위축·난이도 반영). 화면·봇용
    cubeDmg(i) {
      const c = this.combat, f = c.foes[i]; if (!f || !f.intent) return 0;
      let d = (f.intent.dmg || 0) + (f.status.rally || 0) + this.diff.dmg;
      if (this.v8) { d += V8.actDmg[this.act - 1]; if (i === 0) d += this.commands().genDmg || 0; else d = Math.max(1, d + V8.unitDmg); }
      if (f.status.weak) d -= 2;
      if (this.has('helmet')) d -= 1;
      return Math.max(0, d);
    }
    _startTurn() {
      const c = this.combat;
      c.turn += 1; c.played = 0; c.put = 0; c.shake = 0; c.peek = 0; c.dump = false; c.trickFree = this.has('abacus');
      if (!c.status.iron) c.block = 0;
      c.energy = this.maxEnergy + (c.turn === 1 && this.has('teapot') ? 1 : 0);
      if (c.status.banner) c.status.str = (c.status.str || 0) + c.status.banner;
      // 적이 이번 차례 행동을 정하고 검은 큐브를 탑에 넣는다(차례 끝에 함께 쏟아짐)
      c.foes.forEach((f, i) => {
        if (!f.alive) { f.intent = null; return; }
        const mv = this._moveOf(f);
        f.intent = Object.assign({}, mv);
        if (mv.cubes) {
          const cm = i === 0 ? this.commands() : {};
          const n = mv.cubes + (cm.genCubes || 0);
          if (this.v8) f.intent.cubes = n;
          for (let k = 0; k < n; k++) this._insert({ c: 'k', u: i }, k < (cm.genBottom || 0) ? 'bottom' : mv.at);
        }
      });
      if (c.status.drum) for (let k = 0; k < c.status.drum; k++) this._insert({ c: 'r' });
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
      let d = base + (c.status.str || 0);
      if (f && f.status.vuln) d = Math.floor(d * 1.5);
      return d;
    }
    redValue(heavy) { const c = this.combat; return (RED_DMG + (c ? (c.status.str || 0) : 0)) * (heavy ? 2 : 1); }
    blueValue() { const c = this.combat; return BLUE_BLOCK + (c ? (c.status.dex || 0) : 0); }
    cardCtx() { return this.combat ? { directDmg: b => this.directDmg(b) } : null; }

    _hitFoe(i, n, src) {
      const c = this.combat, f = c.foes[i];
      if (!f || !f.alive) return 0;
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
      const card = c.hand.splice(i, 1)[0];
      const s = cardStat(card.id, card.up);
      const cost = this.costOf(card);
      if (s.tag === 'trick' && c.trickFree && s.cost > 0) c.trickFree = false;
      c.energy -= cost;
      this._emit({ type: 'play', id: card.id, up: card.up, uid: card.uid });
      if (s.hpLoss) { this._lose(s.hpLoss); if (this.phase !== 'combat') return true; }
      if (s.energy) c.energy += s.energy;
      // 탑에 큐브 넣기
      for (let k = 0; k < (s.red || 0); k++) this._insert({ c: 'r' }, s.at);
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
      // 확정 효과
      if (s.block != null) this._gainBlock(s.block + (c.status.dex || 0));
      if (s.special === 'bash') this._hitFoe(c.target, this.directDmg(c.block), s.id);
      if (s.dmg != null) this._hitFoe(c.target, this.directDmg(s.dmg), s.id);
      if (s.dmgAll != null) c.foes.forEach((f, k) => { if (f.alive) this._hitFoe(k, s.dmgAll + (c.status.str || 0), s.id); });
      const tf = c.foes[c.target];
      if (tf && tf.alive && !(this.v8 && c.target === 0 && this.commands().ward)) {
        if (s.vuln) { tf.status.vuln = (tf.status.vuln || 0) + s.vuln; this._emit({ type: 'status', who: 'foe', i: c.target, id: 'vuln', n: s.vuln }); }
        if (s.weak) { tf.status.weak = (tf.status.weak || 0) + s.weak; this._emit({ type: 'status', who: 'foe', i: c.target, id: 'weak', n: s.weak }); }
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
      if (!c.foes[0].alive) this._winCombat();
      return true;
    }

    // 차례 끝: 탑이 쏟아지고(푸른 → 붉은 → 검은 순), 적의 나머지 행동, 다음 차례
    endTurn() {
      if (this.phase !== 'combat') return false;
      const c = this.combat;
      c.discard.push(...c.hand); c.hand = [];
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
      // 붉은: 대상에게
      for (const cube of drop) {
        if (cube.c !== 'r' && cube.c !== 'R') continue;
        this._fixTarget();
        const f = c.foes[c.target];
        if (!f || !f.alive) break;
        let d = this.redValue(cube.c === 'R');
        if (f.status.vuln) d = Math.floor(d * 1.5);
        if (this.v8 && c.target === 0) { const cut = this.commands().redCut || 0; if (cut) d = Math.max(1, d - cut * (cube.c === 'R' ? 2 : 1)); }
        this._hitFoe(c.target, d, cube.c);
        if (!c.foes[0].alive) { this._winCombat(); return true; }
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
        if (absorbed === d && d > 0 && c.status.counter) { this._hitFoe(cube.u, c.status.counter, 'counter'); if (!c.foes[0].alive) { this._winCombat(); return true; } }
        if (this.hp <= 0) { this._die(); return true; }
      }
      c.hpLow = Math.min(c.hpLow, this.hp);
      // 적의 큐브 밖 행동
      const gen = c.foes[0];
      const cmd = this.commands();
      c.foes.forEach((f, i) => {
        if (!f.alive || !f.intent) return;
        const it = f.intent;
        f.block = 0;
        if (it.block) { f.block += it.block; this._emit({ type: 'block', who: 'foe', i, n: it.block }); }
        if (i === 0 && this.v8) {
          if (cmd.genBlock) { f.block += cmd.genBlock; this._emit({ type: 'block', who: 'foe', i, n: cmd.genBlock, src: 'command' }); }
          if (cmd.genHeal) { const h = Math.min(cmd.genHeal, f.maxHp - f.hp); if (h) { f.hp += h; this._emit({ type: 'heal', who: 'foe', i, n: h, src: 'command' }); } }
          if (cmd.genRally && c.turn % 2 === 0) { f.status.rally = (f.status.rally || 0) + cmd.genRally; this._emit({ type: 'status', who: 'foe', i, id: 'rally', n: cmd.genRally }); }
        }
        if (it.guardGen && gen.alive) { gen.block += it.guardGen; this._emit({ type: 'block', who: 'foe', i: 0, n: it.guardGen }); }
        if (it.heal && gen.alive) { const h = Math.min(it.heal, gen.maxHp - gen.hp); gen.hp += h; this._emit({ type: 'heal', who: 'foe', i: 0, n: h }); }
        if (it.rally) c.foes.forEach((o, k) => { if (o.alive) { o.status.rally = (o.status.rally || 0) + it.rally; } });
        if (it.rally) this._emit({ type: 'status', who: 'foe', i, id: 'rally', n: it.rally });
        if (it.gray) { for (let k = 0; k < it.gray; k++) this.tower.splice(ri(this.trng, this.tower.length + 1), 0, { c: 'g' }); this._emit({ type: 'tower', what: 'gray' }); }
        if (it.junk) { c.discard.push({ uid: this._uid++, id: it.junk, up: false }); this._emit({ type: 'junk', id: it.junk }); }
        ['vuln', 'weak'].forEach(k => { if (f.status[k]) { f.status[k] -= 1; if (!f.status[k]) delete f.status[k]; } });
        f.moveIdx += 1;
      });
      this._emit({ type: 'endturn' });
      this._startTurn();
      return true;
    }
    _winCombat() {
      const c = this.combat;
      if (!c || c.won) return;
      c.won = true;
      this.stats.kills += 1;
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
        const left = c.foes.slice(1).filter(f => f.alive);
        const loot = left.some(f => COMMANDS[f.id] && COMMANDS[f.id].loot);
        if (c.kind !== 'boss') this.stragglers = left.slice(0, V8.stragglerMax).map(f => f.id);
        v8r = { flawless: left.length === 0, loot, fled: Math.min(left.length, c.kind === 'boss' ? 0 : V8.stragglerMax) };
        if (v8r.flawless) this.stats.flawless = (this.stats.flawless || 0) + 1;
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
      if (['shop', 'rest', 'chest', 'event'].includes(this.phase)) {
        if (this.phase === 'chest' && !this.chest.opened) this.openChest();
        this.shop = null; this.event = null; this.chest = null; this.phase = 'map'; return true;
      }
      return false;
    }
    _bossRelics() {
      const list = this.pool.relics.filter(k => RELICS[k].rar === 'boss' && !this.has(k));
      this.bossOffer = sampleN(this.rng, list, Math.min(3, list.length));
      this.phase = this.bossOffer.length ? 'bossRelic' : 'map';
      if (!this.bossOffer.length) this._nextAct();
    }
    pickBossRelic(i) {
      if (this.phase !== 'bossRelic') return false;
      if (i != null && i >= 0) { const k = this.bossOffer[i]; if (!k) return false; this._gainRelic(k); }
      this.bossOffer = null;
      this._nextAct();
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
    restHealAmount() { return Math.floor(this.maxHp * REST_HEAL) + (this.has('herbs') ? 15 : 0); }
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
    Run, V8, COMMANDS, CARDS, RELICS, UNITS, GENERALS, EVENTS, STATUS, TAGS, TYPE_NAME, RAR_NAME, NODE_NAME, DIFFS, CUBE_NAME,
    START_HP, START_GOLD, ENERGY, HAND, ACTS, ROWS, LANES, REST_HEAL, RED_DMG, BLUE_BLOCK, TOWER_START, GRAY_KEEP, PEEK_BASE,
    STARTER_CARDS, STARTER_RELICS, UNLOCK_ORDER, poolFor, fullPool, unlockGain,
    cardStat, cardText, genMap, rng32, shuffle,
  };
});
