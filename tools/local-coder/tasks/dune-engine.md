# 작업: dune/js/engine.js 작성

순수 JS UMD 파일 engine.js 하나. 외부 의존 없음. 테스트: node ../../tests/dune-sim-eval.mjs
UMD: (function (root) { 'use strict'; ...정의... const api = { DuneGame, CARDS, CELL, OPP, ACTIONS, ROUNDS, HAND_MAX, TABLE_MAX }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.DuneEngine = api; }(typeof self !== 'undefined' ? self : this));

## 상수
ROUNDS=12, HAND_MAX=3, TABLE_MAX=10.
CELL = [[0,1],[0,2],[0,3],[1,4],[2,4],[3,4],[4,3],[4,2],[4,1],[3,0],[2,0],[1,0]]
OPP = [8,7,6,11,10,9,2,1,0,5,4,3]
ACTIONS = [{gain:[2,0,0,0]},{gain:[0,1,0,0]},{gain:[0,0,1,0]},{gain:[0,0,0,1]},{gain:[1,1,0,0]},{build:true},{gain:[1,0,1,0]},{gain:[0,1,1,0]},{draw:true},{gain:[0,0,2,0]},{gain:[0,0,0,1]},{build:true}]
COL_OF = {0:1,1:2,2:3,8:1,7:2,6:3}   (열 칸 → 열 번호)
ROW_OF = {3:1,4:2,5:3,11:1,10:2,9:3} (행 칸 → 행 번호)
CARDS: t=0..4, k=0..7 순서로 push({ id: t*8+k, tribe: t, cost, pts }):
  n = [2,2,3,3,3,4,4,5][k]; pts = [1,1,2,2,2,3,3,4][k]; cost=[0,0,0]; off=(t+k)%3; for j<n: cost[(off+j)%3]++.

## RNG (메서드)
_rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
_shuffle(arr): 복사본, j = 길이-1 → 1, k = Math.floor(this._rand()*(j+1)), 교환.

## 생성자
_rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
deck = _shuffle([0..39]); center = []; 9번 center.push(deck.pop());
hands=[[],[]]; table=[[],[]]; goods=[[1,1,1,1],[1,1,1,1]]; caravans = Array(12).fill(null);
storm=0; round=0; start=0; current=0; placed=[0,0]; phase='place'; pending=null; isOver=false; winner=null; _queue=[].

## 메서드
canAfford(p, id): c = CARDS[id].cost; need = Σ_{k=0..2} max(0, c[k] - goods[p][k]); return need <= goods[p][3].
_pay(p, id): k=0..2: use = min(goods[p][k], c[k]); goods[p][k] -= use; goods[p][3] -= c[k] - use.
claims(p): C=[], R=[]; a=0..11에서 caravans[a]===p 이면 COL_OF[a]가 있으면 C에, ROW_OF[a]가 있으면 R에 넣기.
  out=[]; for r of R, for c of C: out.push((r-1)*3+(c-1)); 중복 제거 후 오름차순 반환.
_canPlace(a): caravans[a]===null && a!==storm && caravans[OPP[a]] !== 1-current.
legalMoves():
  isOver → [].
  phase 'place': ms = a=0..11 중 _canPlace면 {type:'place', a}; 비면 [{type:'skip'}].
  phase 'build': p=pending.p; ms = hands[p]의 각 id(손 순서) 중 canAfford(p,id)면 {type:'build', card:id}; 끝에 {type:'build', card:null}.
  phase 'claim': p, id=center[pending.ci]; ms=[]; canAfford(p,id) && table[p].length<10 → {type:'claim', act:'buy'}; hands[p].length<3 → {type:'claim', act:'hold'}; 항상 {type:'claim', act:'skip'}.
play(move):
  !move || typeof move !== 'object' || isOver → throw new Error('Illegal move').
  legalMoves().some(m => m.type===move.type && m.a===move.a && m.card===move.card && m.act===move.act) 아니면 throw.
  ev=[]; p=current.
  'place' / 'skip': place면 caravans[a]=p, ev.push({type:'place', player:p, a}); skip이면 ev.push({type:'skip', player:p}). placed[p]++.
     o=1-p; if (placed[o] < 3) current=o; else if (placed[p] < 3) current=p; else { _startResolve(); _run(ev); } return ev.
  'build': card !== null 이면 _pay(p,card); hands[p]에서 제거; table[p].push(card); ev.push({type:'build', player:p, card}).
     pending=null; _run(ev); return ev.
  'claim': ci=pending.ci; id=center[ci];
     buy → _pay(p,id); table[p].push(id); center[ci]=null; ev.push({type:'buy', player:p, ci, card:id})
     hold → hands[p].push(id); center[ci]=null; ev.push({type:'hold', player:p, ci, card:id})
     skip → ev.push({type:'pass', player:p, ci})
     pending=null; _run(ev); return ev.
_startResolve(): _queue=[]; for p of [start, 1-start]: a=0..11에서 caravans[a]===p 이면 _queue.push({p, a}); 그다음 claims(p)의 각 ci마다 _queue.push({p, ci}).
_run(ev): while (_queue.length) { t = _queue.shift();
   if (t.ci !== undefined) { if (center[t.ci] !== null) { phase='claim'; current=t.p; pending={p:t.p, kind:'claim', ci:t.ci}; return; } continue; }
   act = ACTIONS[t.a];
   gain → k=0..3 goods[t.p][k]+=gain[k]; ev.push({type:'gain', player:t.p, a:t.a, gain:act.gain.slice()}).
   draw → if (deck.length && hands[t.p].length<3) { c=deck.pop(); hands[t.p].push(c); ev.push({type:'draw', player:t.p, a:t.a, card:c}); } else ev.push({type:'draw', player:t.p, a:t.a, card:null}).
   build → if (table[t.p].length<10 && hands[t.p].some(id=>canAfford(t.p,id))) { phase='build'; current=t.p; pending={p:t.p, kind:'build', a:t.a}; return; }
  }
  큐가 비면 _endRound(ev).
_endRound(ev): ci=0..8: center[ci]===null 이면 center[ci] = deck.length ? deck.pop() : null.
  caravans=Array(12).fill(null); ev.push({type:'roundEnd', round}); round++; pending=null;
  if (round>=12 || table[0].length>=10 || table[1].length>=10) { isOver=true; phase='over'; s=scores();
     winner = s[0]!==s[1] ? (s[0]>s[1]?0:1) : table[0].length!==table[1].length ? (table[0].length>table[1].length?0:1) : null;
     ev.push({type:'gameOver', winner, scores:s}); return; }
  storm=round%12; start=round%2; current=start; placed=[0,0]; phase='place'.
scores(): p마다 pts=Σ CARDS[id].pts; cnt=[0,0,0,0,0] 마을별 장수; pts += 4*Math.min(...cnt) + Math.floor(goods[p][3]/2).
clone(): Object.create(DuneGame.prototype)에 deck·center·caravans·placed slice, hands·table·goods 안쪽 slice, pending은 객체 복사({...pending} 또는 null), _queue는 각 원소 객체 복사, 나머지(storm, round, start, current, phase, isOver, winner, _rngState) 복사.
