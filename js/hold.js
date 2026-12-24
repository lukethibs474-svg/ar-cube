// Keeps the cube in the hands: midway between the fingertips of both, or where it was in the one that holds it.
// Rotations are lists of three column vectors, in cube axes: +x right, +y up, +z toward the camera.
export const HOLD = {
  cube: 0.06,                  // metres; about a real cube
  size: {settle:0.4, later:3, limits:[0.7,1.4], screen:[0.14,0.42]},  // seconds; share of size at first; of the picture's shorter side
  centre: 0.9,                 // seconds for the cube to work its way to the middle of the hands
  reach: 0.95,                 // cube widths; the furthest the cube's centre can be from a hand's fingertips
  follow: {still:7, chase:110, slack:0.02, top:45},   // 1/s, per cube width of lag beyond slack
  turn: {smooth:0.09, slack:0.7, alone:0.5, top:5},  // seconds, rad/s ignored as noise, share when one hand holds it, rad/s
  upright: 6,                  // seconds to ease back upright
  rolled: 0.95,                // radians past which the cube has been rolled onto another side
  tip: [0.32,-0.25],           // the cube rests tipped toward you by this much, so its top and right side show
  patience: 6000,              // ms without hands before starting over
};
const SIDES = ['Left','Right'], PALM = [0,5,9,13,17], GRASP = [3,4,7,8,11,12,15,16,19,20];
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), len=a=>Math.hypot(...a), unit=a=>mul(a,1/(len(a)||1));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)), other=s=>s==='Left'?'Right':'Left';
const mean=(a,ids)=>mul(ids.map(i=>a[i]).reduce(add),1/ids.length);
const ONE=[[1,0,0],[0,1,0],[0,0,1]];
const compose=(A,B)=>B.map(c=>add(add(mul(A[0],c[0]),mul(A[1],c[1])),mul(A[2],c[2])));
const inverse=R=>[0,1,2].map(i=>R.map(c=>c[i]));
const square=R=>{const x=unit(R[0]), z=unit(cross(x,R[1])); return [x,cross(z,x),z];};
const rotation=r=>{const t=len(r), k=unit(r), c=Math.cos(t), s=Math.sin(t);      // from axis * angle
  return ONE.map(e=>add(add(mul(e,c),mul(cross(k,e),s)),mul(k,dot(k,e)*(1-c))));};
function angles(R) {                                                              // to axis * angle
  const s=[R[1][2]-R[2][1],R[2][0]-R[0][2],R[0][1]-R[1][0]], l=len(s), t=Math.atan2(l,R[0][0]+R[1][1]+R[2][2]-1);
  return l>1e-4 ? mul(s,t/l) : t<1 ? mul(s,.5) : [Math.PI,0,0];
}
const between=(A,B)=>angles(compose(B,inverse(A)));
const HOME=compose(rotation([HOLD.tip[0],0,0]),rotation([0,HOLD.tip[1],0]));
// All 24 ways a cube can sit, each with the whole-cube turns that get there.
const WAYS=[{R:ONE,moves:[]}];
for (const w of WAYS) for (const [n,a] of [['x',0],['y',1],['z',2]]) for (const sign of [-1,1]) {
  const R=compose(rotation(ONE[a].map(v=>v*sign*Math.PI/2)),w.R);
  if (!WAYS.some(o=>dot(o.R[0],R[0])+dot(o.R[1],R[1])>1.9)) WAYS.push({R,moves:[...w.moves,sign<0?n:n+"'"]});
}

// What one hand looks like: where its fingertips are, how big it is, which way the palm faces and how far to trust that.
function read(hand, r, was) {
  const px=hand.image.map(p=>[r.x+p.x*r.w,-(r.y+p.y*r.h)]), w=hand.world.map(p=>[p.x,-p.y,-p.z]);
  const d2=(p,q)=>p[0]*q[0]+p[1]*q[1], mi=mean(px,PALM), mw=mean(w,PALM); let across=0, turned=0, ww=0, ii=0, miss=0;
  const pairs=PALM.map(i=>[sub(px[i],mi),sub(w[i],mw)]);
  for (const [q,v] of pairs) { across+=d2(q,v); turned+=v[0]*q[1]-v[1]*q[0]; ww+=d2(v,v); ii+=d2(q,q); }
  const scale=Math.hypot(across,turned)/(ww||1), c=across/(ww||1), s=turned/(ww||1);
  for (const [q,v] of pairs) miss+=(q[0]-c*v[0]+s*v[1])**2+(q[1]-c*v[1]-s*v[0])**2;
  const roll=rotation([0,0,Math.atan2(turned,across)]);   // the picture knows this better than the 3D shape does
  // Near and far are easily mixed up, so there are two readings; keep to the one that continues the last.
  const [a,b]=[1,-1].map(deep=>{
    const along=sub(mean(w,PALM.slice(1)),w[0]), wide=sub(w[5],w[17]), A=unit([along[0],along[1],along[2]*deep]);
    const n=unit(cross(A,[wide[0],wide[1],wide[2]*deep])); return compose(roll,[A,cross(n,A),n]);
  });
  const frame=was && len(between(was,b))+.15<len(between(was,a)) ? b : a;
  const ramp=(v,no,yes)=>clamp((v-no)/(yes-no),0,1);
  // A palm seen edge-on, or whose picture does not fit its shape, says little about how the hand is turned.
  return {at:mean(px,GRASP), scale, frame, good:ramp(len(sub(w[5],w[17])),.03,.06)*ramp(-Math.sqrt(miss/(ii||1)),-.35,-.1)};
}

