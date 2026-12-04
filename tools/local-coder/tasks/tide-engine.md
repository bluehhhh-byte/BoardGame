# 작업: tide/js/engine.js 작성

순수 JS UMD 파일 engine.js 하나. 외부 의존 없음. 테스트: node ../../tests/tide-sim-eval.mjs
UMD: (function (root) { 'use strict'; ...정의... const api = { TideGame, LOW, HIGH, HAND, PILES }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.TideEngine = api; }(typeof self !== 'undefined' ? self : this));

## 상수
LOW=2, HIGH=79, HAND=6, PILES=4. 줄 0·1 = 밀물(오름), 2·3 = 썰물(내림).

## RNG (그대로)
_rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
_shuffle(arr): 복사본, j = 길이-1 → 1, k = Math.floor(this._rand()*(j+1)), a[j]↔a[k].

## 생성자
_rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
deck = _shuffle([2..79]); hands = [[],[]]; for p of [0,1]: 6번 hands[p].push(deck.pop()); 각 손 오름차순 정렬.
piles=[1,1,80,80]; hist=[[],[],[],[]]; marks=[null,null]; current=0; played=0; turn=0; isOver=false; won=false; left=78;
그리고 this._checkStuck([]) 호출(이벤트 배열은 버림).

## 메서드
- need(): deck.length > 0 ? 2 : 1
- canPlay(c, i): i < 2 ? (c > piles[i] || c === piles[i] - 10) : (c < piles[i] || c === piles[i] + 10)
- _plays(): hands[current]의 각 카드 c, i=0..3 중 canPlay면 {type:'play', card:c, pile:i}  (카드 순 → 줄 순)
- legalMoves(): isOver → []. ms = _plays(); played >= need() 이면 ms에 {type:'end', mark:null}, {type:'end', mark:0}, …, {type:'end', mark:3}, {type:'end', mark:'clear'} 6개 추가. return ms.
- _checkStuck(ev): !isOver && played < need() && _plays().length === 0 이면 isOver=true; won=false; ev.push({type:'gameOver', won:false, left}).
- play(move):
  검사(상태 바꾸기 전): !move || typeof move !== 'object' || isOver → throw new Error('Illegal move').
  type 'play': hands[current]에 card 있고 pile이 0..3 정수이고 canPlay(card,pile) 아니면 throw.
  type 'end': played >= need() 이고 mark가 null, 'clear', 0~3 정수 중 하나 아니면 throw.
  그 외 type → throw.
  ev = []; p = current.
  play: back = pile<2 ? card === piles[pile]-10 : card === piles[pile]+10;  (손에서 그 카드 제거) piles[pile]=card; hist[pile].push(card); played++; left--;
        ev.push({type:'play', player:p, card, pile, back});
        left === 0 이면 isOver=true; won=true; ev.push({type:'gameOver', won:true, left:0}); return ev.
        this._checkStuck(ev); return ev.
  end: mark가 'clear'면 marks[p]=null; 숫자면 marks[p]=mark; (null이면 그대로)
       ev.push({type:'end', player:p, mark:marks[p]});
       n=0; while (hands[p].length < 6 && deck.length) { hands[p].push(deck.pop()); n++; } hands[p] 정렬; n>0 이면 ev.push({type:'draw', player:p, n});
       turn++; played=0; nx = 1-p; current = hands[nx].length > 0 ? nx : p;
       this._checkStuck(ev); return ev.
- stars(): left===0 → 5; left<=5 → 4; left<=10 → 3; left<=20 → 2; 그 외 1.
- clone(): Object.create(TideGame.prototype)에 piles, deck, marks slice, hist·hands 안쪽까지 slice, 나머지(current, played, turn, isOver, won, left, _rngState) 복사.
