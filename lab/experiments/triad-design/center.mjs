import {matrix,names} from './sim2.mjs';
const ok=(P)=>{const m=matrix(P),c=m.rush.boom===1&&m.boom.turtle===1&&m.turtle.rush===1;const uni=names.some(a=>names.every(b=>b===a||m[a][b]===1));return c&&!uni};
const axes={reflect:[0.5,0.75,1],investCost:[3,4,5],hp:[12,16,20],inc:[4,5,6],boomUntil:[3,4,5],rounds:[8,10,12]};
// 각 후보에 대해 6개 축을 한 칸씩 움직였을 때(12개 이웃) 순환 유지 개수를 센다 → 가장 견고한 중심을 찾는다
const keys=Object.keys(axes);let best=[];
const cand=(function*(){const rec=function*(i,cur){if(i===keys.length){yield {...cur};return}for(const v of axes[keys[i]])yield* rec(i+1,{...cur,[keys[i]]:v})};yield* rec(0,{})})();
for(const P of cand){if(!ok(P))continue;let n=0,t=0;for(const k of keys){const vs=axes[k],i=vs.indexOf(P[k]);for(const j of [i-1,i+1]){if(j<0||j>=vs.length)continue;t++;if(ok({...P,[k]:vs[j]}))n++}}best.push({P,n,t})}
best.sort((a,b)=>(b.n/b.t)-(a.n/a.t)||b.t-a.t);
console.log('순환 유지 후보 수:',best.length);
for(const b of best.slice(0,6))console.log(JSON.stringify(b.P),`이웃 ${b.n}/${b.t}`);
