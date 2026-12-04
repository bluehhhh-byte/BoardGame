# 작업: cactus/js/engine.js 작성

순수 JS UMD 파일 engine.js 하나. 외부 의존 없음. 테스트: node ../../tests/cactus-sim-eval.mjs
UMD: (function (root) { 'use strict'; ...정의... const api = { CactusGame, thorns, MAX_CARD, ROWS, ROW_MAX, HAND, ROUNDS, PLAYERS }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.CactusEngine = api; }(typeof self !== 'undefined' ? self : this));

## 상수·함수
MAX_CARD=80, ROWS=3, ROW_MAX=4, HAND=10, ROUNDS=3, PLAYERS=4.
thorns(v): v===55 → 7; v%11===0 → 5; v%10===0 → 3; v%5===0 → 2; 그 외 1.

## RNG (그대로)
_rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
_shuffle(arr): 복사본, j = 길이-1 → 1, k = Math.floor(this._rand()*(j+1)), a[j]↔a[k].

## 생성자
_rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0; piles = [[],[],[],[]]; pearls = [0,0,0,0]; round = 0; isOver = false; winner = null; _queue = []; this._deal();

## _deal()
d = this._shuffle([1..80]); hands[p] = d.slice(p*10, p*10+10).sort((a,b)=>a-b) (p=0..3); rows = [[d[40]],[d[41]],[d[42]]]; deck = d.slice(43);
picks = [null,null,null,null]; trick = 0; phase = 'pick'; current = 0; pending = null; _queue = [].

## legalMoves()
isOver → []. phase 'pick' → hands[current].map(card => ({type:'pick', card})). phase 'row' → [0,1,2].map(row => ({type:'row', row})).

## play(move)
검사(상태 바꾸기 전): move가 객체가 아니거나 isOver면 throw new Error('Illegal move').
- pick: phase==='pick' 이고 hands[current]에 move.card가 있어야 함(아니면 throw).
- row: phase==='row' 이고 move.row가 0,1,2 중 하나여야 함(아니면 throw).
- 그 외 type → throw.
ev = [].
pick: p=current; hands[p]에서 card 제거; picks[p]=card; ev.push({type:'pick', player:p});
  next = picks.findIndex(x => x === null). next >= 0 → current = next; return ev.
  아니면 ev.push({type:'reveal', picks: picks.slice()}); _queue = [0,1,2,3].sort((a,b) => picks[a]-picks[b]); this._resolve(ev); return ev.
row: p=current; c=pending; this._take(p, move.row, ev); rows[move.row] = [c]; pending = null; phase = 'pick'; _queue.shift(); this._resolve(ev); return ev.
  (row 단계에 들어갈 때 _queue[0]이 그 좌석이므로 여기서 shift)

## _take(p, r, ev)
cards = rows[r].slice(); piles[p].push(...cards); ev.push({type:'take', player:p, row:r, cards, thorns: cards 가시 합});

## _resolve(ev)
while (_queue.length) {
  p = _queue[0]; c = picks[p];
  r = -1; best = -1; for i in 0..2: end = rows[i][rows[i].length-1]; if (end < c && end > best) { best = end; r = i; }
  if (r < 0) { phase = 'row'; current = p; pending = c; ev.push({type:'needRow', player:p, card:c}); return; }
  if (rows[r].length === ROW_MAX) { this._take(p, r, ev); rows[r] = [c]; }
  else { rows[r].push(c); ev.push({type:'place', player:p, card:c, row:r}); if (c === best + 1) { pearls[p]++; ev.push({type:'tail', player:p, row:r}); } }
  _queue.shift();
}
// 트릭 끝
picks = [null,null,null,null]; trick++;
if (trick === HAND) {
  ev.push({type:'roundEnd', round}); round++;
  if (round === ROUNDS) { phase = 'over'; isOver = true; winner = this._winner(); ev.push({type:'gameOver', winner, scores: this.scores()}); return; }
  this._deal(); return;
}
phase = 'pick'; current = 0;

## 점수
score(p) = piles[p]의 thorns 합 − pearls[p]. scores() = [0,1,2,3].map(p => this.score(p)).
_winner(): s = scores(); best = 최소값; cand = s가 best인 좌석들; m = cand 중 piles 길이 최소; c2 = cand 중 piles 길이 === m; c2.length === 1 ? c2[0] : null.

## clone()
Object.create(CactusGame.prototype)에 rows/hands/piles는 안쪽 배열까지 slice, deck/picks/pearls/_queue slice, 나머지(round, trick, phase, current, pending, isOver, winner, _rngState) 복사.
