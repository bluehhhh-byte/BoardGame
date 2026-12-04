# 작업: plaza/js/engine.js 작성

순수 JS UMD 파일 engine.js 하나. 외부 의존 없음. 테스트: node ../../tests/plaza-sim-eval.mjs
UMD: (function (root) { 'use strict'; ...정의... const api = { PlazaGame, SIZE, DESIGNS, WILD, CRACK, CORNERS, GEMS, BOARD, POS, TARGET, HAND }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.PlazaEngine = api; }(typeof self !== 'undefined' ? self : this));

## 상수
SIZE=8, DESIGNS=30, WILD=30, CRACK=31, CORNERS=[0,7,56,63], GEMS=[27,28,35,36], TARGET=3, HAND=6.
DIRS = [[0,1],[1,0],[1,1],[1,-1]] (행 증가량, 열 증가량).

## RNG 함수 (모듈 수준, 상태 객체를 받음)
function mulberry(st) { let a = (st.s = (st.s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function shuffleWith(arr, st): 복사본 a; for j = a.length-1 → 1: k = Math.floor(mulberry(st)*(j+1)); a[j]↔a[k]. return a.

## 고정 판 (모듈 로드 때 한 번)
st = { s: 1919 }; ds = shuffleWith([0..29, 0..29], st)  (배열: 0,1,…,29 다음 다시 0,1,…,29)
BOARD = 길이 64; k=0; i=0..63: CORNERS.includes(i) ? -1 : ds[k++].
POS = 30개 빈 배열; i=0..63 순서로 BOARD[i] >= 0 이면 POS[BOARD[i]].push(i). (그래서 각 POS[d]는 오름차순 2칸)

## 클래스 PlazaGame
constructor(opts = {}):
  this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
  base = []; d=0..29: base.push(d, d); 4번 base.push(30); 4번 base.push(31);
  this.deck = this._shuffle(base);
  this.hands = [[],[]]; 6번 hands[0].push(deck.pop()); 6번 hands[1].push(deck.pop()); 둘 다 오름차순 정렬(a-b).
  cells = Array(64).fill(null); discard=[]; current=0; turn=0; swapped=false; passes=0; patterns=[[],[]]; score=[0,0]; isOver=false; winner=null.
_rand(): const st = { s: this._rngState }; const v = mulberry(st); this._rngState = st.s; return v.
_shuffle(arr): 복사본, j = 길이-1 → 1, k = Math.floor(this._rand()*(j+1)), 교환.

isLocked(i): p = cells[i]; p === null 이면 false; patterns[p].some(pt => pt.includes(i)).

_uses(card): 이 카드로 가능한 수 목록 (p = current, o = 1-p)
  card < 30: POS[card] 중 cells === null 인 칸마다 {type:'place', card, cell}
  card === 30: i=0..63, !CORNERS.includes(i) && cells[i] === null 이면 {type:'place', card:30, cell:i}
  card === 31: i=0..63, cells[i] === o && !isLocked(i) 이면 {type:'remove', card:31, cell:i}

legalMoves(): isOver면 []. ms=[]; hands[current]의 서로 다른 값 오름차순으로:
  u = _uses(c); u가 있으면 ms에 모두 추가; 없고 !swapped && deck.length>0 이면 ms.push({type:'swap', card:c}).
  ms가 비면 [{type:'pass'}]. 반환 ms.

play(move):
  !move || typeof move !== 'object' || isOver → throw new Error('Illegal move').
  합법 검사: legalMoves().some(m => m.type === move.type && m.card === move.card && m.cell === move.cell) 아니면 throw. (pass는 card·cell이 undefined라 그대로 비교됨)
  ev = []; p = current.
  'place': 손에서 move.card 1장 제거(indexOf+splice), discard.push(card), cells[cell]=p, passes=0, ev.push({type:'place', player:p, card, cell}).
     this._patterns(cell, p, ev). score[p] >= 3 이면 isOver=true; winner=p; ev.push({type:'gameOver', winner:p, score:score.slice()}); return ev.
     this._endTurn(ev, true); return ev.
  'remove': 손에서 31 제거, discard.push(31), victim = cells[cell]; cells[cell]=null; passes=0; ev.push({type:'remove', player:p, cell, victim}); _endTurn(ev, true); return ev.
  'swap': 손에서 card 제거, discard.push(card), hands[p].push(deck.pop()), 정렬, swapped=true, ev.push({type:'swap', player:p, card}); return ev.
  'pass': passes++; ev.push({type:'pass', player:p}); _endTurn(ev, false); return ev.

_endTurn(ev, draw):
  p = current; draw && deck.length > 0 이면 hands[p].push(deck.pop()), 정렬, ev.push({type:'draw', player:p, n:1}).
  turn++; swapped=false; current = 1-p.
  passes >= 2 || hands[current].length === 0 이면:
    isOver = true; s = 각 좌석의 돌 수(cells에서 === 0, === 1 개수)
    winner = score[0] !== score[1] ? (score[0] > score[1] ? 0 : 1) : s0 !== s1 ? (s0 > s1 ? 0 : 1) : null.
    ev.push({type:'gameOver', winner, score: score.slice()}).

_patterns(x, p, ev):
  r0 = Math.floor(x/8), c0 = x%8.
  for [dr,dc] of DIRS: for off = -4 → 0 (증가):
     cells5 = []; ok = true;
     for k=0..4: r = r0 + (off+k)*dr; c = c0 + (off+k)*dc; 판 밖(r<0||r>7||c<0||c>7)이면 ok=false; break.
        i = r*8+c; CORNERS.includes(i) 또는 cells[i] === p 아니면 ok=false; break. cells5.push(i).
     ok가 아니면 continue.
     sorted = cells5 오름차순. patterns[p] 각각 pt와 겹치는 칸 수(sorted 중 pt.includes)가 2 이상이면 continue.
     patterns[p].push(sorted); gem = sorted.some(i => GEMS.includes(i)); pts = gem ? 2 : 1; score[p] += pts;
     ev.push({type:'pattern', player:p, cells: sorted, gem, points: pts}).

clone(): Object.create(PlazaGame.prototype)에 cells·deck·discard·score slice, hands·patterns 안쪽까지(patterns는 무늬 배열까지) 복사, 나머지(current, turn, swapped, passes, isOver, winner, _rngState) 복사.
