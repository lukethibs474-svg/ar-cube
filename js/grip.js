// Holds the cube in the hands: where it is, how big it is and which way it faces.
// Once the hands are steady the cube is "gripped": its place relative to each hand is remembered, and from then
// on either hand alone can carry it. Vectors are in cube axes (+x right, +y up, +z toward the camera);
// distances are in cube widths unless a name says px. A rotation is a list of its three column vectors.
const CUBE_M = 0.063;          // a real cube, slightly oversized so it is readable
const NORMAL_GRIP = {ahead:0.03, inward:0.045};  // cube centre from the palm centre, metres, before we know better
const SIZE_LIMITS = [0.65, 1.5];     // how far size may stray from the size at lock
const SIZE_ON_SCREEN = [0.1, 0.6];   // and its share of the picture's shorter side
const STEADY = {time:0.45, move:0.45, turn:0.45, giveUp:0.8};  // seconds, cube widths, radians
const FORGET = 6;              // seconds without hands before starting over
const GOOD = [0.72, 0.86];     // tracker scores from "do not trust" to "trust"
const REGAIN = 1;              // seconds a hand takes to be fully trusted again
const TRUST_WEAK = 0.02;       // how much a weak hand counts next to a good one
// How the cube follows its hands. Pairs are [weak hand, good hand].
// rest: briskness (1/s) when still; chase: extra per unit of lag beyond noise; max: the most it gets to;
// late: seconds over which lag is averaged; sense: how readily it picks up speed.
const FOLLOW = {
  move:{rest:[2.5,9], chase:60, max:30, noise:[.25,.01], late:[.2,.06], sense:[1,1]},    // cube widths
  turn:{rest:[.6,6], chase:15, max:16, noise:[.4,.03], late:[.2,.06], sense:[.3,1]},     // radians
};
const COAST = 0.12;            // seconds the cube keeps gliding when nothing holds it
const BLEND = 0.35;            // seconds to ease out the mismatch when hands come and go
const LONG_GONE = 400;         // ms without any hand after which the cube hurries to where they are now
const BLEND_SPEED = {move:1.8, turn:1.6};  // and its top speed, per second
// Sudden changes are ignored unless they last: a wrist turning a face, or a tracking glitch.
const TWIST_RATE = 3.3;        // rad/s; faster than people tilt a cube
const SUDDEN = {move:0.6, turn:0.6, weakTurn:1.2, moveWait:0.3, turnWait:0.9};
// Tracking errors add up, so the cube slowly comes back upright: seconds to do so, by how far it has turned.
const RIGHTING = {slow:20, unsure:2, fast:1.2, far:1.2};   // far: radians, more than wrists usually turn
const TOP_SPIN = 4;            // rad/s; the cube never turns faster than this, whatever the tracker says
const LEARN = 4;               // seconds over which hands that both hold the cube settle their grips

const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), len=a=>Math.hypot(...a), unit=a=>mul(a,1/(len(a)||1));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const SIDES=['Left','Right'], PALM=[0,5,9,13,17], IDENTITY=[[1,0,0],[0,1,0],[0,0,1]];

const turnVec=(R,v)=>add(add(mul(R[0],v[0]),mul(R[1],v[1])),mul(R[2],v[2]));
const compose=(A,B)=>B.map(c=>turnVec(A,c));
const inverse=R=>[0,1,2].map(i=>R.map(c=>c[i]));
const square=R=>{const x=unit(R[0]), z=unit(cross(x,R[1])); return [x,cross(z,x),z];};
function rotation(r) {                       // from axis * angle
  const t=len(r), k=unit(r), c=Math.cos(t), s=Math.sin(t);
  return IDENTITY.map(e=>add(add(mul(e,c),mul(cross(k,e),s)),mul(k,dot(k,e)*(1-c))));
}
function angles(R) {                         // to axis * angle
  const s=[R[1][2]-R[2][1],R[2][0]-R[0][2],R[0][1]-R[1][0]], l=len(s);
  const t=Math.atan2(l, R[0][0]+R[1][1]+R[2][2]-1);
  if (l>1e-4) return mul(s,t/l);
  if (t<1) return mul(s,.5);
  const i=[0,1,2].reduce((b,j)=>R[j][j]>R[b][b]?j:b,0);   // half a turn
  return mul(unit(R[i].map((v,j)=>v+(i===j?1:0))),Math.PI);
}
const between=(A,B)=>angles(compose(B,inverse(A)));   // the turn that takes A to B

