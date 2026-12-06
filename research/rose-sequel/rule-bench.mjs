// 카드 효과 재책정 측정: node rule-bench.mjs '<json opts>' [games]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { BeonjimGame } = require('../../beonjim/js/engine.js');
const AI = require('../../beonjim/js/ai.js');
const opts = JSON.parse(process.argv[2] || '{}'), N = +(process.argv[3] || 300);
function mulberry(s){let a=s>>>0;return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}
const ci=(k,n)=>{const z=1.96,p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return `${(100*p).toFixed(1)}% (${((c-h)*100).toFixed(1)}–${((c+h)*100).toFixed(1)})`};
let s0=0,bleed=0,hero=0,heroBleedCells=0,comeback=0,moves=0;
for(let i=0;i<N;i++){const g=new BeonjimGame({seed:80000+i,...opts});const rng=mulberry(i+5);let lo=[0,0];
  while(!g.isOver){const ev=g.play(AI.choose(g,{depth:3,samples:2,rng}));moves++;
    for(const e of ev){if(e.type==='bleed'){bleed+=e.cells.length;if(e.hero)heroBleedCells+=e.cells.length}if(e.type==='hero')hero++}
    if(!g.isOver){const s=g.scores();for(const p of[0,1])lo[p]=Math.min(lo[p],s[p].total-s[1-p].total)}}
  if(g.winner===0)s0++;else if(g.winner===null)s0+=.5; if(g.winner!=null&&lo[g.winner]<=-25)comeback++;}
let sk=0;const M=Math.round(N/2);
for(let i=0;i<M;i++){const g=new BeonjimGame({seed:90000+i,...opts});const rng=mulberry(i+9),strong=i%2;
  while(!g.isOver)g.play(AI.choose(g,g.current===strong?{depth:4,samples:3,rng}:{depth:2,samples:2,rng}));
  if(g.winner===strong)sk++;else if(g.winner===null)sk+=.5;}
console.log(`${JSON.stringify(opts)}\n  선 승률 ${ci(s0,N)} | 판당 번짐칸 ${(bleed/N).toFixed(1)} (덧칠번짐 ${(heroBleedCells/N).toFixed(1)}) | 판당 덧칠 ${(hero/N).toFixed(1)} | 25점 열세 역전 ${ci(comeback,N)} | 깊이4 대 깊이2 ${ci(sk,M)}`);
