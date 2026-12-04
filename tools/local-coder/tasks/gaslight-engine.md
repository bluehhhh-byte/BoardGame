# 작업: gaslight/js/engine.js 작성

순수 JS UMD 파일 engine.js 하나. 외부 의존 없음. 테스트: node ../../tests/gaslight-sim-eval.mjs
UMD: (function (root) { 'use strict'; ...정의... const api = { GaslightGame, SIZE, PIECES, ORIS, LAMPS }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.GaslightEngine = api; }(typeof self !== 'undefined' ? self : this));

## 상수
SIZE=6, LAMPS=2.
PIECES = [ [[0,0]], [[0,0],[0,1]], [[0,0],[0,1],[0,2]], [[0,0],[1,0],[1,1]], [[0,0],[0,1],[0,2],[0,3]], [[0,0],[1,0],[2,0],[2,1]], [[0,0],[0,1],[0,2],[1,1]], [[0,1],[0,2],[1,0],[1,1]], [[0,0],[0,1],[1,0],[1,1]] ]
ORIS = PIECES.map(oris) — 모듈 로드 때 계산:
  function oris(cells): out=[], keys=new Set();
    for (const flip of [false, true]) for (let rot = 0; rot < 4; rot++) {
      let cs = cells.map(([r,c]) => [r, flip ? -c : c]);
      for (let k = 0; k < rot; k++) cs = cs.map(([r,c]) => [c, -r]);
      const mr = Math.min(...cs.map(x=>x[0])), mc = Math.min(...cs.map(x=>x[1]));
      cs = cs.map(([r,c]) => [r-mr, c-mc]).sort((a,b) => a[0]-b[0] || a[1]-b[1]);
      const key = cs.map(x=>x.join(',')).join('|');   (주의: -0 이 생기지 않게 r-mr, c-mc 결과에 + 0 을 더해도 됨)
      if (!keys.has(key)) { keys.add(key); out.push(cs); }
    }
    return out;

## RNG (메서드)
_rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
_shuffle(arr): 복사본, j = 길이-1 → 1, k = Math.floor(this._rand()*(j+1)), 교환.

## 생성자
_rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
bag = _shuffle([0,0,0,0,0,0,1,1,1,1,1,1,2,2,2,2,2,2]); colors = Array(36);
for i=0..17: colors[i] = bag[i]; colors[35-i] = bag[i] === 2 ? 2 : 1 - bag[i];
own = Array(36).fill(null); pid = Array(36).fill(-1); used = [Array(9).fill(false), Array(9).fill(false)]; lamps=[2,2];
current=0; turn=0; passes=0; isOver=false; winner=null.

## 메서드
_cells(piece, ori, at): r0=Math.floor(at/6), c0=at%6; ORIS[piece][ori]가 없으면 null; 칸 = 각 [r,c] → (r0+r, c0+c); 하나라도 판 밖(r>5||c>5)이면 null; 아니면 칸 번호 배열(오름차순).
_okPiece(piece, ori, at): 정수 검사(piece 0..8, at 0..35); used[current][piece]면 false; cs=_cells(...); null이면 false; 모든 i에 own[i]===null && (colors[i]===current || colors[i]===2).
legalMoves(): isOver → []. ms=[]; piece 0..8, ori 0..ORIS[piece].length-1, at 0..35 순서로 _okPiece면 {type:'piece', piece, ori, at};
  lamps[current]>0 이면 i=0..35 중 own[i]===null 마다 {type:'lamp', cell:i}; 마지막에 {type:'pass'}. return ms.
play(move):
  !move || typeof move !== 'object' || isOver → throw new Error('Illegal move').
  p=current; ev=[].
  'piece': _okPiece(move.piece, move.ori, move.at) 아니면 throw. cs=_cells(...); 각 i: own[i]=p, pid[i]=move.piece; used[p][move.piece]=true; passes=0; ev.push({type:'piece', player:p, piece:move.piece, cells:cs}).
  'lamp': 정수 0..35, own[cell]===null, lamps[p]>0 아니면 throw. own[cell]='L'; lamps[p]--; passes=0; ev.push({type:'lamp', player:p, cell}).
  'pass': passes++; ev.push({type:'pass', player:p}).
  그 외 type → throw.
  turn++; current=1-p;
  if (passes>=2) { isOver=true; s=scores(); left = q => PIECES.reduce((a,pc,k) => a + (used[q][k] ? 0 : pc.length), 0);
    winner = s[0]!==s[1] ? (s[0]>s[1]?0:1) : left(0)!==left(1) ? (left(0)<left(1)?0:1) : null;
    ev.push({type:'gameOver', winner, scores:s}); }
  return ev.
_nb(i): 상하좌우 이웃 칸 번호(판 안만).
detail(p):
  group: 방문 집합; i=0..35 중 own[i]===p이고 미방문이면 스택 DFS로 own===p 이웃을 따라 크기 세기; 최댓값(없으면 0).
  light: k=0..8 중 used[p][k]이면, own[i]===p && pid[i]===k 인 칸 중 하나라도 _nb(i)에 own==='L'이 있으면 light += PIECES[k].length.
  return {group, light, total: group+light}.
scores(): [detail(0).total, detail(1).total].
clone(): Object.create(GaslightGame.prototype)에 colors·own·pid·lamps slice, used 안쪽 slice, 나머지(current, turn, passes, isOver, winner, _rngState) 복사.
