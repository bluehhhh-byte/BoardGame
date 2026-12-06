// 비급 효과 측정: node research/rose-sequel/perk-bench.mjs <modKey> [games] [depth]
// 비급을 단 AI 대 맨손 AI(같은 깊이), 좌석 교환. 출력: 비급 쪽 승률과 Wilson 95% CI
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { RunGame } = require('../../beonjim/js/run.js');
const AI = require('../../beonjim/js/ai.js');
const [key, G = '200', D = '3'] = process.argv.slice(2);
const games = +G, depth = +D;
function mulberry(s){let a=s>>>0;return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}
const wilson=(k,n)=>{const z=1.96,p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return[(c-h)*100,(c+h)*100]};
let win=0,draw=0;const t0=Date.now();
for(let i=0;i<games;i++){
  const seat=i%2, mods=[[],[]]; if(key!=='none') mods[seat]=[key];
  const g=new RunGame({seed:60000+Math.floor(i/2),mods,mode:'v2'}); const rng=mulberry(i+1);
  while(!g.isOver) g.play(AI.choose(g,{depth,samples:2,rng}));
  if(g.winner===seat)win++; else if(g.winner===null)draw++;
}
const [lo,hi]=wilson(win+draw/2,games);
console.log(`${key}\t${(100*(win+draw/2)/games).toFixed(1)}%\t(${lo.toFixed(1)}–${hi.toFixed(1)})\t${games}판 ${((Date.now()-t0)/1000).toFixed(0)}s`);
