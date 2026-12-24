// Scenes: a cube with a known true path, held by virtual hands, seen through an imperfect hand tracker.
import {gripHand, REST, add, sub, mul, app, mm, rot, unit} from './hand.js';
export const VIEW={x:0,y:0,w:720,h:1280}, FOCAL=.75*1280, CUBE_M=.063;

export function rng(seed){let s=seed>>>0;const u=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  return {u, n:()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u()), r:(a,b)=>a+(b-a)*u(), pick:a=>a[Math.floor(u()*a.length)]};}

const smooth=u=>{u=Math.max(0,Math.min(1,u));return u*u*(3-2*u);};
const bump=(t,up,hold,down)=>t<0?0:t<up?smooth(t/up):t<up+hold?1:t<up+hold+down?1-smooth((t-up-hold)/down):0;
const T=1.25;
// What each turn looks like: a finger pulls its layer and comes back, or a hand swings its side round, lets go by
// moving away sideways, swings back and takes hold again, as on a real cube. 'held' turns swing back while holding.
export const ACTIONS={ U:['Right',{index:1}], "U'":['Left',{index:1}], D:['Left',{ring:1,pinky:.5,middle:.2}], "D'":['Right',{ring:1,pinky:.5,middle:.2}],
  F:['Right',{thumb:1}], "F'":['Left',{thumb:1}],
  R:['Right',{twist:-T}], "R'":['Right',{twist:T}], L:['Left',{twist:T}], "L'":['Left',{twist:-T}] };
const UNDO={R:"R'","R'":'R',L:"L'","L'":'L'}, HELD=.7;   // seconds between a held turn and turning it back

function path(kind,g){
  const f=[0,0,0,0,0,0].map(()=>g.r(.8,1.2)), ph=f.map(()=>g.r(0,6.28)), s=(t,i,hz,A)=>A*Math.sin(2*Math.PI*hz*f[i]*t+ph[i])-A*Math.sin(ph[i]);
  const z=g.r(.30,.38), base=[g.r(-.02,.02),g.r(-.03,.03),z];
  const amp={still:[0,0,0,0], sway:[.03,.03,.25,.25], brisk:[.06,.05,.35,.7], depth:[.01,.01,.1,.25], tilt:[.01,.01,.7,.25]}[kind];
  return t=>({pos:[base[0]+s(t,0,amp[3],amp[0]), base[1]+s(t,1,amp[3],amp[1]), base[2]+(kind==='depth'?s(t,2,.2,.045):0)],
    R:mm(mm(rot([0,1,0],s(t,3,amp[3],amp[2])),rot([1,0,0],s(t,4,amp[3],amp[2]))),rot([0,0,1],s(t,5,amp[3],amp[2]*.7)))});
}

// Which hands the tracker sees. Shares match a real recording: both 18%, one 67%, none 16%.
function visibility(faults,seconds,g){
  const out=[]; let t=0;
  if(faults==='none') return ()=>({Left:true,Right:true});
  out.push([0,'LR']); t=1.2;
  while(t<seconds){
    if(faults==='dropouts'){ out.push([t,g.pick(['L','R','L','R','-'])]); t+=g.r(.03,.6); out.push([t,'LR']); t+=g.r(.6,2); continue; }
    const u=g.u(), s=u<.09?'LR':u<.46?'L':u<.82?'R':'-';
    out.push([t,s]); t+= -Math.log(1-g.u())*(s==='-'?.50:s==='LR'?.40:.65)+.02;
    if(g.u()<.35) for(let i=0;i<5;i++){ out.push([t,g.pick(['L','R','-'])]); t+=.02; }  // flicker
  }
  return t=>{let s='LR';for(const [a,b] of out){if(a>t)break;s=b;}return {Left:s.includes('L'),Right:s.includes('R')};};
}