export function createHold(config=HOLD) {
  const c=config; let cube=null, past={Left:null,Right:null}, last=0, lost=0, first=0, view=null;

  // away: hands that move on their own and do not carry the cube. busy: a layer is part-way round.
  return function hold(hands, t, rect, away={}, busy=false) {
    const seen=SIDES.filter(s=>hands[s]), dt=clamp((t-last)/1000,.001,.1); last=t;
    const ease=time=>1-Math.exp(-dt/time);
    if (seen.length) lost=t; else if (!cube || t-lost>c.patience) return cube=null;
    if (view && cube && (view.w!==rect.w || view.h!==rect.h)) cube=null;     // the phone was turned round
    view=rect;
    const now={};
    for (const s of SIDES) {
      const was=past[s] && t-past[s].t<250 ? past[s] : null;
      if (!hands[s]) { if (!was) past[s]=null; continue; }
      const h=now[s]=read(hands[s],rect,was?.raw);
      h.t=t; h.raw=h.frame;
      // The palm's angle, smoothed; and how fast that turns.
      h.frame=was ? square(compose(rotation(mul(between(was.frame,h.raw),ease(c.turn.smooth))),was.frame)) : h.raw;
      h.spin=was ? mul(between(was.frame,h.frame),1/dt) : [0,0,0];
      h.keep=was?.keep; h.away=was?.away; past[s]=h;
    }
    const inward=s=>[s==='Left'?1:-1,0];
    if (!cube) {
      if (!seen.length) return null;
      cube={size:0, first:0, turn:HOME, at:null}; first=t;
      sizeUp(1);
      cube.at=seen.length===2 ? mul(add(now.Left.at,now.Right.at),.5) : add(now[seen[0]].at,mul(inward(seen[0]),cube.size*.5));
    } else if (seen.length) sizeUp(ease(t-first<1500 ? c.size.settle : c.size.later));

    function sizeUp(k) {
      const px=c.cube*seen.reduce((a,s)=>a+now[s].scale,0)/seen.length, short=Math.min(rect.w,rect.h);
      let size=cube.size ? cube.size*(px/cube.size)**k : px;
      if (t-first<1500) cube.first=size; else size=clamp(size,cube.first*c.size.limits[0],cube.first*c.size.limits[1]);
      cube.size=clamp(size,short*c.size.screen[0],short*c.size.screen[1]);
    }

    // Hands that carry it. If both seem to be off on their own, both do.
    let carry=seen.filter(s=>!away[s]); if (!carry.length) carry=seen;
    for (const s of seen) {
      const h=now[s];
      // keep: from the fingertips to the cube's centre, in cube widths. A hand that comes back takes hold where the cube is.
      if (!h.keep || (h.away && carry.includes(s))) h.keep=mul(sub(cube.at,h.at),1/cube.size);
      h.away=!carry.includes(s);
    }
    if (carry.length===2) {
      const half=mul(sub(now.Right.at,now.Left.at),.5/cube.size);
      now.Left.keep=add(now.Left.keep,mul(sub(half,now.Left.keep),ease(c.centre)));
      now.Right.keep=add(now.Right.keep,mul(sub(mul(half,-1),now.Right.keep),ease(c.centre)));
    }
    for (const s of carry) {
      const h=now[s];
      if (carry.length===1) {   // held by one hand, it rests against the fingertips
        const d=len(h.keep), goal=mul(d>.05?unit(h.keep):inward(s),clamp(d,.3,.65));
        h.keep=add(h.keep,mul(sub(goal,h.keep),ease(c.centre)));
      }
      const d=len(h.keep); if (d>c.reach) h.keep=mul(h.keep,Math.max(c.reach,d-3*dt)/d);
    }
    if (carry.length) {
      const goal=mul(carry.map(s=>add(now[s].at,mul(now[s].keep,cube.size))).reduce(add),1/carry.length);
      const lag=mul(sub(goal,cube.at),1/cube.size), f=c.follow;
      cube.at=add(cube.at,mul(lag,cube.size*(1-Math.exp(-dt*Math.min(f.top,f.still+f.chase*Math.max(0,len(lag)-f.slack))))));

      // The cube turns by what the hands holding it agree on, so that one badly seen palm cannot spin it.
      let spin=[0,0,0];
      if (carry.length===2) {
        const [a,b]=carry.map(s=>now[s]);
        spin=a.spin.map((v,i)=>v*b.spin[i]>0 ? Math.sign(v)*Math.min(Math.abs(v),Math.abs(b.spin[i])) : 0);
      } else if (seen.length===1) spin=mul(now[carry[0]].spin,now[carry[0]].good*c.turn.alone);
      // While one hand turns a layer, the other just holds still.
      const speed=len(spin);
      if (speed>c.turn.slack) cube.turn=square(compose(rotation(mul(spin,Math.min(speed-c.turn.slack,c.turn.top)/speed*dt)),cube.turn));
    }
    cube.turn=square(compose(rotation(mul(between(cube.turn,HOME),ease(c.upright))),cube.turn));

    // Rolled more than halfway onto another side, it stays there: the picture stays as it is, but is now described
    // as upright again plus whole-cube turns, which the caller applies to the stickers.
    let whole=[];
    const rel=compose(inverse(HOME),cube.turn);
    if (!busy && len(angles(rel))>c.rolled) {
      const best=WAYS.reduce((a,b)=>len(between(b.R,rel))<len(between(a.R,rel))?b:a);
      whole=best.moves; cube.turn=square(compose(cube.turn,inverse(best.R)));
    }
    return {x:cube.at[0], y:-cube.at[1], size:cube.size, across:cube.turn[0], up:cube.turn[1], front:cube.turn[2], whole};
  };
}
