import {dot} from './hand.js';
const q=(a,p)=>{if(!a.length)return 0;a=[...a].sort((x,y)=>x-y);return a[Math.min(a.length-1,Math.floor(a.length*p))];};
const AX=['across','up','front'];
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,(AX.reduce((s,k)=>s+dot(a[k],b[k]),0)-1)/2)))*57.2958;
// rotation taking b to a, expressed as a pose-like triple, so constant offsets cancel
const relative=(p,t)=>{const m=[0,1,2].map(i=>[0,1,2].map(j=>AX.reduce((s,k)=>s+p[k][i]*t[k][j],0)));return {across:m.map(r=>r[0]),up:m.map(r=>r[1]),front:m.map(r=>r[2])};};

// Runs one engine over one scene and measures it against the known truth. settle: ms ignored at the start.
export function score(engine, scene, settle=1200){
  const rows=[], moves=[], F=scene.frames;
  let swaps=0, crashes=0;
  for(const f of F){
    let o; try { o=engine.step(f.result,f.t,f.view||scene.view); } catch(e) { crashes++; if(process.env.WHY&&crashes<2) console.error(e.stack); o={hands:{},moves:[],pose:null}; }
    for(const m of o.moves) moves.push({m,t:f.t});
    for(const s of ['Left','Right']){ const i=o.hands[s]?(f.result.landmarks||[]).indexOf(o.hands[s].image):-1; if(i>=0&&f.sides[i]!=='ghost'&&f.sides[i]!==s) swaps++; }
    rows.push({t:f.t,p:o.pose&&structuredClone(o.pose),true:f.true,n:f.sides.filter(s=>s!=='ghost').sort().join()});
  }
  // While a hand is in view (after 300 ms to get there): how far the cube is from its true place and angle, outright.
  const away=[], askew=[]; let seenFrom=null;
  for(const r of rows){ if(!r.n){seenFrom=null;continue;} seenFrom??=r.t; if(r.t<settle||r.t-seenFrom<300)continue;
    away.push(r.p?Math.min(999,Math.hypot(r.p.x-r.true.x,r.p.y-r.true.y)/r.true.size*100):999); askew.push(r.p?angle(r.p,r.true):180); }
  const step=[],jump=[],size=[],turn=[],missing=[],offs=[],angs=[];
  let changed=-1e9;
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i]; if(b.t<settle)continue;
    missing.push(b.p?0:1); if(b.n!==a.n) changed=b.t; if(!a.p||!b.p)continue;
    const d=Math.hypot((b.p.x-a.p.x)-(b.true.x-a.true.x),(b.p.y-a.p.y)-(b.true.y-a.true.y))/b.true.size*100;
    step.push(d); if(b.t-changed<250) jump.push(d);
    size.push(Math.abs(b.p.size/a.p.size-1)*100); turn.push(angle(relative(b.p,b.true),relative(a.p,a.true)));
    offs.push([(b.p.x-b.true.x)/b.true.size*100,(b.p.y-b.true.y)/b.true.size*100]); angs.push(relative(b.p,b.true));
  }
  const mid=[0,1].map(k=>q(offs.map(o=>o[k]),.5));
  const drift=offs.map(o=>Math.hypot(o[0]-mid[0],o[1]-mid[1]));
  const ref=angs[Math.floor(angs.length/2)];
  // Lag: the delay that best lines the drawn path up with the true one.
  let lag=null; const xs=rows.filter(r=>r.p&&r.t>settle);
  if(xs.length>50){const at=(t,k)=>{let lo=0,i=rows.length;while(lo<i){const m=lo+i>>1;if(rows[m].t>=t)i=m;else lo=m+1;}if(i<1||i>=rows.length)return null;const a=rows[i-1],b=rows[i];return a.true[k]+(b.true[k]-a.true[k])*(t-a.t)/(b.t-a.t);};
    const e=[];for(let L=0;L<=300;L+=20){const s=xs.filter((_,i)=>i%4===0);let v=0;for(const k of ['x','y']){const d=s.map(r=>at(r.t-L,k)).map((u,i)=>u===null?null:s[i].p[k]-u).filter(u=>u!==null),m=d.reduce((x,y)=>x+y,0)/d.length;v+=d.reduce((x,y)=>x+(y-m)**2,0)/d.length;}e.push([v,L]);}
    lag=e.sort((a,b)=>a[0]-b[0])[0][1];}
  const free=moves.map(m=>({...m})); const hit=[],miss=[],wrong=[];
  for(const e of scene.events){const i=free.findIndex(m=>m.t>e.t-60&&m.t<e.t+750); const j=free.findIndex(m=>m.m===e.m&&m.t>e.t-60&&m.t<e.t+750);
    if(j>=0){hit.push(e);free.splice(j,1);}else {miss.push(e.m);if(i>=0)wrong.push(e.m+'->'+free[i].m);}}
  return {crashes,away:q(away,.9),askew:q(askew,.9),jump:q(jump,.99),jumpMax:q(jump,1),step:q(step,.99),size:q(size,.99),sizeMax:q(size,1),turn:q(turn,.99),turnMax:q(turn,1),
    shake:q(step,.95),shakeTurn:q(turn,.95),drift:q(drift,.95),angDrift:q(angs.map(a=>angle(a,ref)),.95),lag,swaps,missing:100*missing.reduce((a,b)=>a+b,0)/missing.length,
    asked:scene.events.length,hit:hit.length,false:free.length,miss,wrong,seconds:F.at(-1).t/1000};
}