// opts: path, faults (none | dropouts | recorded), moves (list or null), gap (seconds between moves), seconds, seed, fidget
export function makeScene({path:kind='still',faults='none',moves=null,gap=2.2,seconds=12,seed=1,fidget=0,held=false}={}){
  const g=rng(seed), truth=path(kind,g), frames=[], events=[];
  // Matched to how real empty hands hold the air: from the sides, and wider apart than the cube.
  const style={elev:g.r(.1,.8),yaw:g.r(.7,1.2),scale:g.r(.88,1.1),apart:g.r(.04,.07)}, speed=g.r(.75,1.45), strength=g.r(.7,1);  // people flick differently
  if(moves){let t=2; for(const m of moves){events.push({m,t:t*1000});if(held&&UNDO[m])events.push({m:UNDO[m],t:(t+HELD)*1000});t+=gap*g.r(.9,1.2);} seconds=t+.8;}
  const at={Left:0,Right:0};   // how far each hand is twisted when an event comes
  for(const e of events){const [s,v]=ACTIONS[e.m]; e.was=at[s]; at[s]=!v.twist||v.twist<0?0:v.twist;}
  const seen=visibility(faults,seconds,rng(seed+1000));
  const wig=[0,1,2,3,4].map(()=>[g.r(.2,.6),g.r(0,6)]);
  const acts=(side,t)=>{const a={...REST};
    ['index','middle','ring','pinky','thumb'].forEach((n,i)=>{a[n]=fidget*(.5+.5*Math.sin(6.28*wig[i][0]*t+wig[i][1]+(side==='Left'?1:0)));});
    // Before a swing the hand lets go, moves to where that swing starts (thumb low for thumb-up turns), and takes hold.
    let twist=0;
    for(const e of events){const [s,v]=ACTIONS[e.m]; if(s!==side)continue; const u=t-e.t/1000;
      const from=v.twist<0?-v.twist:0;             // finger turns start from a level hand
      if(Math.abs(from-e.was)>.1){ a.off+=.045*bump(u+.95,.15,.40,.20); twist+=(from-e.was)*smooth((u+.80)/.35); }
      if(v.twist){ twist+=v.twist*smooth(u/(.20*speed)); } else for(const n in v) a[n]+=v[n]*strength*bump(u,.12*speed,.04,.22);}
    a.twist+=twist;
    return a;};
  const err={Left:{r:[0,0,0],p:[0,0,0],weak:false,flip:0},Right:{r:[0,0,0],p:[0,0,0],weak:false,flip:0}};
  let t=0, ghost=0;
  while(t<seconds){
    const {pos,R}=truth(t), vis=seen(t), hands=[];
    for(const side of ['Left','Right']){
      const e=err[side];
      const dt=frames.length?(t*1000-frames.at(-1).t)/1000:.02;
      if(faults==='recorded'&&g.u()<dt*(e.weak?1.5:1)) e.weak=!e.weak;     // about 40% weak
      const w=e.weak, kr=Math.exp(-dt/(w?.15:.8)), sr=(w?.35:.05)*(faults==='none'?.6:1), sp=(w?.006:.0008);
      e.r=e.r.map(v=>v*kr+g.n()*sr*Math.sqrt(1-kr*kr)); e.p=e.p.map(v=>v*kr+g.n()*sp*Math.sqrt(1-kr*kr));
      if(w&&!e.flip&&g.u()<dt*1.5) e.flip=1+Math.floor(g.u()*3);
      const local=gripHand(side,acts(side,t),style), cam=local.map(v=>add(pos,app(R,v)));
      const jitter=()=>[g.n(),g.n(),g.n()].map(v=>v*.00045);
      const image=cam.map(c=>{const q=add(add(c,e.p),jitter());return {x:.5+FOCAL*q[0]/q[2]/VIEW.w,y:.5+FOCAL*q[1]/q[2]/VIEW.h,z:0};});
      const mid=mul(cam.reduce(add),1/21); let M=mm(mm(rot([1,0,0],e.r[0]),rot([0,1,0],e.r[1])),rot([0,0,1],e.r[2]*.4));
      if(e.flip){M=mm(rot([0,1,0],2.4),M);e.flip--;}
      const squash=w?.8:1;
      const world=cam.map(c=>{const q=add(mul(app(M,sub(c,mid)),squash),mul(jitter(),1.6));return {x:q[0],y:q[1],z:q[2]};});
      const inside=image[9].x>-.05&&image[9].x<1.05&&image[9].y>-.05&&image[9].y<1.05;
      if(vis[side]&&inside) hands.push({side,image,world,score:w?g.r(.5,.8):g.r(.84,.98)});
    }
    // A false second copy of a hand, as happened in the recording.
    if(faults==='recorded'&&hands.length===1&&!ghost&&g.u()<.006) ghost=3;
    if(ghost){ghost--; if(hands.length===1){const h=hands[0],o=g.r(-.05,.05);hands.push({side:'ghost',score:g.r(.5,.7),image:h.image.map(p=>({x:p.x+o+g.n()*.01,y:p.y+g.n()*.01,z:0})),world:h.world.map(p=>({x:p.x+g.n()*.008,y:p.y+g.n()*.008,z:p.z+g.n()*.008}))});}}
    if(g.u()<.5) hands.reverse();
    frames.push({t:t*1000, sides:hands.map(h=>h.side), true:trueScreen(pos,R),
      result:{landmarks:hands.map(h=>h.image),worldLandmarks:hands.map(h=>h.world),handedness:hands.map(h=>[{score:h.score,categoryName:g.pick(['Left','Right'])}])}});
    t+= faults==='none' ? .0167+(g.u()<.1?.0167:0) : (hands.length===2?.0167:g.pick([.0167,.0167,.02,.036,.046]));
  }
  return {frames,events,view:VIEW};
}
function trueScreen(pos,R){
  const c=i=>[R[0][i],-R[1][i],-R[2][i]];  // to cube axes: +y up, +z toward camera
  return {x:VIEW.w/2+FOCAL*pos[0]/pos[2], y:VIEW.h/2+FOCAL*pos[1]/pos[2], size:CUBE_M*FOCAL/pos[2], across:c(0), up:mul(c(1),-1), front:mul(c(2),-1)};
}
