import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const outDir = join(root, 'assets/modern-art/paintings');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const artists = ['lite', 'yoko', 'christin', 'karl', 'krypto'];
const W = 480, H = 600;

function rngFor(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t >>> 0) / 4294967296; };
}
const esc = (v) => String(v);
function paint(id, variant) {
  const rnd = rngFor(0x5a17 + artists.indexOf(id) * 977 + variant * 131);
  const R = (a, b) => a + rnd() * (b - a);
  const choose = (a) => a[Math.floor(rnd() * a.length)];
  const parts = [];
  const rect = (x, y, w, h, fill) => parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`);
  const path = (d, fill, extra='') => parts.push(`<path d="${d}" fill="${fill}" ${extra}/>`);
  const brush = (x,y,angle,len,color,width=8,opacity=.72) => {
    const dx=Math.cos(angle)*len/2, dy=Math.sin(angle)*len/2;
    const d=`M${(x-dx).toFixed(1)} ${(y-dy).toFixed(1)} Q${(x+R(-4,4)).toFixed(1)} ${(y+R(-4,4)).toFixed(1)} ${(x+dx).toFixed(1)} ${(y+dy).toFixed(1)}`;
    const ox=Math.sin(angle)*width*.18, oy=-Math.cos(angle)*width*.18;
    parts.push(`<path d="${d}" fill="none" stroke="#18201b" stroke-width="${(width+2.5).toFixed(1)}" stroke-linecap="round" opacity="${(opacity*.38).toFixed(2)}" transform="translate(${-ox.toFixed(1)} ${(-oy+1.6).toFixed(1)})"/>`);
    parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width.toFixed(1)}" stroke-linecap="round" opacity="${opacity.toFixed(2)}"/>`);
    parts.push(`<path d="${d}" fill="none" stroke="#fff5d8" stroke-width="${Math.max(.65,width*.22).toFixed(1)}" stroke-linecap="round" opacity="${(opacity*.48).toFixed(2)}" transform="translate(${ox.toFixed(1)} ${oy.toFixed(1)})"/>`);
  };
  const ellipse=(x,y,rx,ry,fill,extra='')=>parts.push(`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`);

  const sky = id==='karl' ? ['#514b53','#58464a','#70605b'][variant-1] : id==='christin'?['#e9a2a0','#f0a477','#bfa2c9'][variant-1]:id==='yoko'?['#aac8bd','#d0b8aa','#819aa6'][variant-1]:id==='krypto'?['#f1d26a','#b9d276','#e6a076'][variant-1]:['#e9e6df','#dfddd5','#eee9e1'][variant-1];
  rect(0,0,W,H,sky);
  // Underpaint, irregularly layered with short directional strokes.
  const palettes={lite:['#f4f1e8','#d6d1c5','#fffdf8'],yoko:['#087f98','#17638b','#55b8a8','#d8ded0'],christin:['#e5c28a','#afc776','#849e55','#ef97a1'],karl:['#352f36','#665a58','#a04430','#ef7a45'],krypto:['#168f83','#57b978','#c3d75e','#5d9d86']}[id];
  for(let i=0;i<850;i++) {
    let x=R(0,W), y=R(0,H), ang=R(-Math.PI,Math.PI), len=R(5,27), c=choose(palettes);
    if(id==='karl'&&y<220)c=choose(['#303039','#51414a','#bb5033','#e77946']);
    if(id==='yoko'&&y<220)c=choose(['#98c9cb','#dfcd9e','#f2a66c','#577c87']);
    if(id==='christin'&&y<190)c=choose(['#ef9ca4','#f3b7ad','#f1d287']);
    brush(x,y,ang,len,c,R(2,7),R(.12,.5));
  }
  if(id==='lite') {
    // Broad gestural black ink over warm plaster, with one vermilion accent.
    const strokes=[
      'M-40 455 Q75 370 160 238 Q235 125 365 102 L520 22 L488 155 Q376 202 310 275 Q214 370 172 470 L48 566 Q120 430 170 360 Q80 418 -40 515Z',
      'M60 35 Q138 130 230 218 Q310 295 468 320 L421 405 Q291 365 218 306 Q120 226 42 132 L-5 74Z',
      'M-30 300 Q80 245 177 285 Q274 332 388 247 Q445 207 525 216 L493 315 Q415 293 351 362 Q247 469 143 404 Q55 350 -28 425Z'
    ];
    const accents=[[274,335,44,28],[196,250,34,46],[337,337,58,23]][variant-1];
    path(strokes[variant-1],'#17191b');
    ellipse(accents[0],accents[1],accents[2],accents[3],'#c93432');
    for(let i=0;i<90+variant*38;i++) brush(R(45,425),R(130,520),R(-1.35,-.35)+(variant-2)*.2,R(12,85),choose(['#121416','#2b2c2d','#f9f7f0','#77736d']),R(1.5,7),R(.2,.8));
  } else if(id==='yoko') {
    // Deep cobalt sea and a stack of pale-capped, simplified diver silhouettes.
    const sea=['#155a88','#127c83','#092e56'][variant-1], waveAngle=[-.22,.18,-.38][variant-1];
    path(`M0 240 Q90 200 180 238 T360 224 T520 235 V600 H0Z`,sea);
    for(let i=0;i<230;i++) brush(R(0,W),R(220,H),waveAngle+R(-.18,.18),R(8,36),choose(['#80c8bd','#f1efe0','#147e9a','#1c5275','#4a9f9e']),R(3,11),R(.35,.9));
    path('M0 403 Q64 360 127 389 L188 600 H0Z','#635542'); path('M311 380 Q397 346 480 391 V600 H348Z','#4b5145');
    const diverCount=[2,3,4][variant-1];
    for(let i=0;i<diverCount;i++) {
      let x=75+i*(330/Math.max(1,diverCount-1))+R(-12,12), y=variant===2?335+i*9+R(-8,8):355+R(-24,22), s=R(.72,1.08);
      ellipse(x,y,25*s,30*s,'#e8dfc7');
      path(`M${x-31*s} ${y+20*s} Q${x+(variant-2)*12} ${y-4*s} ${x+30*s} ${y+23*s} L${x+48*s} 600 H${x-48*s}Z`,choose(['#806c48','#8d704c','#4e594d']));
      path(`M${x-20*s} ${y-8*s} Q${x} ${y-43*s} ${x+23*s} ${y-9*s}Z`,'#f4f0dc');
      brush(x,y+105*s,1.15,62*s,choose(['#e5a14a','#ddb448','#ed6a45']),10*s,.9);
      if((i+variant)%2===0){ellipse(x+34*s,y+111*s,18*s,12*s,'#80623d');path(`M${x+18*s} ${y+105*s} Q${x+34*s} ${y+81*s} ${x+50*s} ${y+105*s}`,'none','stroke="#d8b66d" stroke-width="3"');}
    }
  } else if(id==='christin') {
    const hillBase=[300,270,330][variant-1], hillPeak=[185,150,215][variant-1];
    path(`M0 ${hillBase} Q100 ${hillBase-70} 180 ${hillBase-8} Q285 ${hillPeak} 380 ${hillBase-22} Q440 ${hillBase-80} 480 ${hillBase-52} V600 H0Z`,choose(['#91b65d','#99b75e','#81a95a']));
    path(`M0 ${hillBase+82} Q115 ${hillBase+22} 224 ${hillBase+82} Q351 ${hillBase-5} 480 ${hillBase+60} V600 H0Z`,'#b8c879');
    const treeCount=[8,13,18][variant-1];
    for(let i=0;i<treeCount;i++) { let x=R(10,470), y=R(215,400), h=R(32,variant===3?105:78); path(`M${x} ${y+55} Q${x-5} ${y+25} ${x} ${y-h} M${x} ${y+12} l-18 -18 M${x} ${y+1} l19 -20`,'none',`stroke="${i%3?'#506d48':'#806448'}" stroke-width="${i%4?4:6}" stroke-linecap="round"`); ellipse(x,y-h, R(13,25),R(8,16),choose(['#4f7651','#67884c','#9a9150','#ad7654'])); }
    for(let i=0;i<300;i++) brush(R(0,W),R(230,H),R(-.2,.2),R(4,18),choose(['#d9d48a','#e3a7a2','#65844d','#f0e0a1','#8ea65c']),R(2,6),R(.35,.8));
    // Small childlike silhouettes and a pair of grazing cattle.
    const children=[[100,185,350],[75,160,260,390],[125,225]][variant-1];
    for(const x of children) { const y=variant===3?454+R(-12,12):428+R(-8,14); ellipse(x,y,9,10,'#544c3e'); path(`M${x-9} ${y+10} L${x+9} ${y+10} L${x+14} ${y+46} L${x-14} ${y+46}Z`,choose(['#d88d72','#e3c15e','#758f70'])); }
    const cows=[[280],[240,325],[215,285,355]][variant-1];
    for(const x of cows) { const y=variant===2?410:425; ellipse(x,y,23,14,'#6b5540'); ellipse(x+20,y-9,8,9,'#6b5540'); path(`M${x-12} ${y+10} L${x-13} ${y+32} M${x+10} ${y+10} L${x+12} ${y+32}`,'none','stroke="#584737" stroke-width="4"'); }
  } else if(id==='karl') {
    // One point perspective street converging to an orange horizon.
    const vx=[240,168,316][variant-1], horizon=[238,204,262][variant-1], sun=[92,128,70][variant-1], rayCount=[12,20,28][variant-1];
    rect(0,0,W,horizon+40,'#493f48'); ellipse(vx,horizon,sun,45+variant*9,'#ef693e','opacity=".8"');
    path(`M0 ${horizon} L${vx-45} ${horizon+65} L${vx-64} 480 L0 550Z`,'#625c5b'); path(`M480 ${horizon-12} L${vx+42} ${horizon+65} L${vx+62} 480 L480 548Z`,'#50494b');
    path(`M${vx-58} 600 L${vx-30} ${horizon+42} L${vx+30} ${horizon+42} L${vx+68} 600Z`,'#a58a66');
    for(let i=0;i<8;i++) { const t=i/8, y=horizon+12+i*38, left=vx-(45+i*19), right=vx+(44+i*24); path(`M0 ${y} L${left} ${y+8} L${left} ${y+22} L0 ${y+15}Z`,choose(['#786b66','#827a72','#49474b'])); path(`M480 ${y-12} L${right} ${y+7} L${right} ${y+20} L480 ${y+3}Z`,choose(['#76645c','#575158','#938172'])); }
    for(let i=0;i<12;i++){ const x=R(vx-24,vx+24), y=R(horizon+115,555), s=R(.45,1); ellipse(x,y,4*s,5*s,'#25262a'); path(`M${x-3*s} ${y+5*s} L${x+3*s} ${y+5*s} L${x+5*s} ${y+22*s} L${x-5*s} ${y+22*s}Z`,'#c7c4bc'); }
    for(let i=0;i<rayCount;i++){let a=R(-Math.PI,Math.PI),length=R(90,variant===2?520:440); path(`M${vx} ${horizon} L${vx+Math.cos(a)*length} ${horizon+Math.sin(a)*length}`,'none',`stroke="${i%3?'#ef4b98':'#f4eee8'}" stroke-width="${i%3?2.2:1.3}" opacity=".85"`);}
  } else {
    // Rock pillars over turquoise water, traced by loose fluorescent contours.
    const layouts=[[[38,352,179,116],[286,346,212,140]],[[18,355,112,184],[178,344,78,142],[328,353,122,196]],[[56,354,138,205],[210,358,92,108],[342,352,118,174],[430,365,45,95]]][variant-1];
    const sea=['#167f80','#188c85','#146c79'][variant-1];
    path(`M0 324 Q92 281 179 328 T350 312 T500 330 V600 H0Z`,sea);
    layouts.forEach(([x,base,w,h],i)=>{
      const top=x+w*.52, shoulder=x+w*.22;
      path(`M${x} ${base} Q${x+8} ${base-h*.58} ${shoulder} ${base-h*.9} Q${top} ${base-h} ${x+w*.68} ${base-h*.68} L${x+w} ${base}Z`,choose(['#756a50','#6d6854','#82755b']));
    });
    for(let i=0;i<280;i++) brush(R(0,W),R(220,H),R(-.18,.18),R(8,34),choose(['#34aa92','#65c28a','#d3d453','#266d79','#9abc5e']),R(3,10),R(.35,.85));
    const contours=[
      ['M30 340 Q79 295 143 325 T258 323 T455 339','M48 307 Q84 265 153 302 Q206 320 270 292 T429 305','M53 260 Q95 226 151 257 M302 263 Q358 223 417 267','M0 408 Q110 374 203 409 T480 402','M12 470 Q111 432 215 473 T475 463'],
      ['M0 350 Q65 322 133 348 T269 339 T480 350','M18 308 Q91 266 157 310 T313 300 T470 311','M10 430 Q105 392 218 432 T480 422','M38 477 Q143 440 245 478 T480 470','M175 268 Q226 226 285 272'],
      ['M0 335 Q86 297 167 335 T314 329 T480 344','M12 370 Q103 332 192 370 T355 367 T480 380','M22 418 Q115 381 215 421 T480 412','M0 470 Q114 432 221 472 T480 462','M60 286 Q107 247 172 283 M322 274 Q374 236 438 280','M50 521 Q143 495 252 524 T470 513']
    ][variant-1];
    contours.forEach((d,i)=>path(d,'none',`stroke="${i%2?'#e44f63':'#f45b95'}" stroke-width="${i<3?4:3}" stroke-linecap="round" opacity=".95"`));
  }
  // Subtle canvas weave and paper grain, entirely procedural.
  for(let i=0;i<220;i++) { const x=R(0,W),y=R(0,H); brush(x,y,R(-.12,.12),R(6,18),choose(['#fff','#111']),R(.4,1.4),R(.025,.09)); }
  parts.push(`<rect width="${W}" height="${H}" fill="none" stroke="#201d1a" stroke-opacity=".18" stroke-width="10"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}

mkdirSync(outDir, { recursive: true });
const jobs = artists.flatMap((id) => [1,2,3].map((variant) => ({ id, variant, svg: paint(id, variant) })));
// Chrome's download manager is avoided: use the DOM dump as a deterministic binary bridge.
const dumpPage = `<!doctype html><meta charset="utf-8"><body><pre id="out"></pre><script>
const jobs=${JSON.stringify(jobs.map(({id,variant,svg})=>({id,variant,svg:Buffer.from(svg).toString('base64')})))};
(async()=>{const out=[];for(const j of jobs){const img=new Image();img.src='data:image/svg+xml;base64,'+j.svg;await img.decode();const c=document.createElement('canvas');c.width=480;c.height=600;c.getContext('2d').drawImage(img,0,0);out.push(j.id+'-'+j.variant+'.jpg|'+c.toDataURL('image/jpeg',.88).split(',')[1]);}document.getElementById('out').textContent=out.join('\\n');document.body.dataset.done='yes';})();
</script></body>`;
const tempHtml=join(tmpdir(),'ma-paint-render.html'); writeFileSync(tempHtml,dumpPage);
const dump=execFileSync(chrome,['--headless=new','--disable-gpu','--no-sandbox','--allow-file-access-from-files','--virtual-time-budget=30000','--dump-dom',`file:///${tempHtml.replaceAll('\\','/')}`],{encoding:'utf8',maxBuffer:30*1024*1024,windowsHide:true});
const match=dump.match(/<pre id="out">([\s\S]*?)<\/pre>/i);
if(!match || !dump.includes('data-done="yes"')) throw new Error('Chrome did not finish painting images');
const lines=match[1].replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;/g,"'").replace(/&quot;/g,'"').split('\n');
for(const line of lines){const [name,data]=line.split('|');if(!data)throw new Error(`Missing image data for ${name}`);writeFileSync(join(outDir,name),Buffer.from(data,'base64'));}
rmSync(tempHtml,{force:true});
console.log(`Created ${jobs.length} deterministic paintings in ${outDir}`);
