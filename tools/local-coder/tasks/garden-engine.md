# 작업: garden/js/engine.js 작성

순수 JS UMD 파일 engine.js 하나. 외부 의존 없음. 테스트: node ../../tests/garden-sim-eval.mjs
UMD: (function (root) { 'use strict'; ...정의... const api = { GardenGame, PIECES, ORIENTS, SIZE, END, HARVEST, PATCHES, ROCK, PATCH, BONUS_ROWS, BONUS_PTS }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.GardenEngine = api; }(typeof self !== 'undefined' ? self : this));

## 상수
SIZE=8, END=40, HARVEST=[5,10,15,20,25,30,35,40], PATCHES=[12,18,24,30,36], ROCK=-1, PATCH=-2, BONUS_ROWS=3, BONUS_PTS=5.
SHAPES = [ [모양 문자열 배열, 씨앗, 시간, 꽃], ... ] 24개, 순서대로:
[['##'],2,1,0], [['###'],2,2,0], [['#.','##'],1,3,0], [['####'],3,3,1], [['##','##'],6,5,2], [['###','.#.'],2,2,0],
[['.##','##.'],3,2,1], [['#..','###'],4,2,1], [['#####'],7,1,1], [['#...','####'],4,4,1], [['##','##','#.'],5,3,1],
[['###','.#.','.#.'],5,5,2], [['#.#','###'],1,2,0], [['#..','#..','###'],6,4,2], [['#..','##.','.##'],3,3,1],
[['.#.','###','.#.'],5,4,2], [['##.','.#.','.##'],2,3,0], [['.#..','####'],3,4,1], [['##..','.###'],2,2,0],
[['###','###'],8,6,3], [['#....','#####'],7,2,2], [['.#.','###','#.#'],4,6,2], [['#...#','#####'],1,4,0], [['#.#','###','#.#'],10,5,3]
PIECES[id] = { id, shape, cells, seeds, time, blooms } — cells = 모양에서 '#'인 [r,c]를 위→아래, 왼→오른 순.

## ORIENTS
norm(cells): mr = 최소 r, mc = 최소 c; 각 칸 [r-mr, c-mc]; (r, 그다음 c) 오름차순 정렬.
ORIENTS[id]: seen = Set; out = []; for flip of [false,true]: for rot 0..3: pts = cells.map(([r,c]) => flip ? [r,-c] : [r,c]); rot번 반복 pts = pts.map(([r,c]) => [c,-r]); n = norm(pts); key = JSON.stringify(n); 처음이면 out.push(n).

## RNG (그대로)
_rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
_shuffle(arr): 복사본, j = 길이-1 → 1, k = Math.floor(this._rand()*(j+1)), a[j]↔a[k].

## 생성자 (순서 중요)
_rngState = (opts.seed ?? Date.now()) >>> 0. rocks = []; while (rocks.length < 3) { const i = Math.floor(this._rand()*64); if (!rocks.includes(i)) rocks.push(i); } rocks 오름차순 정렬.
ring = _shuffle([0..23]); pos = 0. boards = 두 개의 64칸 null 배열, rocks 자리 = ROCK.
seeds=[8,8], time=[0,0], blooms=[0,0], pending=[0,0], patchTaken=[false×5], bonus=null, firstEnd=null, current=0, turn=0, isOver=false, winner=null.

## 메서드
- cellsOf(id,o,r,c): ORIENTS[id][o] 각 [dr,dc] → (r+dr)*8 + (c+dc). (범위 검사는 _fits에서)
- _fits(p,id,o,r,c): ORIENTS[id][o]가 있고, 모든 칸 0≤r+dr<8, 0≤c+dc<8, boards[p][칸] === null.
- choices(): n = min(3, ring.length); k=0..n-1 → {k, id: ring[(pos+k) % ring.length]}.
- legalMoves(): isOver → []. p=current. pending[p]>0 → 빈칸 i마다 {type:'patch', cell:i}.
  아니면 choices()의 각 {k,id}: seeds[p] >= PIECES[id].seeds 이면 o=0..ORIENTS[id].length-1, r=0..7, c=0..7 중 _fits면 {type:'buy',k,o,r,c}. 마지막에 {type:'rest'}.
- _key(m): m이 객체 아니면 ''. buy → 'b'+k+','+o+','+r+','+c, patch → 'p'+cell, rest → 'r', 그 외 ''.
- play(move): key = _key(move); key가 ''이거나 isOver거나 legalMoves() 중 같은 key가 없으면 throw new Error('Illegal move') (상태 변경 전에).
  p=current, o=1-p, ev=[].
  buy: id = ring[(pos+k)%ring.length]; cells = cellsOf(...); 칸마다 boards[p][i]=id; seeds[p]-=비용; blooms[p]+=꽃; idx=(pos+k)%ring.length; ring.splice(idx,1); pos = ring.length ? idx % ring.length : 0;
       ev.push({type:'buy',player:p,id,cells}); _advance(p, min(END, time[p]+PIECES[id].time), ev).
  rest: to = min(END, time[o]+1); steps = to-time[p]; seeds[p]+=steps; ev.push({type:'rest',player:p,steps}); _advance(p,to,ev).
  patch: boards[p][cell]=PATCH; pending[p]--; ev.push({type:'placePatch',player:p,cell}).
  turn++.
  pending[p]>0 이고 boards[p]에 null이 없으면 pending[p]=0, ev.push({type:'patchLost',player:p}).
  buy 또는 patch였고 bonus===null 이고 가득 찬 가로줄(8칸 모두 !== null) 수 >= 3 이면 bonus=p, ev.push({type:'bonus',player:p}).
  다음 차례: pending[p]>0 → current=p. 아니면 time 둘 다 END → isOver=true; s=scores(); winner = s[0].total>s[1].total?0 : s[1].total>s[0].total?1 : firstEnd; ev.push({type:'gameOver',winner,scores:s}).
   아니면 time[p]===END → current=o; time[o]===END → current=p; time[p]<time[o] → p; time[p]>time[o] → o; 같으면 p.
  return ev.
- _advance(p,to,ev): from=time[p]; HARVEST의 h마다 from<h<=to 이면 seeds[p]+=blooms[p], ev.push({type:'harvest',player:p,seeds:blooms[p]}).
  PATCHES[j]마다 from<칸<=to 이고 !patchTaken[j] 이면 patchTaken[j]=true, pending[p]++, ev.push({type:'patch',player:p}).
  time[p]=to; to===END 이고 firstEnd===null 이면 firstEnd=p.
- scores(): [0,1].map(p => { empty = boards[p]에서 null 수; b = bonus===p ? 5 : 0; return {seeds:seeds[p], empty, bonus:b, total: seeds[p] - empty*2 + b}; }).
- clone(): Object.create(GardenGame.prototype)에 boards(각 slice), rocks, ring, seeds, time, blooms, pending, patchTaken slice, 나머지 값 복사(pos,bonus,firstEnd,current,turn,isOver,winner,_rngState).
