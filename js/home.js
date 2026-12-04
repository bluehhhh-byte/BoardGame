(function(){"use strict";
const G=window.GAMES;
const FILTERS={
  people:{label:'인원',opts:[['2','2인'],['3','3인'],['4','4인'],['5','5인']],test:(g,v)=>g.min<=+v&&+v<=g.max},
  time:{label:'시간',opts:[['s','15분 이하'],['m','20–30분'],['l','35분 이상']],test:(g,v)=>v==='s'?g.time<=15:v==='m'?g.time>15&&g.time<=30:g.time>30},
  kind:{label:'장르',opts:window.GENRES.map(([k])=>[k,k]),test:(g,v)=>g.genre===v},
};
const state={people:null,time:null,kind:null,q:'',sort:'genre'};
const $=s=>document.querySelector(s);

$('#filters').innerHTML=Object.entries(FILTERS).map(([k,f])=>`<div class="frow"><b>${f.label}</b>${f.opts.map(([v,l])=>`<button class="f" data-k="${k}" data-v="${v}" aria-pressed="false">${l}</button>`).join('')}</div>`).join('');
$('#filters').addEventListener('click',e=>{const b=e.target.closest('.f');if(!b)return;const {k,v}=b.dataset;state[k]=state[k]===v?null:v;
  document.querySelectorAll(`.f[data-k="${k}"]`).forEach(x=>x.setAttribute('aria-pressed',x.dataset.v===state[k]));render()});
$('#q').addEventListener('input',e=>{state.q=e.target.value.trim().toLowerCase();render()});
$('#sort').addEventListener('change',e=>{state.sort=e.target.value;render()});
addEventListener('keydown',e=>{if(e.key==='/'&&document.activeElement!==$('#q')){e.preventDefault();$('#q').focus()}});

const ppl=g=>g.min===g.max?`${g.min}인`:`${g.min}–${g.max}인`;
function render(){
  let list=G.filter(g=>['people','time','kind'].every(k=>!state[k]||FILTERS[k].test(g,state[k]))
    &&(!state.q||(g.name+' '+g.id+' '+g.genre+' '+g.tags.join(' ')+' '+g.line).toLowerCase().includes(state.q)));
  $('#shown').textContent=`${list.length}개`;
  const row=g=>`<li><a class="row" href="${g.href}" data-id="${g.id}">
    <span class="no">${String(g.no).padStart(2,'0')}</span>
    <img class="thumb" src="${g.img}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
    <span><div class="name">${g.name}</div><div class="sub">${g.line}</div></span>
    <span class="side">${ppl(g)} · ${g.time}분<br><span class="genre">${g.tags.join(' · ')}</span></span></a></li>`;
  if(!list.length){$('#list').innerHTML='<li class="empty">맞는 게임이 없어요. 조건을 하나 풀어 보세요.</li>';return}
  if(state.sort==='genre'){
    $('#list').innerHTML=window.GENRES.map(([genre])=>{const gs=list.filter(g=>g.genre===genre);
      return gs.length?`<li class="chapter"><span>${genre}</span><span>${gs.length}</span></li>`+gs.map(row).join(''):''}).join('');
    return;
  }
  const s={no:(a,b)=>a.no-b.no,name:(a,b)=>a.name.localeCompare(b.name,'ko'),new:(a,b)=>b.no-a.no,short:(a,b)=>a.time-b.time||a.no-b.no}[state.sort];
  $('#list').innerHTML=list.sort(s).map(row).join('');
}
$('#list').addEventListener('click',e=>{const a=e.target.closest('.row');if(!a)return;
  try{localStorage.setItem('bg_last_v2',a.dataset.id)}catch(_){}});
$('#count').textContent=`게임 ${G.length}개`;
try{const last=G.find(g=>g.id===localStorage.getItem('bg_last_v2'));if(last){const r=$('#resume');r.style.display='block';r.innerHTML=`최근에 한 게임 · <a href="${last.href}">${last.name} 이어서 열기 ›</a>`}}catch(_){}
const tb=$('#themeBtn');const setT=t=>{document.documentElement.setAttribute('data-theme',t);tb.textContent=t==='ink'?'종이색으로':'먹색으로';try{localStorage.setItem('bg_theme_v2',t)}catch(_){}};
tb.onclick=()=>setT(document.documentElement.getAttribute('data-theme')==='ink'?'paper':'ink');
tb.textContent=document.documentElement.getAttribute('data-theme')==='ink'?'종이색으로':'먹색으로';
render();
})();