// The palm as the camera sees it: fingertips are left out so flicks do not count.
function readPalm(hand, side, r) {
  const px=hand.image.map(p=>[r.x+p.x*r.w,-(r.y+p.y*r.h)]), w=hand.world.map(p=>[p.x,-p.y,-p.z]);
  const mean=(a,ids)=>mul(ids.map(i=>a[i]).reduce(add),1/ids.length);
  const shape=a=>[sub(mean(a,PALM.slice(1)),a[0]), sub(a[5],a[17])];   // wrist to knuckles, little finger to index
  const [ahead,wide]=shape(px), [aw,ww]=shape(w);
  const a=unit(aw), n=unit(mul(cross(aw,ww),side==='Left'?1:-1));      // n points out of the palm, into the cube
  let frame=[a,cross(n,a),n];
  const c2=(p,q)=>p[0]*q[1]-p[1]*q[0], d2=(p,q)=>p[0]*q[0]+p[1]*q[1];
  // The picture shows rotation about the line of sight better than the 3D estimate does.
  frame=compose(rotation([0,0,Math.atan2(c2(aw,ahead)+c2(ww,wide), d2(aw,ahead)+d2(ww,wide))]),frame);
  // Which way the cube is. The tracker often sees a palm back to front, but the cube is always toward the other hand.
  const x=side==='Left'?1:-1, into=n[0]*x>0 ? n : [x,0,0];
  const good=clamp((hand.score-GOOD[0])/(GOOD[1]-GOOD[0]),0,1);
  return {centre:mean(px,PALM), ahead, wide, long:len(aw), lean:dot(ww,a), broad:dot(ww,cross(n,a)), frame, into, good,
    pxPerM:Math.sqrt((d2(ahead,ahead)+d2(wide,wide))/Math.max(1e-6,d2(aw,aw)+d2(ww,ww)))};
}

// Follows a noisy target with a sense of its speed, so steady motion has no lag.
function createFollower(cfg, n) {
  let speed=Array(n).fill(0), late=Array(n).fill(0);
  return {
    glide:dt=>mul(speed,dt),
    coast(dt) { speed=mul(speed,Math.exp(-dt/COAST)); late=mul(late,0); },
    pull(error, trust, dt) {
      const mix=([weak,good])=>weak+(good-weak)*trust;
      late=add(late,mul(sub(error,late),1-Math.exp(-dt/mix(cfg.late))));
      const pace=Math.min(cfg.max, mix(cfg.rest)+cfg.chase*Math.max(0,len(late)-mix(cfg.noise)));
      const k=1-Math.exp(-1.41*pace*dt);
      speed=add(speed,mul(error,k*k/(2-k)/dt*mix(cfg.sense)));
      return mul(error,k);
    },
  };
}

