// Harsher conditions, applied to a finished scene: things real phones and trackers do that the scenes leave out.
import {rng} from './scenes.js';
import {rot, app, add, sub, mul} from './hand.js';

const xyz=p=>[p.x,p.y,p.z], obj=([x,y,z])=>({x,y,z});
const eachHand=(f,fn)=>f.sides.forEach((s,i)=>fn(s,i,f.result));
const shiftHand=(r,i,dx,dy)=>{r.landmarks[i]=r.landmarks[i].map(p=>({...p,x:p.x+dx,y:p.y+dy}));};
const hide=(f,side)=>{const i=f.sides.indexOf(side); if(i>=0) for(const a of [f.sides,...Object.values(f.result)]) a.splice(i,1);};
// Random stretches of time: returns t => whether t (ms) is inside one.
function spells(g, end, every, lasting){const out=[]; let t=2000; while(t<end){t+=1000*g.r(...every); const d=1000*g.r(...lasting); out.push([t,t+d]); t+=d;} return t=>out.some(([a,b])=>t>=a&&t<b);}

const KINDS={
  // The tracker sees a palm back to front for seconds at a time.
  flipped(F,g,end){const M=rot([0,1,0],2.4), at={Left:spells(g,end,[2,5],[.8,2.5]),Right:spells(g,end,[2,5],[.8,2.5])};
    for(const f of F) eachHand(f,(s,i,r)=>{if(!at[s]?.(f.t))return; const w=r.worldLandmarks[i].map(xyz), c=mul(w.reduce(add),1/21); r.worldLandmarks[i]=w.map(v=>obj(add(c,app(M,sub(v,c)))));}); },
  // Hands come into view one after the other.
  oneByOne(F,g){const first=g.pick(['Left','Right']), t0=1000*g.r(1.5,3); for(const f of F) if(f.t<t0) hide(f,first);},
  // Both hands leave and come back somewhere else.
  elsewhere(F,g,end){const gone=spells(g,end,[2,4],[.5,2.5]); let was=false, dx=0, dy=0;
    for(const f of F){const now=gone(f.t); if(now&&!was){dx=g.r(-.18,.18);dy=g.r(-.18,.18);} was=now;
      if(now){hide(f,'Left');hide(f,'Right');hide(f,'ghost');}
      eachHand(f,(s,i,r)=>shiftHand(r,i,dx,dy)); f.true.x+=dx*720; f.true.y+=dy*1280;} },
  // The hands pass in front of each other and back. The cube is wherever the middle of the hands is.
  crossing(F,g,end){const over=spells(g,end,[3,5],[.8,1.5]); let k=0;
    for(const f of F){k+=((over(f.t)?1:0)-k)*.08; eachHand(f,(s,i,r)=>shiftHand(r,i,(s==='Left'?1:-1)*k*.4,0));} },
  // The phone is turned on its side, and back.
  rotated(F){for(const f of F){if(f.t%8000<4000)continue; f.view={x:0,y:0,w:1280,h:720};
    f.result.landmarks=f.result.landmarks.map(h=>h.map(p=>({...p,x:.5+(p.x-.5)*720/1280,y:.5+(p.y-.5)*1280/720}))); f.true.x+=280; f.true.y-=280;} },
  // The app stalls.
  hitches(F,g,end){const stall=spells(g,end,[.8,3],[.3,2]); return F.filter(f=>!stall(f.t));},
  slow(F,g){let next=0; return F.filter(f=>f.t>=next&&(next=f.t+g.r(80,115)));},   // about 10 fps
  // Results with holes in them.
  broken(F,g){for(const f of F) if(g.u()<.04){const r=f.result, k=g.pick([0,1,2,3]);
    if(k===0||!r.landmarks.length) {f.result={}; f.sides=[];} else if(k===1) r.landmarks[0]=r.landmarks[0].map(p=>({...p,x:NaN}));
    else if(k===2) r.worldLandmarks[0]=r.worldLandmarks[0].map(()=>({x:NaN,y:NaN,z:NaN})); else r.worldLandmarks[0]=r.worldLandmarks[0].map(()=>({x:0,y:0,z:0}));} },
  // The outline of the hand in the picture breathes by 10%.
  wobbly(F,g){const e={}; for(const f of F) eachHand(f,(s,i,r)=>{const n=e[s]||=[0,0]; for(const k of [0,1]) n[k]=n[k]*.85+g.n()*.10*.53;
    const h=r.landmarks[i], cx=h.reduce((a,p)=>a+p.x,0)/21, cy=h.reduce((a,p)=>a+p.y,0)/21; r.landmarks[i]=h.map(p=>({...p,x:cx+(p.x-cx)*(1+n[0]),y:cy+(p.y-cy)*(1+n[1])}));}); },
};
export function trouble(kind, scene, seed=1){ const F=scene.frames; return {...scene, frames:KINDS[kind](F,rng(seed+500),F.at(-1).t)||F}; }
