/* #24 쇼군 엔진 v9 (옛 안개의 다이묘 엔진 기반, 3~6인) — 규칙: docs/spec/shogun-rules.md. UMD: 전역 DaimyoEngine (DaimyoMap 필요) */
(function (root) {
  'use strict';
  const MAP = (typeof module !== 'undefined' && module.exports) ? require('./map-data.js') : root.DaimyoMap;
  const PROV = MAP.TERR.map((t) => ({ name: t.name, kanji: t.kanji, region: t.region, x: t.x, y: t.y }));
  const ROADS = MAP.ROADS;
  const NB = PROV.map((_, i) => ROADS.filter((r) => r.includes(i)).map((r) => (r[0] === i ? r[1] : r[0])).sort((a, b) => a - b));
  const REGIONS = MAP.REGIONS;
  // 가문 6개(번호 = 가문 id). 한 판에는 3~6가문이 앉는다. 좌석 번호(큐브 색)와 가문 id는 다를 수 있다.
  const CLAN_POOL = [
    // power = 가문 고유 능력(opts.powers가 켜진 판에서만). 가보와 같은 보정 키를 쓴다(AI도 그대로 계산).
    // 강도 4 AI끼리 6인 400판(흩어진·맞붙은 배치, 외침): 가문별 1등 14~19% (2026-12-06)
    { name: '오다', face: 'oda', power: { name: '낙시낙좌', text: '징세 금 +1', mods: { tax: 1 } } },
    { name: '우에스기', face: 'uesugi', power: { name: '군신', text: '성 방어 +2 · 축성 금 −1', mods: { defCastle: 2, build: 1 } } },
    { name: '모리', face: 'mori', power: { name: '수군', text: '바다 건너 공격 +1 · 국경 교역 금 +1', mods: { atkSea: 1, tradeGold: 1 } } },
    { name: '시마즈', face: 'shimazu', power: { name: '귀신 시마즈', text: '징병 +1명', mods: { recruit: 1 } } },
    { name: '다케다', face: 'takeda', power: { name: '풍림화산', text: '중립 구니 공격 +1', mods: { atkNeutral: 1 } } },
    { name: '도쿠가와', face: 'tokugawa', power: { name: '인내', text: '겨울 군량 −2 · 봉기·외침 세기 −1 · 막으면 금 +1', mods: { upkeep: 2, rebels: 1, quellGold: 1 } } },
  ];
  const CLANS = ['오다', '우에스기', '모리', '시마즈']; // 4인 역사 배치의 기본 좌석 이름(호환용)
  const NAMES = CLANS;
  // 비밀 목표(해마다 1장, 결산 때 이루면 +GOAL_PTS)
  const GOAL_PTS = 4;
  const GOAL_NEED = { kyoto: 1, castle: 4, gold: 4, coast: 4, inland: 2, wins: 1, tea: 1 };
  const GOALS = [
    { id: 'kyoto', icon: '⛩', name: '상경길', text: '결산 때 교토(야마시로)나 그 이웃 구니를 가짐' },
    { id: 'castle', icon: '🏯', name: '성곽', text: '결산 때 성 4개 이상' },
    { id: 'gold', icon: '💰', name: '곳간', text: '결산 때(겨울 군량 뒤) 금 4 이상' },
    { id: 'coast', icon: '🌊', name: '해안', text: '결산 때 바다에 닿은 구니 4곳 이상' },
    { id: 'inland', icon: '⛰', name: '내륙', text: '결산 때 내륙 구니(야마시로·야마토·오미·미노·시나노·가이·고즈케) 2곳 이상' },
    { id: 'region', icon: '🗾', name: '지방 평정', text: '결산 때 정해진 지방 단독 1등' },
    { id: 'quiet', icon: '🕊', name: '태평', text: '이번 해 구니를 하나도 잃지 않음(전투·봉기·외침)' },
    { id: 'wins', icon: '⚔', name: '정벌', text: '이번 해 다른 가문의 구니 빼앗기' },
    { id: 'tea', icon: '🍵', name: '다도', text: '이번 해 다회 열기' },
  ];
  // 다회
  const TEA_COST = 3, TEA_PTS = 1;
  // 외침
  const RAID_P = 0.45, RAID_BASE = 2, RAID_LEAD = 3, RAID_GOLD = 1;
  const RAID_LEAD_STR = 0; // 선두 구니를 치는 외침의 추가 병력
  const RAID_GAP = 3; // 1등이 2등보다 이만큼 앞서면 선두를 노린 외침이 한 번 더(0이면 없음)
  const INLAND_NAMES = ['야마시로', '야마토', '오미', '미노', '시나노', '가이', '고즈케'];
  const BORDER_SPREAD = { 3: 1, 4: 1, 5: 2, 6: 2 }; // 맞붙은 배치: 가문 사이 둘레 차이 허용치(인원이 많으면 지도가 좁아 조금 넓게)
  const BORDER_TROOPS = 3; // 맞붙은 배치의 시작 병력(구니마다)
  const KINDS = ['tax', 'recruit', 'march', 'build'];
  const FAME_YEARS = 3; // 가문 명망은 3년 이상 판에서만
  const REBELS = 1, UPKEEP_PER = 2; // 봉기군 = 1 + 불만, 겨울 군량 = 구니 2곳마다 금 1(올림)
  const OPEN_KINDS = 2; // 군령 순서판: 계획 때 앞 2장 공개, 뒤 2장은 공개 때 뒤집힘
  const ROUNDS = 6, SUPPLY = 30, GRAY = 6, START_GOLD = 4, TOWER_BASE = 7, MAX_ORDERS = 5, BUILD_COST = 3;
  const KYOTO_GOLD = 1, KYOTO_PTS = 1, TRADE_GOLD = 1, IKKI_CAP = 3; // 잇키는 낭인 2명 이하 중립 구니만 키움 · 상경: 야마시로 주인은 계절 끝마다 금·승점 +1 · 국경 교역: 다른 가문과 맞닿은 구니 징세 금 +1
  const MAX_YEARS = 10; // 관전 전용 긴 판(기본 2년)
  const id = (name) => { const i = PROV.findIndex((p) => p.name === name); if (i < 0) throw new Error('구니 없음: ' + name); return i; };
  const HOME = [['오와리', '미노', '미카와'], ['에치고', '엣추', '가가'], ['아키', '나가토', '이와미'], ['사쓰마', '휴가', '히고']].map((l) => l.map(id));
  const CAPITAL = id('야마시로');
  const INLAND = INLAND_NAMES.map(id); // 바다에 닿지 않은 구니(왜구가 못 옴)
  // 시작 병력(HOME 순서). 좌석 균형: 규슈에 갇힌 시마즈는 정예 4·사쓰마 성, 길목이 넓은 오다는 미노 2.
  const START_TROOPS = [[3, 2, 3], [3, 3, 3], [3, 3, 3], [4, 4, 4]];
  const START_CASTLES = [id('사쓰마')];
  // 역사 배치: 인원별 가문·본거지·시작 병력·성. 좌석 순서대로.
  const HISTORIC = {
    // 3인: 서쪽이 넓은 모리는 병력 2·1·2, 빈 규슈(3)·시코쿠(2)에 낭인 수비 (연속 진군 뒤 AI 300판 좌석 35/33/31%)
    3: { clans: [0, 1, 2], home: [['오와리', '미노', '미카와'], ['에치고', '엣추', '가가'], ['아키', '나가토', '이와미']], troops: [[3, 3, 3], [3, 3, 3], [2, 1, 2]], castles: [], garrison: { 0: 3, 1: 2 }, fame: { pts: [6, 6, 0], pow: 2 }, fame2: [0, 1, 1] },
    4: { clans: [0, 1, 2, 3], home: [['오와리', '미노', '미카와'], ['에치고', '엣추', '가가'], ['아키', '나가토', '이와미'], ['사쓰마', '휴가', '히고']], troops: START_TROOPS, castles: ['사쓰마'], fame: { pts: [3, 0, 6, 3] }, fame2: [1, 0, 2, 1] },
    // 5인: 서쪽에 모리·시마즈 둘. 다케다 병력 4, 모리 2, 빈 시코쿠·주고쿠(3)에 낭인 수비 (연속 진군 뒤 AI 300판 좌석 16/20/19/25/20%)
    5: { clans: [0, 4, 1, 2, 3], home: [['오와리', '미노', '이세'], ['가이', '시나노', '고즈케'], ['에치고', '엣추', '가가'], ['아키', '나가토', '이와미'], ['사쓰마', '휴가', '히고']], troops: [[3, 3, 3], [4, 4, 4], [3, 3, 3], [2, 2, 2], [3, 3, 3]], castles: [], garrison: { 1: 3, 2: 3 }, fame: { pts: [1, 3, 2, 2, 0] }, fame2: [2, 1, 1, 0, 1] },
    // 6인: 동쪽 넷(오다·다케다·우에스기·도쿠가와)이 붐벼 서쪽 모리가 크게 이기던 것을 맞춤. 다케다는 에치고까지, 우에스기는 호쿠리쿠 서쪽.
    // 오다 4·3·4, 다케다·우에스기·도쿠가와 병력 4, 모리 2, 가이·에치고·스루가·엣추 성, 빈 시코쿠·주고쿠(3) 낭인 수비 (연속 진군 뒤 AI 400판 좌석 21/11/19/21/14/14%)
    6: { clans: [0, 4, 1, 2, 3, 5], home: [['미노', '오미', '이세'], ['가이', '시나노', '에치고'], ['엣추', '가가', '에치젠'], ['아키', '나가토', '이와미'], ['사쓰마', '휴가', '히고'], ['미카와', '도토미', '스루가']], troops: [[4, 3, 4], [4, 4, 4], [4, 4, 4], [2, 2, 2], [3, 3, 3], [4, 4, 4]], castles: ['가이', '스루가', '에치고', '엣추'], garrison: { 1: 3, 2: 3 }, fame: { pts: [1, 6, 2, 3, 1, 5] }, fame2: [0, 2, 0, 0, 1, 2] },
  };
  const DRAFT_PICKS = 3, DRAFT_TROOPS = [3, 3, 3];
  const LIMIT = { tax: 1, recruit: 1, march: 2, build: 1 };
  // 칙령: 번호 = 이번 계절 차례. 3·4인은 앞 4장, 5인은 5장, 6인은 6장 모두.
  const EDICTS = [
    // 수치: atk 공격 보너스 · tax 징세 금 · recruit 징병 · build 축성 할인 · gold 고르는 즉시 금
    { id: 'vanguard', name: '선봉령', text: '공격 전투 +1', atk: 1, tax: 0, recruit: 0, build: 0, gold: 0 },
    { id: 'commerce', name: '상인 보호령', text: '징세 금 +1 · 즉시 금 +1', atk: 0, tax: 1, recruit: 0, build: 0, gold: 1 },
    { id: 'levy', name: '모병령', text: '징병 +2명', atk: 0, tax: 0, recruit: 2, build: 0, gold: 0 },
    { id: 'castle', name: '축성 지원령', text: '축성 금 −1', atk: 0, tax: 0, recruit: 0, build: 1, gold: 0 },
    { id: 'guard', name: '수비령', text: '방어 전투 +1', atk: 0, def: 1, tax: 0, recruit: 0, build: 0, gold: 0 },
    { id: 'rice', name: '병량령', text: '즉시 금 +2', atk: 0, tax: 0, recruit: 0, build: 0, gold: 2 },
  ];
  // 계절 사건: 계절마다 1장(10장 중 6장).
  const EVENTS = [
    { id: 'harvest', name: '풍년', text: '징세 금 +1' },
    { id: 'famine', name: '흉년', text: '징세 금 −1 (최소 1)' },
    { id: 'rain', name: '장마', text: '진군 카드는 1장만' },
    { id: 'typhoon', name: '태풍', text: '바다 건너 진군 금지' },
    { id: 'ikki', name: '잇키', text: '낭인 2명 이하인 중립 구니마다 낭인 +1' },
    { id: 'merchant', name: '상인 행렬', text: '모든 가문 금 +1' },
    { id: 'plague', name: '역병', text: '병력 4 이상 구니마다 −1' },
    { id: 'ronin', name: '떠도는 무사', text: '징병 +1명' },
    { id: 'mist', name: '짙은 안개', text: '안개 탑에 회색 큐브 +3 · 순서판 1장만 공개' },
    { id: 'carpenter', name: '목수 조합', text: '축성 금 −1' },
  ];
  const SEA = MAP.SEA.map(([a, b]) => (a < b ? a + ',' + b : b + ',' + a));
  const isSea = (a, b) => SEA.includes(a < b ? a + ',' + b : b + ',' + a);

  class DaimyoGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      const n = opts.players === undefined ? 4 : opts.players;
      if (![3, 4, 5, 6].includes(n)) throw new Error('인원은 3~6');
      const hist = HISTORIC[n];
      this.n = n; this.seats = [...Array(n).keys()];
      this.clans = Array.isArray(opts.clans) ? opts.clans.slice() : hist.clans.slice();
      if (this.clans.length !== n || new Set(this.clans).size !== n || this.clans.some((c) => !CLAN_POOL[c])) throw new Error('가문 목록');
      this.nEdicts = Math.max(4, n);
      const years = opts.years === undefined ? 2 : opts.years;
      if (!Number.isInteger(years) || years < 1 || years > MAX_YEARS) throw new Error('햇수는 1~' + MAX_YEARS);
      this.years = years; this.rounds = years * 3;
      this.draft = !!opts.draft;
      this.kindOrder = null; this.openKinds = OPEN_KINDS;
      this.owner = Array(PROV.length).fill(null);
      this.troops = Array(PROV.length).fill(1);
      this.troops[CAPITAL] = 1; // 교토도 다른 중립처럼 낭인 1(상경 보너스로 다툼을 부른다)
      this.castle = Array(PROV.length).fill(false);
      this.unrest = Array(PROV.length).fill(0); // 징발 불만(해마다 결산 뒤 0)
      this.gold = Array(n).fill(START_GOLD);
      this.reserve = Array(n).fill(SUPPLY);
      this.famePts = Array(n).fill(0); this.famePow = 1;
      // 원정 모드 보정(가보): mods[좌석] = { atk, atkFirst, atkNeutral, atkSea, def, defCastle, tax, taxN, tradeGold, recruit, build, upkeep, rebels, quellGold, seasonGold, score, region, kyotoGold, kyotoPts, tower, march }
      // 없으면 일반 판과 똑같다. modUse = 이번 계절에 쓴 횟수(첫 공격·징세 n곳).
      this.mods = opts.mods ? this.seats.map((p) => (opts.mods[p] ? { ...opts.mods[p] } : null)) : null;
      this.powers = opts.powers ? this.seats.map((p) => ({ ...CLAN_POOL[this.clans[p]].power.mods })) : null;
      this.modUse = this.seats.map(() => ({ atk: 0, tax: 0 }));
      // 시작 배치: hist = 역사 본거지(가문마다 고정), shuffle = 역사 본거지를 가문끼리 섞음, border = 가문들이 국경을 맞댄 무작위 거점
      this.layout = opts.layout || 'hist';
      if (!['hist', 'shuffle', 'border'].includes(this.layout)) throw new Error('배치');
      if (!this.draft && this.layout === 'border') {
        const homes = this._borderHomes(n);
        homes.forEach((set, p) => set.forEach((i) => { this.owner[i] = p; this.troops[i] = BORDER_TROOPS; this.reserve[p] -= BORDER_TROOPS; }));
        // 가문 땅에 닿지 않은 중립은 낭인 2(먼 빈 땅으로 쉽게 뻗지 못하게, 이웃 가문과 먼저 부딪히게)
        PROV.forEach((_, i) => { if (this.owner[i] === null && !NB[i].some((j) => this.owner[j] !== null)) this.troops[i] = 2; });
      } else if (!this.draft) {
        // 역사 배치: 그 인원의 역사 가문이면 제 본거지, 아니면 아무도 안 쓴 역사 자리를 차례로 받는다.
        const spare = hist.clans.map((_, k) => k).filter((k) => !this.clans.includes(hist.clans[k]));
        // 원정 대장전: 좌석마다 앉을 역사 자리를 직접 정한다(slots[좌석] = 자리 번호)
        const slots = Array.isArray(opts.slots) ? opts.slots : this.layout === 'shuffle' ? this._shuffle([...Array(n).keys()]) : null;
        if (slots && (slots.length !== n || new Set(slots).size !== n || slots.some((k) => !Number.isInteger(k) || k < 0 || k >= n))) throw new Error('자리 목록');
        // 가문 명망: 지리상 불리한 자리 보정. 3년 이상 판은 결산마다 해가 갈수록 커지는 점수(fame),
        // 2년 판은 마지막 결산에 한 번(fame2).
        const fame = opts.fame === false ? null : this.years >= FAME_YEARS ? hist.fame || null : hist.fame2 ? { pts: hist.fame2, pow: 0 } : null;
        this.seats.forEach((p) => {
          const k = hist.clans.indexOf(this.clans[p]), slot = slots ? slots[p] : k >= 0 ? k : spare.shift();
          if (fame && fame.pts[slot]) this.famePts[p] = fame.pts[slot];
          hist.home[slot].forEach((nm, j) => { const i = id(nm); this.owner[i] = p; this.troops[i] = hist.troops[slot][j]; this.reserve[p] -= hist.troops[slot][j]; });
        });
        if (fame && fame.pow !== undefined) this.famePow = fame.pow;
        hist.castles.forEach((nm) => { const i = id(nm); if (this.owner[i] !== null) this.castle[i] = true; });
        // 빈 땅 수비: 가문이 없는 지방의 중립 구니에 낭인을 더 둔다(혼자 넓게 뻗는 가문 견제)
        if (hist.garrison) PROV.forEach((pv, i) => { if (this.owner[i] === null && hist.garrison[pv.region]) this.troops[i] = hist.garrison[pv.region]; });
      }
      // 원정 전장 「낭인 소탕」: 중립 구니마다 낭인 +N
      if (opts.neutralPlus) PROV.forEach((_, i) => { if (this.owner[i] === null) this.troops[i] += opts.neutralPlus; });
      this.well = Array(TOWER_BASE).fill(GRAY);
      this.round = 1; this.current = 0; this.plans = Array(n).fill(null);
      this.scores = Array(n).fill(0); this.isOver = false; this.winners = [];
      this.lastOrder = null;
      this.useEvents = opts.events !== false;
      this.goalsOn = !!opts.goals; this.goalSeats = Array.isArray(opts.goals) ? opts.goals.slice() : null; // 배열이면 그 자리만 목표를 받는다(원정: 플레이어만) // 비밀 목표: 해마다 1장, 그해 결산에 이루면 +GOAL_PTS
      this.goals = Array(n).fill(null); this.goalTrack = this._newTrack(n);
      this.teaOn = !!opts.tea; // 다회(성 있는 구니에 축성 = 금 → 승점)
      this.raidsOn = !!opts.raids; // 외침(왜구 습격·잇키 진격). 기본은 꺼짐(예전 판과 같음)
      this._drawTiebreak();
      this.turn = this.tiebreak.slice(); // 지난 계절 차례(첫 계절은 제비뽑기) — 공매 동률 깨기
      this.eventDeck = [];
      // 사건 더미: 10장을 섞어 계절마다 1장. 긴 판은 다 쓰면 다시 섞어 잇는다(2년 판은 예전과 같은 순서).
      // 원정 전장(장마철·흉년 등): eventPool이 있으면 그 더미(같은 사건 여러 장 가능)에서 뽑는다
      const evPool = Array.isArray(opts.eventPool) && opts.eventPool.length && opts.eventPool.every((x) => EVENTS.some((e) => e.id === x)) ? opts.eventPool : null;
      if (this.useEvents) while (this.eventDeck.length < this.rounds) this.eventDeck.push(...this._shuffle((evPool || EVENTS.map((e) => e.id)).slice()));
      this.eventDeck = this.eventDeck.slice(0, this.useEvents ? this.rounds : 0);
      this.seasonLog = [];
      this.bids = Array(n).fill(null); this.edictOf = Array(n).fill(null); this.pickQueue = [];
      if (this.draft) {
        // 거점 고르기: 제비뽑기 차례로 지그재그(1→n, n→1, 1→n) 3바퀴
        const t = this.tiebreak;
        this.draftQueue = [];
        for (let r = 0; r < DRAFT_PICKS; r++) this.draftQueue.push(...(r % 2 ? t.slice().reverse() : t));
        this.phase = 'home'; this.current = this.draftQueue[0];
      } else {
        this.draftQueue = [];
        this._startSeason(this.seasonLog);
      }
    }

    // 거점 고르기에서 p가 지금 고를 수 있는 구니
    homeOptions(p) {
      const mine = this.provCount(p);
      const free = (i) => this.owner[i] === null && i !== CAPITAL;
      let opts;
      if (mine === 0) opts = PROV.map((_, i) => i).filter((i) => free(i) && !NB[i].some((j) => this.owner[j] !== null && this.owner[j] !== p));
      else opts = PROV.map((_, i) => i).filter((i) => free(i) && NB[i].some((j) => this.owner[j] === p));
      if (!opts.length) opts = PROV.map((_, i) => i).filter(free);
      return opts;
    }

    // 계절 시작: 사건 공개(즉시 효과), 칙령 공매 준비
    _startSeason(ev) {
      if (this.goalsOn && this.round % 3 === 1) this._drawGoals();
      this.event = this.useEvents ? this.eventDeck[this.round - 1] : null;
      this.bids = Array(this.n).fill(null); this.edictOf = Array(this.n).fill(null); this.pickQueue = [];
      this.phase = 'bid'; this.current = 0;
      this.modUse = this.seats.map(() => ({ atk: 0, tax: 0 }));
      if (this.mods || this.powers) for (const p of this.seats) this.gold[p] += this.modVal(p, 'seasonGold');
      const e = this.event, eff = [];
      if (e === 'ikki') this.owner.forEach((o, i) => { if (o === null && this.troops[i] < IKKI_CAP) { this.troops[i]++; eff.push(i); } });
      if (e === 'merchant') for (let p = 0; p < this.n; p++) this.gold[p]++;
      if (e === 'plague') this.owner.forEach((o, i) => { if (o !== null && this.troops[i] >= 4) { this.troops[i]--; this.reserve[o]++; eff.push(i); } });
      if (e === 'mist') for (let k = 0; k < 3; k++) this.well.push(GRAY);
      // 이번 계절 행동 순서를 미리 뽑아 둔다. 앞 openKinds장만 계획 때 보인다.
      this.kindOrder = this._kindOrder(); this.openKinds = e === 'mist' ? 1 : OPEN_KINDS;
      ev.push({ type: 'season', round: this.round, event: e, provs: eff });
    }

    edictIndex(p) { return this.edictOf[p]; }
    has(p, edictId) { const k = this.edictOf[p]; return k !== null && EDICTS[k].id === edictId; }
    edictVal(p, key) { const k = this.edictOf[p]; return k === null || k === undefined ? 0 : EDICTS[k][key] || 0; }
    modVal(p, key) {
      if (p === null || p === undefined) return 0;
      return (this.mods && this.mods[p] ? this.mods[p][key] || 0 : 0) + (this.powers && this.powers[p] ? this.powers[p][key] || 0 : 0);
    }
    // 공격 쪽 보너스(칙령 + 가보). consume이면 '계절 첫 공격'을 쓴 것으로 센다.
    atkBonus(p, from, to, via, consume) {
      let a = this.edictVal(p, 'atk');
      if (!(this.mods && this.mods[p]) && !(this.powers && this.powers[p])) return a;
      a += this.modVal(p, 'atk');
      if (this.modVal(p, 'atkFirst') && this.modUse[p].atk === 0) a += this.modVal(p, 'atkFirst');
      if (this.owner[to] === null) a += this.modVal(p, 'atkNeutral');
      if (this.modVal(p, 'atkSea') && from !== undefined && (via === undefined ? isSea(from, to) : isSea(from, via) || isSea(via, to))) a += this.modVal(p, 'atkSea');
      if (consume) this.modUse[p].atk++;
      return a;
    }
    // 방어 쪽 보너스(성 2 + 칙령 + 가보)
    defBonus(to) {
      const d = this.owner[to], c = this.castle[to];
      return (c ? 2 : 0) + (d === null ? 0 : this.edictVal(d, 'def') + this.modVal(d, 'def') + (c ? this.modVal(d, 'defCastle') : 0));
    }
    taxGain(p, prov) {
      let g = (this.castle[prov] ? 3 : 2) + this.edictVal(p, 'tax') + this.modVal(p, 'tax') + (this.modUse[p] && this.modUse[p].tax < this.modVal(p, 'taxN') ? 1 : 0) + (this.tradeOk(p, prov) ? TRADE_GOLD + this.modVal(p, 'tradeGold') : 0) + (this.event === 'harvest' ? 1 : 0) - (this.event === 'famine' ? 1 : 0);
      return Math.max(1, g);
    }
    // 국경 교역: 다른 가문 구니와 길로 맞닿은 내 구니
    tradeOk(p, prov) { return !!NB[prov] && NB[prov].some((j) => this.owner[j] !== null && this.owner[j] !== p); }
    // 전국 동원: 긴 판에서 3년째부터 징병 +1, 5년째부터 +2 (2년 판은 영향 없음)
    mobilize() { return Math.min(2, Math.floor((this.round - 1) / 6)); }
    recruitSize(p) { return 2 + this.mobilize() + this.edictVal(p, 'recruit') + this.modVal(p, 'recruit') + (this.event === 'ronin' ? 1 : 0); }
    buildCost(p) { return Math.max(1, BUILD_COST - this.edictVal(p, 'build') - this.modVal(p, 'build') - (this.event === 'carpenter' ? 1 : 0)); }
    // 계획 때 보이는 군령 순서판(가려진 칸은 null). 게임이 끝났거나 공개 중이면 다 보인다.
    visibleKinds() { if (!this.kindOrder) return KINDS.map(() => null); return this.kindOrder.map((k, i) => (i < this.openKinds || this.phase === 'over' ? k : null)); }
    marchLimit(p) { const q = p === undefined ? this.current : p; return (this.event === 'rain' ? 1 : LIMIT.march) + this.modVal(q, 'march'); }
    canMarch(a, b) { return NB[a].includes(b) && !(this.event === 'typhoon' && isSea(a, b)); }
    // 연속 진군: 진군 카드 한 장으로 내 구니 한 곳을 거쳐 2칸까지. a→via→b 둘 다 길이 있어야 하고 via는 p의 구니.
    canMarchVia(p, a, via, b) { return via !== a && via !== b && a !== b && this.owner[via] === p && this.canMarch(a, via) && this.canMarch(via, b); }
    // a에서 b로 거쳐 갈 수 있는 내 구니들(바로 이웃이면 빈 배열)
    marchVias(p, a, b) { return NB[a].filter((v) => this.canMarchVia(p, a, v, b)); }
    // a에서 진군으로 닿는 곳: 이웃 + 내 구니를 거친 2칸
    marchTargets(p, a) {
      const out = new Set(NB[a].filter((b) => this.canMarch(a, b)));
      for (const v of NB[a]) if (this.owner[v] === p && this.canMarch(a, v)) for (const b of NB[v]) if (b !== a && this.canMarch(v, b)) out.add(b);
      return [...out];
    }

    _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    _shuffle(arr) { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(this._rand() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; }
    // 동률 차례 제비뽑기: tiebreak[k] = k번째로 앞서는 좌석. 계절마다 새로 뽑는다.
    // 맞붙은 배치: 가문마다 이어진 구니 3곳, 둘째 가문부터는 이미 놓인 가문 땅에 닿게 시작(교토 제외)
    _borderHomes(n) {
      const all = PROV.map((_, i) => i);
      for (let t = 0; t < 5000; t++) {
        const own = Array(PROV.length).fill(null), homes = [];
        const free = (i) => own[i] === null && i !== CAPITAL;
        let ok = true;
        for (let p = 0; p < n && ok; p++) {
          const c = all.filter((i) => free(i) && (p === 0 || NB[i].some((j) => own[j] !== null)));
          if (!c.length) { ok = false; break; }
          const set = [c[Math.floor(this._rand() * c.length)]]; own[set[0]] = p;
          while (set.length < 3) {
            const nx = [...new Set(set.flatMap((i) => NB[i]))].filter(free);
            if (!nx.length) { ok = false; break; }
            const k = nx[Math.floor(this._rand() * nx.length)]; set.push(k); own[k] = p;
          }
          homes.push(set);
        }
        if (!ok) continue;
        // 공정성: 모든 가문이 다른 가문과 맞닿고, 둘레의 빈 중립 구니 수와 맞닿은 적 구니 수가 엇비슷할 때만
        const ring = (set, f) => new Set(set.flatMap((i) => NB[i]).filter((j) => !set.includes(j) && f(j))).size;
        const F = homes.map((set) => ring(set, (j) => own[j] === null)), Ec = homes.map((set) => ring(set, (j) => own[j] !== null));
        if (Ec.some((e) => e === 0) || Math.max(...F) - Math.min(...F) > BORDER_SPREAD[n] || Math.max(...Ec) - Math.min(...Ec) > BORDER_SPREAD[n]) continue;
        return this._shuffle(homes); // 놓은 순서(안쪽·바깥쪽)가 좌석에 묶이지 않게
      }
      throw new Error('맞붙은 배치 실패');
    }
    _drawTiebreak() { this.tiebreak = this._shuffle(this.seats); }

    provCount(p) { let n = 0; for (const o of this.owner) if (o === p) n++; return n; }

    // 이번 계절 차례: 칙령을 다 고른 뒤엔 칙령 번호 순, 그 전엔 지난 계절 차례
    marchOrder() {
      if (this.edictOf.every((k) => k !== null)) return this.seats.slice().sort((a, b) => this.edictOf[a] - this.edictOf[b]);
      return this.turn.slice();
    }

    // 공매 순서: 많이 건 쪽 먼저, 같으면 지난 차례가 앞선 쪽
    bidOrder() { return this.seats.slice().sort((a, b) => this.bids[b] - this.bids[a] || this.turn.indexOf(a) - this.turn.indexOf(b)); }
    freeEdicts() { return [...Array(this.nEdicts).keys()].filter((k) => !this.edictOf.includes(k)); }
    clanOf(p) { return CLAN_POOL[this.clans[p]]; }
    clanName(p) { return CLAN_POOL[this.clans[p]].name; }

    planErrors(p, orders) {
      const err = [];
      if (!Array.isArray(orders)) return ['계획이 배열이 아님'];
      if (orders.length > MAX_ORDERS) err.push('행동은 5장까지');
      const seen = new Set(), cnt = { tax: 0, recruit: 0, march: 0, build: 0 };
      for (const o of orders) {
        if (!o || typeof o !== 'object' || !Number.isInteger(o.prov) || o.prov < 0 || o.prov >= PROV.length) { err.push('구니 번호'); continue; }
        if (seen.has(o.prov)) err.push('같은 구니에 행동 둘');
        seen.add(o.prov);
        if (this.owner[o.prov] !== p) err.push('내 구니가 아님');
        if (!(o.kind in LIMIT)) { err.push('행동 종류'); continue; }
        if (++cnt[o.kind] > (o.kind === 'march' ? this.marchLimit(p) : LIMIT[o.kind])) err.push(o.kind + ' 개수 초과');
        if (o.kind === 'march' && o.via !== undefined) {
          if (!Number.isInteger(o.via) || !NB[o.prov].includes(o.via) || !NB[o.via].includes(o.to) || o.via === o.to || o.prov === o.to) err.push('거쳐 갈 길이 아님');
          else if (this.owner[o.via] !== p) err.push('거쳐 가는 구니는 내 구니여야 함');
          else if (!this.canMarchVia(p, o.prov, o.via, o.to)) err.push('태풍: 바다 건너 진군 금지');
          if (!Number.isInteger(o.n) || o.n < 1) err.push('병력 수');
        } else if (o.kind === 'march') {
          if (!NB[o.prov].includes(o.to)) err.push('이웃이 아닌 목적지');
          else if (!this.canMarch(o.prov, o.to)) err.push('태풍: 바다 건너 진군 금지');
          if (!Number.isInteger(o.n) || o.n < 1) err.push('병력 수');
        }
      }
      return err;
    }

    play(move) {
      if (!move || typeof move !== 'object') throw new Error('Illegal move');
      if (this.phase === 'home') {
        const p = this.current, i = move.prov;
        if (move.type !== 'home' || !this.homeOptions(p).includes(i)) throw new Error('Illegal move');
        const k = this.provCount(p);
        this.owner[i] = p; this.troops[i] = DRAFT_TROOPS[k]; this.reserve[p] -= DRAFT_TROOPS[k];
        const ev = [{ type: 'home', player: p, prov: i, n: DRAFT_TROOPS[k], pick: k }];
        this.draftQueue.shift();
        if (this.draftQueue.length) { this.current = this.draftQueue[0]; return ev; }
        this._startSeason(ev);
        return ev;
      }
      if (this.phase === 'bid') {
        const p = this.current, b = move.gold;
        if (move.type !== 'bid' || !Number.isInteger(b) || b < 0 || b > this.gold[p]) throw new Error('Illegal move');
        this.bids[p] = b; this.current++;
        if (this.current < this.n) return [{ type: 'bid', player: p }];
        for (let q = 0; q < this.n; q++) this.gold[q] -= this.bids[q];
        this.pickQueue = this.bidOrder(); this.phase = 'pick'; this.current = this.pickQueue[0];
        return [{ type: 'bids', bids: this.bids.slice(), order: this.pickQueue.slice() }];
      }
      if (this.phase === 'pick') {
        const p = this.current, k = move.edict;
        if (move.type !== 'edict' || !this.freeEdicts().includes(k)) throw new Error('Illegal move');
        this.edictOf[p] = k; this.gold[p] += EDICTS[k].gold;
        const ev = [{ type: 'edict', player: p, edict: k }];
        const left = this.pickQueue.filter((q) => this.edictOf[q] === null);
        if (left.length === 1 && this.freeEdicts().length === 1) { const q = left[0], kk = this.freeEdicts()[0]; this.edictOf[q] = kk; this.gold[q] += EDICTS[kk].gold; ev.push({ type: 'edict', player: q, edict: kk, forced: true }); }
        if (this.edictOf.every((x) => x !== null)) { this.phase = 'plan'; this.current = 0; ev.push({ type: 'turn', order: this.marchOrder() }); }
        else this.current = this.pickQueue.find((q) => this.edictOf[q] === null);
        return ev;
      }
      if (this.phase !== 'plan' || move.type !== 'plan') throw new Error('Illegal move');
      const orders = move.orders;
      if (this.planErrors(this.current, orders).length) throw new Error('Illegal move');
      this.plans[this.current] = orders.map((o) => (o.kind === 'march' ? { prov: o.prov, kind: o.kind, to: o.to, n: o.n, ...(o.via !== undefined ? { via: o.via } : {}) } : { prov: o.prov, kind: o.kind }));
      const p = this.current;
      this.current++;
      if (this.current < this.n) return [{ type: 'planned', player: p }];
      const ev = [];
      this._resolve(ev);
      this._tally(ev);
      return ev;
    }

    _resolve(ev) {
      const plans = this.plans;
      ev.push({ type: 'reveal', plans: plans.map((pl) => pl.map((o) => ({ ...o }))) });
      const order = this.marchOrder();
      const kinds = this.kindOrder.slice();
      this.lastOrder = kinds.slice();
      ev.push({ type: 'order', kinds: kinds.slice(), players: order.slice() });
      for (const kind of kinds) {
        ev.push({ type: 'card', kind });
        for (const p of order) for (const o of plans[p]) if (o.kind === kind) this._act(p, o, ev);
      }
      this._kyoto(ev);
      if (this.raidsOn) this._raid(ev);
      if (this.round % 3 === 0) { this._winter(ev); if (this.goalsOn) this._goalScan(ev); this._score(ev); this._flush(ev); this.unrest.fill(0); }
      else if (this.goalsOn) this._goalScan(ev);
      if (this.round === this.rounds) {
        this.isOver = true; this.phase = 'over';
        const best = Math.max(...this.scores);
        this.winners = this.seats.filter((q) => this.scores[q] === best);
        ev.push({ type: 'gameOver', scores: this.scores.slice(), winners: this.winners.slice() });
        return;
      }
      this.turn = order.slice();
      this.round++; this.plans = Array(this.n).fill(null); this.current = 0;
      this._startSeason(ev);
    }

    _act(p, o, ev) {
      if (o.kind === 'tax') {
        if (this.owner[o.prov] !== p) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'tax' }); return; }
        // 불만이 쌓인 구니를 또 징세하면 농민 봉기부터
        if (this.unrest[o.prov] > 0 && !this._uprising(o.prov, REBELS + this.unrest[o.prov], 'tax', ev)) return;
        const gain = this.taxGain(p, o.prov); this.gold[p] += gain; this.unrest[o.prov]++; this.modUse[p].tax++;
        ev.push({ type: 'tax', player: p, prov: o.prov, gain, unrest: this.unrest[o.prov], trade: this.tradeOk(p, o.prov) });
      } else if (o.kind === 'recruit') {
        if (this.owner[o.prov] !== p) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'recruit' }); return; }
        const n = Math.min(this.recruitSize(p), this.reserve[p]);
        if (!n) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'recruit' }); return; }
        this.reserve[p] -= n; this.troops[o.prov] += n; ev.push({ type: 'recruit', player: p, prov: o.prov, n });
      } else if (o.kind === 'march') {
        const via = o.via;
        // 거쳐 가는 구니를 그 사이 잃었으면 진군 무산
        const pathOk = via === undefined ? this.canMarch(o.prov, o.to) : this.canMarchVia(p, o.prov, via, o.to);
        if (this.owner[o.prov] !== p || this.troops[o.prov] < 2 || !pathOk) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'march', ...(via !== undefined ? { via } : {}) }); return; }
        const n = Math.min(o.n, this.troops[o.prov] - 1);
        if (this.owner[o.to] === p) { this.troops[o.prov] -= n; this.troops[o.to] += n; ev.push({ type: 'move', player: p, from: o.prov, to: o.to, n, ...(via !== undefined ? { via } : {}) }); }
        else { this._battle(p, o.prov, o.to, n, ev, via); if (via !== undefined) ev[ev.length - 1].via = via; }
      } else if (o.kind === 'build') {
        const cost = this.buildCost(p);
        // 다회: 성이 이미 있는 구니에 축성 카드 = 금 TEA_COST를 내고 승점 +TEA_PTS(교토면 +1 더). opts.tea가 켜진 판에서만.
        if (this.teaOn && this.owner[o.prov] === p && this.castle[o.prov]) {
          if (this.gold[p] < TEA_COST) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'build' }); return; }
          const pts = TEA_PTS + (o.prov === CAPITAL ? 1 : 0);
          this.gold[p] -= TEA_COST; this.scores[p] += pts;
          ev.push({ type: 'tea', player: p, prov: o.prov, cost: TEA_COST, pts, scores: this.scores.slice() }); return;
        }
        if (this.owner[o.prov] !== p || this.castle[o.prov] || this.gold[p] < cost) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'build' }); return; }
        this.gold[p] -= cost; this.castle[o.prov] = true; ev.push({ type: 'build', player: p, prov: o.prov, cost });
      }
    }

    // 이번 계절 행동 순서(테스트는 이 함수를 바꿔 끼울 수 있다)
    _kindOrder() { return this._shuffle(KINDS); }

    _drawWell(k) {
      const w = this._shuffle(this.well);
      this.well = w.slice(k);
      return w.slice(0, k);
    }

    _battle(p, from, to, n, ev, via) {
      const d = this.owner[to], dc = d === null ? GRAY : d, m = this.troops[to];
      const atk = this.atkBonus(p, from, to, via, true), bonus = this.defBonus(to);
      // 가보 '안개 큐브': 싸우기 전에 예비 병력에서 제 색 큐브를 탑에 더 넣는다
      this._towerAdd(p); if (d !== null) this._towerAdd(d);
      const before = this.well.length;
      this.troops[from] -= n;
      for (let i = 0; i < n; i++) this.well.push(p);
      for (let i = 0; i < m; i++) this.well.push(dc);
      this.troops[to] = 0;
      const drawn = this._drawWell(n + m);
      const A = drawn.filter((c) => c === p).length, Dtok = drawn.filter((c) => c === dc).length;
      const D = Dtok + bonus, AA = A + atk;
      const win = AA > D;
      const survivors = win ? Math.min(A, AA - D) : Math.min(Dtok, D - AA);
      const winC = win ? p : dc;
      let keep = survivors;
      for (const c of drawn) {
        if (c === winC && keep > 0) { keep--; continue; }
        if (c !== GRAY) this.reserve[c]++;
      }
      if (win) this.owner[to] = p;
      this.troops[to] = survivors;
      ev.push({ type: 'battle', player: p, from, to, n, defender: d, m, drawn: { A, Dtok, bonus, atk, cubes: drawn.slice() }, towerBefore: before, towerAfter: this.well.length, win, survivors });
    }

    // ---------- 확률 계산(규칙을 바꾸지 않는 순수 계산) ----------
    // 안개 탑에서 K개를 뽑을 때 x(공격 색)·y(방어 색) 개수의 정확한 분포(다변량 초기하). 반환 [[a, d, prob], ...]
    _towerDist(x, y, z, K) {
      const C = (nn, kk) => { if (kk < 0 || kk > nn) return 0; let r = 1; for (let i = 1; i <= kk; i++) r = (r * (nn - kk + i)) / i; return r; };
      const tot = C(x + y + z, K), out = [];
      for (let a = 0; a <= Math.min(x, K); a++) for (let d = 0; d <= Math.min(y, K - a); d++) {
        const w = C(x, a) * C(y, d) * C(z, K - a - d);
        if (w) out.push([a, d, w / tot]);
      }
      return out;
    }
    // p가 from에서 to로 n명 공격할 때: 이길 확률, 이겼을 때 기대 생존, 방어 쪽 기대 생존(지금 탑 상태 기준)
    battleOdds(p, to, n, from, via) {
      const d = this.owner[to], dc = d === null ? GRAY : d, m = this.troops[to];
      const tp = this._towerCan(p), td = d === null ? 0 : this._towerCan(d);
      const x = this.well.filter((c) => c === p).length + n + tp, y = this.well.filter((c) => c === dc).length + m + td;
      const z = this.well.length + tp + td + n + m - x - y;
      const atk = this.atkBonus(p, from, to, via, false), bonus = this.defBonus(to);
      let win = 0, surv = 0, defSurv = 0;
      for (const [A, Dt, pr] of this._towerDist(x, y, z, n + m)) {
        const AA = A + atk, D = Dt + bonus;
        if (AA > D) { win += pr; surv += pr * Math.min(A, AA - D); } else defSurv += pr * Math.min(Dt, D - AA);
      }
      return { win, survIfWin: win ? surv / win : 0, defSurvIfHold: win < 1 ? defSurv / (1 - win) : 0 };
    }
    // 불만 구니를 또 징세하면 일어날 봉기를 진압할 확률
    uprisingOdds(i, r) {
      const p = this.owner[i], m = this.troops[i];
      if (r === undefined) r = REBELS + this.unrest[i];
      r = Math.max(1, r - this.modVal(p, 'rebels'));
      const x = this.well.filter((c) => c === p).length + m, y = this.well.filter((c) => c === GRAY).length + r;
      const z = this.well.length + m + r - x - y, bonus = this.castle[i] ? 2 : 0;
      let hold = 0;
      for (const [Dt, R, pr] of this._towerDist(x, y, z, m + r)) if (Dt + bonus >= R && Math.min(Dt, Dt + bonus - R) >= 1) hold += pr;
      return { hold, rebels: r };
    }

    upkeep(p) { return Math.max(0, Math.ceil(this.provCount(p) / UPKEEP_PER) - this.modVal(p, 'upkeep')); }
    // 가보 '안개 큐브': 이 좌석이 싸울 때 탑에 더 넣을 수 있는 제 색 큐브 수
    _towerCan(p) { return Math.min(this.modVal(p, 'tower'), this.reserve[p]); }
    _towerAdd(p) { const k = this._towerCan(p); for (let i = 0; i < k; i++) { this.well.push(p); this.reserve[p]--; } }

    // 농민 봉기: 구니 병력 vs 봉기군(회색) — 안개 탑. 지키면 true, 뺏기면 중립(성 무너짐) false.
    _uprising(i, r, cause, ev) {
      const p = this.owner[i], m = this.troops[i], before = this.well.length;
      r = Math.max(1, r - this.modVal(p, 'rebels'));
      for (let k = 0; k < m; k++) this.well.push(p);
      for (let k = 0; k < r; k++) this.well.push(GRAY);
      this.troops[i] = 0;
      const drawn = this._drawWell(m + r);
      const Dtok = drawn.filter((c) => c === p).length, R = drawn.filter((c) => c === GRAY).length;
      const bonus = this.castle[i] ? 2 : 0, D = Dtok + bonus;
      const keep0 = Math.min(Dtok, D - R), hold = D >= R && keep0 >= 1;
      let keep = hold ? keep0 : 0;
      for (const c of drawn) { if (c === p && keep > 0) { keep--; continue; } if (c !== GRAY) this.reserve[c]++; }
      const castleLost = !hold && this.castle[i];
      if (hold) { this.troops[i] = keep0; this.gold[p] += this.modVal(p, 'quellGold'); }
      else { this.owner[i] = null; this.castle[i] = false; this.troops[i] = Math.max(1, R - D); this.unrest[i] = 0; }
      ev.push({ type: 'uprising', player: p, prov: i, cause, rebels: r, m, drawn: { Dtok, R, bonus, cubes: drawn.slice() }, towerBefore: before, towerAfter: this.well.length, hold, survivors: this.troops[i], castleLost });
      return hold;
    }

    // 외침: 둘째 계절부터 계절 끝마다 RAID_P 확률로 바깥 세력이 가문 구니 하나를 친다(안개 탑, 봉기와 같은 방식).
    //  왜구 = 바다에 닿은 구니, 잇키 진격 = 낭인 2명 이상인 중립 구니에 맞닿은 구니. 세기 = 2 + 해(1년째 3, 2년째 4…).
    //  점수 선두 가문의 구니를 RAID_LEAD배 자주 노린다. 막으면 금 +1, 지면 그 구니는 중립(외침 무리가 눌러앉음).
    _raid(ev) {
      if (this.round >= 2 && this._rand() < RAID_P) this._raidOne(ev, false);
      // 선두 견제: 1등이 2등보다 RAID_GAP점 이상 앞서면 그 가문을 노린 외침이 한 번 더 온다(2년째부터)
      if (RAID_GAP && this.round >= 4) {
        const sc = this.seats.map((q) => this.scores[q]).sort((a, b) => b - a);
        if (sc[0] - sc[1] >= RAID_GAP) this._raidOne(ev, true);
      }
    }
    _raidOne(ev, onlyLead) {
      const best = Math.max(...this.scores), cand = [];
      PROV.forEach((_, i) => {
        const o = this.owner[i]; if (o === null) return;
        if (onlyLead && this.scores[o] !== best) return;
        const w = this.scores[o] === best && best > 0 ? RAID_LEAD : 1;
        if (!INLAND.includes(i)) cand.push({ i, kind: 'wako', w });
        const src = NB[i].filter((j) => this.owner[j] === null && j !== CAPITAL && this.troops[j] >= 2);
        if (src.length) cand.push({ i, kind: 'ikki', from: src[0], w });
      });
      if (!cand.length) return;
      let x = this._rand() * cand.reduce((a, c) => a + c.w, 0), pick = cand[cand.length - 1];
      for (const c of cand) { x -= c.w; if (x < 0) { pick = c; break; } }
      const p = this.owner[pick.i], lead = this.scores[p] === best && best > 0, year = Math.ceil(this.round / 3);
      if (pick.kind === 'ikki') this.troops[pick.from] = Math.max(1, this.troops[pick.from] - 1);
      const hold = this._uprising(pick.i, RAID_BASE + year + (lead ? RAID_LEAD_STR : 0), pick.kind, ev);
      if (hold) this.gold[p] += RAID_GOLD;
      ev.push({ type: 'raid', kind: pick.kind, prov: pick.i, from: pick.from, player: p, lead, hunt: onlyLead, hold, gold: hold ? RAID_GOLD : 0 });
    }

    // ---------- 비밀 목표 ----------
    _newTrack(n) { return { lost: Array(n).fill(false), took: Array(n).fill(0), teas: Array(n).fill(0) }; }
    _drawGoals() {
      const ids = GOALS.filter((g) => this.teaOn || g.id !== 'tea').map((g) => g.id);
      this.goals = this.seats.map((p) => {
        if (this.goalSeats && !this.goalSeats.includes(p)) return null;
        const id = ids[Math.floor(this._rand() * ids.length)];
        if (id !== 'region') return { id };
        // 지방 목표: 내 구니가 있는 지방 중 하나(없으면 아무 지방)
        const mine = PROV.map((_, i) => i).filter((i) => this.owner[i] === p);
        const r = mine.length ? PROV[mine[Math.floor(this._rand() * mine.length)]].region : Math.floor(this._rand() * REGIONS.length);
        return { id, region: r };
      });
    }
    _goalScan(ev) {
      const t = this.goalTrack;
      for (const e of ev) {
        if (e.type === 'battle' && e.win && e.defender !== null && e.defender !== undefined) { t.took[e.player]++; t.lost[e.defender] = true; }
        else if (e.type === 'uprising' && !e.hold) t.lost[e.player] = true;
        else if (e.type === 'tea') t.teas[e.player]++;
      }
    }
    goalProgress(p) {
      const g = this.goals[p]; if (!g) return null;
      const own = PROV.map((_, i) => i).filter((i) => this.owner[i] === p), t = this.goalTrack;
      switch (g.id) {
        case 'kyoto': return { have: [CAPITAL, ...NB[CAPITAL]].filter((i) => this.owner[i] === p).length, need: GOAL_NEED.kyoto };
        case 'castle': return { have: own.filter((i) => this.castle[i]).length, need: GOAL_NEED.castle };
        case 'gold': return { have: this.gold[p], need: GOAL_NEED.gold };
        case 'coast': return { have: own.filter((i) => !INLAND.includes(i)).length, need: GOAL_NEED.coast };
        case 'inland': return { have: own.filter((i) => INLAND.includes(i)).length, need: GOAL_NEED.inland };
        case 'region': { const c = this.regionCounts(g.region), mx = Math.max(...c.filter((_, q) => q !== p)); return { have: c[p] > mx ? 1 : 0, need: 1, mine: c[p], top: mx }; }
        case 'quiet': return { have: t.lost[p] ? 0 : 1, need: 1 };
        case 'wins': return { have: t.took[p], need: GOAL_NEED.wins };
        case 'tea': return { have: t.teas[p], need: GOAL_NEED.tea };
      }
      return null;
    }
    goalMet(p) { const g = this.goalProgress(p); return !!g && g.have >= g.need; }

    // 상경: 계절 끝에 야마시로를 가진 가문은 금·승점 +1
    _kyoto(ev) {
      const o = this.owner[CAPITAL];
      if (o === null) return;
      const kg = KYOTO_GOLD + this.modVal(o, 'kyotoGold'), kp = KYOTO_PTS + this.modVal(o, 'kyotoPts');
      this.gold[o] += kg; this.scores[o] += kp;
      ev.push({ type: 'kyoto', player: o, gold: kg, pts: kp, scores: this.scores.slice() });
    }

    // 겨울 군량: 구니 2곳마다 금 1. 모자란 만큼 불만 큰(같으면 병력 적은) 구니부터 봉기.
    _winter(ev) {
      for (const p of this.seats) {
        const need = this.upkeep(p), paid = Math.min(need, this.gold[p]), short = need - paid;
        this.gold[p] -= paid;
        ev.push({ type: 'upkeep', player: p, need, paid, short });
        if (!short) continue;
        const cand = PROV.map((_, i) => i).filter((i) => this.owner[i] === p)
          .sort((a, b) => this.unrest[b] - this.unrest[a] || this.troops[a] - this.troops[b] || a - b).slice(0, short);
        for (const i of cand) this._uprising(i, REBELS + 1 + this.unrest[i], 'winter', ev);
      }
    }

    regionCounts(r) {
      const c = Array(this.n).fill(0);
      PROV.forEach((pv, i) => { if (pv.region === r && this.owner[i] !== null) c[this.owner[i]]++; });
      return c;
    }

    _score(ev) {
      const gain = Array(this.n).fill(0), detail = [];
      for (let i = 0; i < PROV.length; i++) { const o = this.owner[i]; if (o !== null) gain[o] += 1 + (this.castle[i] ? 1 : 0); }
      for (let r = 0; r < REGIONS.length; r++) {
        const c = this.regionCounts(r);
        const top = Math.max(...c);
        if (!top) { detail.push({ region: r, tops: [], bonus: 0 }); continue; }
        const tops = this.seats.filter((q) => c[q] === top);
        const bonus = tops.length === 1 ? 3 : 1;
        for (const q of tops) gain[q] += bonus + (tops.length === 1 ? this.modVal(q, 'region') : 0);
        detail.push({ region: r, tops, bonus });
      }
      // 비밀 목표: 그해 목표를 이룬 가문에 +GOAL_PTS (결산 이벤트에 공개)
      const goals = this.goalsOn ? this.seats.map((q) => { const gl = this.goals[q]; if (!gl) return null; const ok = this.goalMet(q); if (ok) gain[q] += GOAL_PTS; return { ...gl, ok }; }) : null;
      const fame = this.seats.map((q) => this.fameAt(q, this.round / 3));
      for (let q = 0; q < this.n; q++) { gain[q] += fame[q] + this.modVal(q, 'score'); this.scores[q] += gain[q]; }
      ev.push({ type: 'score', round: this.round, gain, fame, scores: this.scores.slice(), regions: detail, ...(goals ? { goals } : {}) });
      if (this.goalsOn) { this.goals = Array(this.n).fill(null); this.goalTrack = this._newTrack(this.n); }
    }

    // y년째 겨울의 명망 점수: 기본값 × y/5.5 (3인은 × y²/38.5) — 10년 합계는 기본값 × 10. 2년 판은 마지막 결산에 기본값.
    fameAt(p, y) { const b = this.famePts ? this.famePts[p] : 0; if (!b) return 0; if (this.famePow === 0) return y === this.years ? b : 0; return Math.round(b * (this.famePow === 2 ? y * y / 38.5 : y / 5.5)); }

    _flush(ev) {
      for (const c of this.well) if (c !== GRAY) this.reserve[c]++;
      this.well = Array(TOWER_BASE).fill(GRAY);
      ev.push({ type: 'flush' });
    }

    // 전적 집계(결과 화면용): 전투 승패·점령·상경·봉기·축성·징세, 해마다 점수, 가장 큰 전투
    _newStats() {
      const z = () => Array(this.n).fill(0);
      return { win: z(), loss: z(), held: z(), fell: z(), take: z(), kyoto: z(), quell: z(), revolt: z(), built: z(), taxGold: z(), peak: z(), years: [], epic: null };
    }
    _tally(ev) {
      const st = this.stats || (this.stats = this._newStats());
      for (const e of ev) {
        if (e.type === 'battle') {
          const d = e.defender;
          if (e.win) { st.win[e.player]++; st.take[e.player]++; if (d !== null) st.fell[d]++; } else { st.loss[e.player]++; if (d !== null) st.held[d]++; }
          if (d !== null) { const size = e.n + e.m; if (!st.epic || size > st.epic.size) st.epic = { size, round: this.round, player: e.player, defender: d, to: e.to, n: e.n, m: e.m, win: e.win }; }
        } else if (e.type === 'uprising') { if (e.hold) st.quell[e.player]++; else st.revolt[e.player]++; }
        else if (e.type === 'kyoto') st.kyoto[e.player]++;
        else if (e.type === 'build') st.built[e.player]++;
        else if (e.type === 'tax') st.taxGold[e.player] += e.gain;
        else if (e.type === 'score') st.years.push(e.scores.slice());
      }
      for (let p = 0; p < this.n; p++) st.peak[p] = Math.max(st.peak[p], this.provCount(p));
    }

    clone() {
      const g = Object.create(DaimyoGame.prototype);
      g.n = this.n; g.seats = this.seats.slice(); g.clans = this.clans.slice(); g.nEdicts = this.nEdicts; g.draft = this.draft; g.years = this.years; g.rounds = this.rounds;
      g.draftQueue = this.draftQueue.slice();
      g.kindOrder = this.kindOrder ? this.kindOrder.slice() : null; g.openKinds = this.openKinds;
      g.owner = this.owner.slice(); g.troops = this.troops.slice(); g.castle = this.castle.slice(); g.unrest = this.unrest.slice();
      g.gold = this.gold.slice(); g.reserve = this.reserve.slice(); g.well = this.well.slice();
      g.round = this.round; g.phase = this.phase; g.current = this.current;
      g.plans = this.plans.map((pl) => (pl ? pl.map((o) => ({ ...o })) : null));
      g.famePts = this.famePts.slice(); g.famePow = this.famePow; g.scores = this.scores.slice(); g.isOver = this.isOver; g.winners = this.winners.slice(); g.tiebreak = this.tiebreak.slice();
      g.lastOrder = this.lastOrder ? this.lastOrder.slice() : null;
      g.useEvents = this.useEvents; g.raidsOn = this.raidsOn; g.teaOn = this.teaOn; g.goalsOn = this.goalsOn; g.goalSeats = this.goalSeats; g.goals = this.goals.map((x) => (x ? { ...x } : null)); g.goalTrack = { lost: this.goalTrack.lost.slice(), took: this.goalTrack.took.slice(), teas: this.goalTrack.teas.slice() }; g.layout = this.layout; g.turn = this.turn.slice(); g.eventDeck = this.eventDeck.slice(); g.seasonLog = [];
      g.event = this.event; g.bids = this.bids.slice(); g.edictOf = this.edictOf.slice(); g.pickQueue = this.pickQueue.slice();
      g._rngState = this._rngState;
      g.mods = this.mods ? this.mods.map((m) => (m ? { ...m } : null)) : null; g.powers = this.powers ? this.powers.map((m) => ({ ...m })) : null; g.modUse = this.modUse.map((u) => ({ ...u }));
      if (this.stats) { const st = this.stats; g.stats = {}; for (const k in st) g.stats[k] = Array.isArray(st[k]) ? st[k].map((x) => (Array.isArray(x) ? x.slice() : x)) : st[k] && typeof st[k] === 'object' ? { ...st[k] } : st[k]; }
      return g;
    }
  }

  // 이어하기: 같은 옵션(시드 포함)으로 새로 만들고 저장된 수를 차례로 다시 둔다(엔진은 시드로 결정된다)
  function replay(opts, moves) { const g = new DaimyoGame(opts); for (const m of moves) g.play(m); return g; }

  const api = { RAID_GAP, GOALS, GOAL_PTS, GOAL_NEED, INLAND, TEA_COST, TEA_PTS, replay, FAME_YEARS, KYOTO_GOLD, KYOTO_PTS, TRADE_GOLD, MAX_YEARS, REBELS, UPKEEP_PER, OPEN_KINDS, CLAN_POOL, HISTORIC, DRAFT_PICKS, EDICTS, EVENTS, isSea, START_TROOPS, START_CASTLES, DaimyoGame, PROV, ROADS, NB, REGIONS, NAMES, CLANS, KINDS, ROUNDS, SUPPLY, GRAY, HOME, CAPITAL, BUILD_COST, TOWER_BASE, MAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DaimyoEngine = api;
}(typeof self !== 'undefined' ? self : this));
