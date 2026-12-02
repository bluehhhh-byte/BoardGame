import {matrix,names} from './sim2.mjs';
const base={hp:20,inc:4,rounds:10,reflect:0.5,investCost:3,boomUntil:4};
const test=(P)=>{const m=matrix(P),c=m.rush.boom===1&&m.boom.turtle===1&&m.turtle.rush===1;const uni=names.filter(a=>names.every(b=>b===a||m[a][b]===1));return (c?'순환O':'순환X')+(uni.length?` 만능:${uni}`:'')};
const sweep={reflect:[0.25,0.5,0.75,1],investCost:[2,3,4,5],boomUntil:[2,3,4,5,6],hp:[12,16,20,24,30],rounds:[6,8,10,12],inc:[3,4,5,6]};
for(const [k,vs] of Object.entries(sweep)){console.log(k.padEnd(11)+vs.map(v=>`${v}:${test({...base,[k]:v})}`).join('  |  '))}
