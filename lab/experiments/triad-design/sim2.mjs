function mulberry32(a){return()=>{a|=0;a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}
const clamp=(inc,a,d)=>{a=Math.max(0,Math.min(inc,Math.round(a)));d=Math.max(0,Math.min(inc-a,Math.round(d)));return{a,d,i:inc-a-d}};
export function play(P,sa,sb,seed){
  const rng=mulberry32(seed);const S=[0,1].map(()=>({hp:P.hp,inc:P.inc,inv:0,hist:[]}));const f=[sa,sb];
  for(let r=1;r<=P.rounds;r++){
    const al=[0,1].map(k=>f[k](S[k],S[1-k],r,P,rng));
    const dmg=[0,0];
    for(const k of [0,1]){const o=1-k; // k가 공격, o가 방어
      const atk=al[k].a, def=al[o].d;
      dmg[o]+=Math.max(0,atk-def);                       // 막히지 않은 공격은 방어자에게
      dmg[k]+=Math.floor(Math.min(atk,def)*P.reflect);   // 막힌 공격의 일부는 공격자에게 반사
    }
    S[0].hp-=dmg[0];S[1].hp-=dmg[1];
    for(const k of [0,1]){S[k].inv+=al[k].i;const g=Math.floor(S[k].inv/P.investCost);S[k].inv-=g*P.investCost;S[k].inc+=g;S[k].hist.push(al[1-k]);}
    if(S[0].hp<=0||S[1].hp<=0)break;
  }
  const d=S[0].hp-S[1].hp;if(d>0)return 1;if(d<0)return 0;return S[0].inc>S[1].inc?1:S[0].inc<S[1].inc?0:0.5;
}
export const strat={
  rush:(me)=>clamp(me.inc,me.inc*0.9,0),
  boom:(me,op,r,P)=>r<=P.boomUntil?clamp(me.inc,0,0):clamp(me.inc,me.inc,0),
  turtle:(me)=>clamp(me.inc,me.inc*0.25,me.inc*0.75),
  mixed:(me)=>clamp(me.inc,me.inc/3,me.inc/3),
  // 읽는 전략: 상대의 직전 라운드 배분에 대한 반격(공격 많이→방어, 투자 많이→공격, 방어 많이→투자)
  reader:(me,op)=>{const h=op.hist[op.hist.length-1]; if(!h) return clamp(me.inc,me.inc/3,me.inc/3); // hist는 '상대의 상대' 기록이므로 me.hist가 상대 행동
    const o=me.hist[me.hist.length-1]; if(!o) return clamp(me.inc,me.inc/3,me.inc/3);
    if(o.a>=o.d&&o.a>=o.i) return clamp(me.inc,0,me.inc*0.8);          // 상대가 공격 중심 → 방어
    if(o.i>=o.a&&o.i>=o.d) return clamp(me.inc,me.inc*0.85,0);          // 상대가 투자 중심 → 공격
    return clamp(me.inc,0,0);                                            // 상대가 방어 중심 → 투자
  },
};
export const names=Object.keys(strat);
export const matrix=(P,ns=names)=>{const M={};for(const a of ns){M[a]={};for(const b of ns)M[a][b]=play(P,strat[a],strat[b],1)}return M};
if(process.argv[1].endsWith('sim2.mjs')){
  const base={hp:20,inc:4,rounds:10,reflect:0.5,investCost:3,boomUntil:4};
  const M=matrix(base);const pr=(M)=>{console.log('        '+names.map(n=>n.padStart(7)).join(''));for(const a of names)console.log(a.padEnd(8)+names.map(b=>M[a][b].toFixed(1).padStart(7)).join(''))};
  pr(M);
  // 매개변수 격자: 순환(rush>boom>turtle>rush) 유지 비율과, 어떤 전략도 모든 전략을 이기는지(만능) 여부
  let tot=0,cyc=0,uni=0;const bad=[];
  for(const reflect of [0.25,0.5,0.75,1])for(const investCost of [2,3,4,5])for(const boomUntil of [2,3,4,5,6])for(const hp of [12,20,30])for(const rounds of [8,10,12]){
    const P={hp,inc:4,rounds,reflect,investCost,boomUntil};const m=matrix(P,['rush','boom','turtle']);tot++;
    if(m.rush.boom===1&&m.boom.turtle===1&&m.turtle.rush===1)cyc++;
    const mm=matrix(P);const ns=names;if(ns.some(a=>ns.every(b=>b===a||mm[a][b]===1)))uni++;
  }
  console.log(`\n격자 ${tot}개 중 순환 유지 ${cyc}개(${(cyc/tot*100).toFixed(0)}%), 만능 전략 존재 ${uni}개`);
}
