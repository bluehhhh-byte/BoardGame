// 수행길 단계별 난이도: 플레이어 대역(깊이3 AI + 그때까지 얻은 비급) 대 단계 적. node stage-bench.mjs <stage 1-5> [games]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { RunGame } = require('../../beonjim/js/run.js');
const AI = require('../../beonjim/js/ai.js');
export const STAGES = [
  { foe: { persona: 'cheongyeon' }, foeMods: [], me: [] },
  { foe: { depth: 2, samples: 2 }, foeMods: ['spareBrush'], me: ['komi10'] },
  { foe: { persona: 'mukho' }, foeMods: ['heart', 'twinBleed'], me: ['komi10', 'farBleed'] },
  { foe: { persona: 'mukho' }, foeMods: ['heart', 'twinBleed', 'hardInk'], me: ['komi10', 'farBleed', 'twinBleed'] },
  { foe: { persona: 'baekha' }, foeMods: ['twinBleed', 'heroBleed', 'refill'], me: ['komi10', 'farBleed', 'twinBleed', 'hardInk'] },
];
const [S = '1', G = '200', ME] = process.argv.slice(2);
const st = STAGES[+S - 1], games = +G, me = ME === 'bare' ? [] : st.me;
function mulberry(s){let a=s>>>0;return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}
const wilson=(k,n)=>{const z=1.96,p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return[(c-h)*100,(c+h)*100]};
let win=0;const t0=Date.now();
for(let i=0;i<games;i++){
  const seat=i%2, mods=[[],[]]; mods[seat]=me; mods[1-seat]=st.foeMods;
  const g=new RunGame({seed:70000+Math.floor(i/2),mods,mode:'v2'}); const rng=mulberry(i+3);
  while(!g.isOver){ const mine=g.current===seat; g.play(AI.choose(g, mine?{depth:3,samples:2,rng}:{...st.foe,rng})); }
  if(g.winner===seat)win++; else if(g.winner===null)win+=.5;
}
const [lo,hi]=wilson(win,games);
console.log(`단계${S}${ME==='bare'?'(맨손)':''}\t대역 승률 ${(100*win/games).toFixed(1)}% (${lo.toFixed(1)}–${hi.toFixed(1)})\t${games}판 ${((Date.now()-t0)/1000).toFixed(0)}s`);