export function createGrip() {
  let cube=null, grips, hold, history, move, turn, last=0, first=0, lost=0, view=null, before='';
  let left=[0,0], quick=false, held=0;   // how far the cube still is from its hands; hurry; when it was last held

  function start(palms, t) {
    const seen=SIDES.filter(s=>palms[s]);
    const pxPerM=seen.reduce((a,s)=>a+palms[s].pxPerM,0)/seen.length;
    cube={at:usualMiddle(palms,seen), size:CUBE_M*pxPerM, turn:IDENTITY, locked:false};
    grips={Left:null,Right:null}; hold={Left:{},Right:{}}; history={Left:[],Right:[]};
    move=createFollower(FOLLOW.move,2); turn=createFollower(FOLLOW.turn,3);
    first=last=t; before='';
  }
  const usualCentre=(p, inward=p.into, pxPerM=p.pxPerM)=>
    add(p.centre, add(mul(p.ahead,NORMAL_GRIP.ahead/p.long), mul(inward.slice(0,2),NORMAL_GRIP.inward*pxPerM)));

  // Remember where the cube centre (px) is for this palm. place is in units of the palm itself, so it can be
  // found again from the picture.
  function learnPlace(g, p, centre, k, facing) {
    const pxPerM=cube.size/CUBE_M, f=compose(facing,g.turn), into=mul(turnVec(facing,g.into),NORMAL_GRIP.inward);
    const usual=add(mul(f[0],NORMAL_GRIP.ahead),into);
    const o=[...mul(sub(centre,p.centre),1/pxPerM), usual[2]], [x,y,z]=f.map(c=>dot(c,sub(o,into)));
    const place=[(x-y/p.broad*p.lean)/p.long, y/p.broad, NORMAL_GRIP.inward+z*Math.max(0,dot(f[2],into)/NORMAL_GRIP.inward)];
    g.place=add(mul(g.place||place,1-k),mul(place,k));
  }
  function learnTurn(g, p, k, facing) {
    const now=compose(inverse(facing),p.frame), into=turnVec(inverse(facing),p.into);
    g.into=unit(add(mul(g.into||into,1-k),mul(into,k)));
    g.turn=g.turn ? square(compose(rotation(mul(between(g.turn,now),k)),g.turn)) : now;
  }
  const learn=(g,p,centre,k,facing=cube.turn)=>{ learnTurn(g,p,k,facing); learnPlace(g,p,centre,k,facing); };
  const usualMiddle=(palms,list)=>mul(list.map(s=>usualCentre(palms[s])).reduce(add),1/list.length);
  const centreFrom=(g,p)=>{
    const inward=turnVec(cube.turn,g.into);
    return add(p.centre, add(add(mul(p.ahead,g.place[0]),mul(p.wide,g.place[1])), mul(inward.slice(0,2),g.place[2]*cube.size/CUBE_M)));
  };

  // How fast the palm is turning about the cube's left-right axis, and whether it has been steady.
  function watch(side, p, t) {
    const h=history[side];
    if (h.length && t-h.at(-1).t>150) h.length=0;
    h.push({t,centre:p.centre,frame:p.frame});
    while (t-h[0].t>STEADY.time*1000) h.shift();
    const old=h.findLast(o=>t-o.t>=45) || h[0], dt=(t-old.t)/1000;
    p.twistRate=dt>.03 ? Math.abs(dot(between(old.frame,p.frame),cube.turn[0]))/dt : 0;
    p.steady=p.good>.5 && t-h[0].t>STEADY.time*800 && len(sub(h[0].centre,p.centre))<STEADY.move*cube.size
      && len(between(h[0].frame,p.frame))<STEADY.turn;
  }

  // True while a reading should be ignored: it is far from what we expect and has not lasted yet.
  function sudden(h, name, off, limit, wait, dt) {
    if (off>limit || (h[name]>0 && off>limit/2)) h[name]=(h[name]||0)+dt; else h[name]=0;
    if (h[name]>wait) { h[name]=0; h[name+'Late']=true; }
    return h[name]>0;
  }

  return function grip(hands, t, rect, twisting={}) {
    const palms={}; for (const s of SIDES) palms[s]=hands[s] && readPalm(hands[s],s,rect);
    const seen=SIDES.filter(s=>palms[s]);
    if (seen.length) lost=t; else if (!cube || t-lost>FORGET*1000) return cube=null;
    if (!cube) start(palms,t);
    if (view && (view.w!==rect.w || view.h!==rect.h || view.x!==rect.x || view.y!==rect.y)) {   // phone turned
      const k=Math.min(rect.w,rect.h)/Math.min(view.w,view.h);
      cube.at=[rect.x+(cube.at[0]-view.x)/view.w*rect.w, -(rect.y+(-cube.at[1]-view.y)/view.h*rect.h)];
      cube.size*=k; if (cube.locked) cube.locked*=k;
    }
    view={...rect};
    if (t-last>250) before='';                 // the app stalled: the hands may be anywhere by now
    const dt=clamp((t-last)/1000,.001,.1); last=t;
    const ease=time=>1-Math.exp(-dt/time);
    // A reading that was poor a moment ago is still settling, so trust returns gradually.
    for (const s of SIDES) {
      const p=palms[s], h=hold[s]; if (!p) continue;
      p.good=h.good=Math.min(p.good, (h.good??1)+dt/REGAIN); p.trust=TRUST_WEAK**(1-p.good);
    }
    for (const s of seen) watch(s,palms[s],t);

    // Before lock the cube stays upright between the palms. After it, only a hand not seen before needs a grip.
    if (!cube.locked) {
      const middle=seen.length && usualMiddle(palms,seen);
      for (const s of seen) {
        const p=palms[s], g=grips[s] ||= {sure:0};
        learn(g,p,middle,g.sure>.1 ? ease(.12)*p.good**2 : ease(.12)); g.sure+=p.good>.5 ? dt : 0;
      }
      const clear=seen.filter(s=>palms[s].good>.5);
      const steady=clear.length>0 && clear.every(s=>palms[s].steady);
      if (steady || (seen.length && t-first>STEADY.giveUp*1000)) cube.locked=cube.size;
    } else {
      for (const s of seen) if (!grips[s]) learn(grips[s]={sure:0},palms[s],usualCentre(palms[s]),1);
    }

    cube.at=add(cube.at,mul(move.glide(dt),cube.size)); 
    const was=cube.turn; cube.turn=compose(rotation(turn.glide(dt)),cube.turn);

    // What each hand says about the cube, as a difference from where it is now.
    const moving=[], turning=[];
    for (const s of seen) {
      const p=palms[s], g=grips[s], h=hold[s];
      p.off=mul(sub(centreFrom(g,p),cube.at),1/cube.size);
      p.turned=between(cube.turn,compose(p.frame,inverse(g.turn)));
      // The tracker may see a palm back to front for seconds. Both readings are remembered, so going back is instant.
      if (g.flipped && len(p.turned)>1.2) {
        const other=between(cube.turn,compose(p.frame,inverse(g.flipped)));
        if (len(other)<.6) { [g.turn,g.flipped]=[g.flipped,g.turn]; p.turned=other; h.flip=0; }
      }
      const known=before.includes(s);
      if (!sudden(h,'jump',known?len(sub(p.off,h.move)):0,SUDDEN.move,SUDDEN.moveWait,dt)) moving.push(s);
      const limit=SUDDEN.weakTurn+(SUDDEN.turn-SUDDEN.weakTurn)*p.good;
      const spin=twisting[s] || (p.good>.5 && p.twistRate>TWIST_RATE);
      if (!sudden(h,'flip',spin?limit*2:known&&h.turn?len(sub(p.turned,h.turn)):0,limit,SUDDEN.turnWait,dt)) turning.push(s);
      if (h.flipLate) {
        h.flipLate=false;
        if (len(p.turned)>1.6) { g.flipped=g.turn; g.turn=compose(inverse(cube.turn),p.frame); p.turned=[0,0,0]; }
      }
    }
    // When the hands we rely on change, start from where the cube is and ease the mismatch out.
    // A hand that was there all along keeps its lag, or the cube would fall further behind at every flicker.
    const now=moving.join()+'|'+turning.join();
    if (now!==before) quick=t-held>LONG_GONE;
    if (moving.length) held=t;
    const settle=(slip,max)=>{const l=len(slip); return mul(slip,Math.max(0,1-Math.min(ease(BLEND),l>1e-6?max*dt/l:1)));};
    for (const s of seen) {
      const p=palms[s], h=hold[s];
      const stayed=!quick&&before.split('|')[0].includes(s), hurry=quick?Math.max(1,len(h.move||[0,0])):1;
      h.move=now!==before&&moving.includes(s)?sub(p.off,stayed?left:[0,0]):settle(h.move||[0,0],BLEND_SPEED.move*hurry);
      h.turn=now!==before&&turning.includes(s)?p.turned:settle(h.turn||[0,0,0],BLEND_SPEED.turn);
    }
    before=now;

    const blend=(list,read)=>{const w=list.reduce((a,s)=>a+palms[s].trust,0); return list.map(s=>mul(read(s),palms[s].trust/w)).reduce(add);};
    const best=list=>Math.max(...list.map(s=>palms[s].good));
    if (moving.length) {
      const lag=blend(moving,s=>sub(palms[s].off,hold[s].move)), pulled=move.pull(lag,best(moving),dt);
      cube.at=add(cube.at,mul(pulled,cube.size)); left=sub(lag,pulled);
    }
    else move.coast(dt);
    const expected=cube.turn;
    if (turning.length) cube.turn=square(compose(rotation(turn.pull(blend(turning,s=>sub(palms[s].turned,hold[s].turn)),best(turning),dt)),cube.turn));
    else turn.coast(dt);
    const spun=between(was,cube.turn), most=TOP_SPIN*dt;
    if (len(spun)>most) cube.turn=compose(rotation(mul(spun,most/len(spun))),was);
    if (cube.locked) straighten(ease, turning.length ? best(turning) : 0, turning.length===2 && turning.every(s=>palms[s].good>.5));
    resize(palms,turning,ease,rect);

    // Hands that hold the cube together keep settling their grips; so does one first seen poorly.
    const together=turning.length===2 && moving.length===2 && SIDES.every(s=>palms[s].good>.5);
    // Agree on what the hands say, not on the cube, which may lag behind them.
    const facing=together ? compose(rotation(mul(add(palms.Left.turned,palms.Right.turned),.5)),expected) : cube.turn;
    if (cube.locked) for (const s of turning) {
      const p=palms[s], g=grips[s]; if (p.good<=.5 || !(together || g.sure<.3)) continue;
      const centre=together ? mul(SIDES.map(s=>usualCentre(palms[s],turnVec(cube.turn,grips[s].into),cube.size/CUBE_M)).reduce(add),.5) : cube.at;
      g.sure=Math.min(LEARN,g.sure+dt); learn(g,p,centre,Math.min(1,dt/g.sure),facing);
    }
    return {x:cube.at[0], y:-cube.at[1], size:cube.size, across:cube.turn[0], up:cube.turn[1], front:cube.turn[2]};
  };

  // Turn the cube a little toward upright within the grips, so the hands agree with the new angle. When the angle is
  // unsure the grips stay as they are: the cube only rests upright until a hand can be trusted again.
  // Two good hands that agree may hold it as far over as they like.
  function straighten(ease, good, agreed) {
    const off=between(cube.turn,IDENTITY), l=len(off); if (l<1e-3) return;
    const slow=RIGHTING.unsure+(RIGHTING.slow-RIGHTING.unsure)*good;
    const step=l*ease(slow)+(agreed ? 0 : Math.max(0,l-RIGHTING.far)*ease(RIGHTING.fast));
    const next=square(compose(rotation(mul(off,Math.min(1,step/l))),cube.turn)), shift=compose(inverse(next),cube.turn);
    const part=rotation(mul(angles(shift),good));
    for (const g of Object.values(grips)) if (g) {
      g.turn=square(compose(part,g.turn)); g.into=turnVec(part,g.into);
      if (g.flipped) g.flipped=square(compose(part,g.flipped));
    }
    cube.turn=next;
  }

  function resize(palms, list, ease, rect) {
    const good=list.filter(s=>palms[s].good>.5); if (!good.length) return;
    const target=CUBE_M*good.reduce((a,s)=>a+palms[s].pxPerM,0)/good.length, short=Math.min(rect.w,rect.h);
    let size=cube.size*(target/cube.size)**ease(cube.locked?1:.3);
    if (cube.locked) size=clamp(size,cube.locked*SIZE_LIMITS[0],cube.locked*SIZE_LIMITS[1]);
    cube.size=clamp(size,short*SIZE_ON_SCREEN[0],short*SIZE_ON_SCREEN[1]);
  }
}
