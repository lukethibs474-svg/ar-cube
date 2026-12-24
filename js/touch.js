// Turns layers by touch. The cube is held between the hands; whatever part of a hand moves against the rest takes
// the layer it is on with it, live, and the layer clicks into place when the hand stops or lets go.
//  - A whole hand swinging round its side of the cube (thumb goes up as the fingers go down) turns that side.
//  - One finger moving against its neighbours pushes the layer under its tip, in the direction it moves.
// Lengths are in cubies (a third of the cube), in the cube's own axes: +x right, +y up, +z front.
import {moveName} from './cube.js';

export const TOUCH = {
  reach: 1.7,                 // how far outside the cube's outline a fingertip still counts as touching
  grip: 2,                    // fingertips on the cube that make a grip
  off: 1.3,                   // how far a hand pulls away sideways to let go
  forget: 0.25,              // seconds; anything slower than this is drift, not a push
  swing: {start:0.5, smooth:0.035, other:0.35, depth:2.4, both:0.15, palm:0.25, still:0.35, join:1.5},  // radians; share the other hand may turn along; thumb to
                              // fingers; least share of the movement that is the thumb's or the fingers'
  push: {start:1.2, sure:2.4, lead:1.4, thumb:1.3, edge:0.6, arm:1.5, gain:1.2, alone:0.3, calm:0.3, bend:0.8, palm:0.2},
                              // cubies a fingertip moves before the layer follows; how still the rest of the hand must be;
                              // and how much shorter a finger looks once it curls
  click: 0.62,                // radians past which stopping finishes the turn
  full: 1.4,                  // radians that finish the turn at once
  still: 0.11,                // seconds without progress that count as stopping
  settle: 0.07,               // seconds the click takes
  back: 1.5,                  // seconds a finger has to come back without turning anything
  loose: {window:130, start:0.7, ratio:1.8, stop:0.25, hold:160},  // a hand moving on its own: ms, cubies
};
// Fingers to compare each fingertip with. Neighbours are left out, since they get pulled along.
const CALM = {4:[12,16,20], 8:[16,20], 12:[8,20], 16:[8,12], 20:[8,12]};
const TIPS = [4,8,12,16,20], FINGERS = [8,12,16,20], PALM = [0,5,9,13,17], SIDES = ['Left','Right'];
const other = s => s === 'Left' ? 'Right' : 'Left', clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
const mean = list => list.reduce((a,b) => a+b,0)/list.length, dot = (a,b) => a.reduce((s,v,i) => s+v*b[i],0);

export function createTouch(config = TOUCH) {
  const c = config, state = {Left:null, Right:null}, track = {Left:[], Right:[]}, loose = {Left:false, Right:false}, calm = {Left:0, Right:0};
  let layer = null, last = 0;

  // Which hand moves on its own while the other holds the cube. Run before the cube is placed.
  function holding(hands, t, rect, size) {
    const unit = (size || rect.w*0.28)/3;
    for (const s of SIDES) {
      const h = hands[s], list = track[s];
      if (!h || (list.length && t-list.at(-1).t > 200)) list.length = 0;
      if (h) list.push({t, x:mean(PALM.map(i => h.image[i].x))*rect.w/unit, y:mean(PALM.map(i => h.image[i].y))*rect.h/unit});
      while (list.length > 2 && t-list[1].t >= c.loose.window) list.shift();
    }
    if (track.Left.length < 2 || track.Right.length < 2) { loose.Left = loose.Right = false; return loose; }
    const go = Object.fromEntries(SIDES.map(s => [s, [track[s].at(-1).x-track[s][0].x, track[s].at(-1).y-track[s][0].y]]));
    const apart = Math.hypot(go.Left[0]-go.Right[0], go.Left[1]-go.Right[1]);
    for (const s of SIDES) {
      if (loose[s]) {
        if (apart > c.loose.stop) calm[s] = t;
        if (t-calm[s] > c.loose.hold) loose[s] = false;
      } else if (!loose[other(s)] && apart > c.loose.start && Math.hypot(...go[s]) > Math.hypot(...go[other(s)])*c.loose.ratio) { loose[s] = true; calm[s] = t; }
    }
    return loose;
  }

  // Read a hand against the cube: its swing about the left-right axis, and each finger's movement against the others.
  function look(hand, side, t, dt, rect, pose, was) {
    const unit = pose.size/3, axes = [pose.across, pose.up, pose.front];
    const flat = p => [(rect.x+p.x*rect.w-pose.x)/unit, (pose.y-rect.y-p.y*rect.h)/unit];   // picture, from the cube's centre
    const tips = Object.fromEntries(TIPS.map(i => [i, flat(hand.image[i])]));
    const palm = [0,1].map(k => mean(PALM.map(i => flat(hand.image[i])[k])));
    // The middle two of the four fingertips, so that one finger curling does not look like a swing.
    const level = FINGERS.map(i => tips[i][1]).sort((a,b) => a-b), mid = (level[1]+level[2])/2, raw = Math.atan2(tips[4][1]-mid, c.swing.depth);
    const k = 1-Math.exp(-dt/c.swing.smooth), drift = 1-Math.exp(-dt/c.forget);
    const h = {t, tips, unit, swing:was ? was.swing+(raw-was.swing)*k : raw, fingers:{}};
    h.roll0 = was ? was.roll0+(h.swing-was.roll0)*drift : h.swing;
    h.swing0 = was?.gripping ? was.swing0+(h.swing-was.swing0)*(layer ? 0 : drift) : h.swing;
    h.ends = [tips[4][1], mid]; h.ends0 = was?.gripping ? was.ends0.map((v,n) => v+(h.ends[n]-v)*(layer ? 0 : drift)) : h.ends;
    const [up,down] = h.ends.map((v,n) => Math.abs(v-h.ends0[n])); h.both = Math.min(up,down) > (up+down)*c.swing.both;
    // A hand holds its side of the cube when most of its fingertips are on or right beside it.
    h.on = Object.fromEntries(TIPS.map(i => [i, tips[i].every(v => Math.abs(v) < 1.5+c.reach)]));
    // Pulling the hand off sideways is letting go: then it can swing back for a new grip without turning anything.
    const out = mean(TIPS.map(i => tips[i][0]))*(side === 'Right' ? 1 : -1);
    h.out = was ? was.out+(out-was.out)*(1-Math.exp(-dt/(out < was.out ? 0.15 : 1.5))) : out;
    h.gripping = TIPS.filter(i => h.on[i]).length >= c.grip && out-h.out < (was && !was.gripping ? c.off/2 : c.off);
    // How much the palm's outline has changed: a palm that rolls or tilts takes its fingers along.
    h.palm = PALM.map(i => { const p = flat(hand.image[i]); return [p[0]-palm[0], p[1]-palm[1]]; });
    h.palm0 = was ? h.palm.map((p,n) => p.map((v,k) => was.palm0[n][k]+(v-was.palm0[n][k])*(layer ? 0 : drift))) : h.palm;
    h.flex = Math.sqrt(mean(h.palm.map((p,n) => (p[0]-h.palm0[n][0])**2+(p[1]-h.palm0[n][1])**2)));
    for (const i of TIPS) {
      const rel = [0,1].map(k => tips[i][k]-palm[k]);
      h.fingers[i] = {rel};
    }
    for (const i of TIPS) {
      const f = h.fingers[i], rest = CALM[i], p = was?.fingers[i];
      // Movement shared with the neighbouring fingers is the hand opening, closing or turning, not a push.
      f.go = [0,1].map(k => f.rel[k]-mean(rest.map(j => h.fingers[j].rel[k])));
      f.from = p ? p.from.map((v,k) => v+(f.go[k]-v)*(layer ? 0 : drift)) : f.go;
      f.spent = p?.spent;
      if (f.spent && (t > f.spent.until || Math.hypot(f.go[0]-f.spent.rest[0], f.go[1]-f.spent.rest[1]) < 0.6)) { f.spent = null; f.from = f.go; }
      f.shift = [f.go[0]-f.from[0], f.go[1]-f.from[1]];
      f.rel0 = p ? p.rel0.map((v,k) => v+(f.rel[k]-v)*(layer ? 0 : drift)) : f.rel;
      // How far the tip is from its knuckle: it shrinks when the finger curls.
      f.long = Math.hypot(...[0,1].map(k => tips[i][k]-flat(hand.image[i-3])[k]));
      f.long0 = p ? p.long0+(f.long-p.long0)*(layer ? 0 : drift) : f.long;
      f.home = p ? p.home.map((v,k) => v+(tips[i][k]-v)*(layer ? 0 : drift)) : tips[i];
      f.own = [f.rel[0]-f.rel0[0], f.rel[1]-f.rel0[1]];
      // Thumbs are on the near side of the cube and fingers on the far side; the picture cannot show how deep.
      const at = [clamp(tips[i][0],-1.5,1.5), clamp(tips[i][1],-1.5,1.5), i === 4 ? 1.5 : -1.5];
      f.at = axes.map(a => dot(a,at)); f.push = axes.map(a => a[0]*f.shift[0]+a[1]*f.shift[1]);
      f.edge = i === 4 && tips[4][0]*(side === 'Right' ? 1 : -1) > 0.4;
    }
    return h;
  }

  // The layer a finger pushes, or null: about the axis its movement goes round best.
  function pushed(h, tip, side) {
    const f = h.fingers[tip], mine = Math.hypot(...f.shift);
    // The rest of the hand has to hold still meanwhile, or this is a hand moving, not a finger pushing.
    if ((tip !== 4 && Math.abs(h.swing-h.swing0) > c.push.calm) || h.flex > mine*c.push.palm) return null;
    if (CALM[tip].some(i => Math.hypot(...h.fingers[i].own) > mine*c.push.alone)) return null;
    // A finger that curls or drops pulls its layer toward the palm, though in the picture its tip mostly drops.
    const pull = f.long0-f.long > c.push.bend || (f.shift[1] < 0 && -f.shift[1] > Math.abs(f.shift[0])*0.7);
    if (tip !== 4 && pull)
      return mine < c.push.start*0.8 ? null : {axis:1, slice:f.home[1] >= 0 ? 1 : -1, much:mine, dir:side === 'Right' ? -1 : 1};
    const need = tip === 4 ? c.push.thumb : 1, [x,y,z] = f.at, [dx,dy,dz] = f.push;
    const round = [y*dz-z*dy, z*dx-x*dz, x*dy-y*dx].map(v => v/c.push.arm);
    // A thumb on its own side pushing up or down turns the front; the sides are turned by the whole hand.
    if (!f.edge) round[2] *= 0.4; else if (Math.abs(f.shift[1]) > Math.abs(f.shift[0])) return mine < c.push.start*c.push.edge ? null : {axis:2, slice:1, much:mine, dir:Math.sign(f.shift[1])*(side === 'Right' ? 1 : -1)};
    const order = [0,1,2].sort((a,b) => Math.abs(round[b])-Math.abs(round[a])), a = order[0], much = Math.abs(round[a])/need;
    if (much < c.push.start || (much < c.push.sure && much < Math.abs(round[order[1]])/need*c.push.lead)) return null;
    // A finger pushing up from behind turns the middle, or its own side; never the far side.
    if (tip !== 4 && a === 0 && Math.round(f.at[0])*(side === 'Right' ? 1 : -1) < 0) return null;
    return {axis:a, slice:a === 0 ? clamp(Math.round(f.at[a]),-1,1) : Math.sign(f.at[a]) || 1, much, dir:Math.sign(round[a])};
  }
  // The layer goes round as far as the finger has gone the way it set out.
  const followed = f => layer.dir*(f.shift[0]*layer.way[0]+f.shift[1]*layer.way[1])/c.push.gain;

  function begin(t) {
    // A swinging hand: the other one must not be turning the same way, or the whole cube is being rolled.
    const swung = s => state[s] ? state[s].swing-state[s].swing0 : 0;
    const best = SIDES.filter(s => state[s]?.gripping).sort((a,b) => Math.abs(swung(b))-Math.abs(swung(a)))[0];
    if (best && Math.abs(swung(best)) > c.swing.start && (state[best].both || state[best].flex > c.swing.palm)) {
      const mine = swung(best), o = state[other(best)], theirs = o ? o.swing-o.roll0 : 0;
      if (o && o.flex > Math.max(c.swing.still, state[best].flex*c.swing.join)) return null;
      if (theirs*mine <= 0 || Math.abs(theirs) < Math.abs(mine)*c.swing.other)
        return {kind:'swing', side:best, axis:0, slice:best === 'Right' ? 1 : -1, from:state[best].swing0};
      return null;
    }
    let found = null;
    for (const s of SIDES) if (state[s]?.gripping && !loose[s]) for (const i of TIPS) {
      const f = state[s].fingers[i]; if (!state[s].on[i] || f.spent) continue;
      const p = pushed(state[s],i,s); if (p && (!found || p.much > found.much)) found = {kind:'push', side:s, tip:i, ...p, way:f.shift.map(v => v/Math.hypot(...f.shift))};
    }
    return found;
  }

  function finish(t) {
    const quarters = Math.min(2, Math.floor((Math.abs(layer.angle)+Math.PI/2-c.click)/(Math.PI/2)));
    layer.go = layer.angle; layer.to = Math.sign(layer.angle)*quarters*Math.PI/2; layer.left = t; layer.live = false;
    const h = state[layer.side], f = h?.fingers[layer.tip];
    if (f) f.spent = {rest:f.from, until:t+c.back*1000};
    for (const s of SIDES) if (state[s]) { state[s].swing0 = state[s].swing; state[s].palm0 = state[s].palm; state[s].ends0 = state[s].ends; for (const i of TIPS) { const g = state[s].fingers[i]; g.rel0 = g.rel; g.long0 = g.long; g.home = state[s].tips[i]; if (g !== f) g.from = g.go; } }
  }

  // Returns the layer being turned right now, and the turns that have just clicked into place.
  function step(hands, t, rect, pose) {
    const dt = clamp((t-last)/1000,0.001,0.1); last = t;
    const moves = [];
    for (const s of SIDES) {
      const was = state[s] && t-state[s].t < 220 ? state[s] : null;
      state[s] = hands[s] ? look(hands[s], s, t, dt, rect, pose, was) : was;
    }
    // A swing that builds up while a finger seemed to push was the real movement all along.
    if (layer?.live && layer.kind === 'push' && t-layer.since < 250) {
      const b = begin(t); if (b?.kind === 'swing') layer = null;
    }
    if (!layer) {
      const b = begin(t);
      if (b) layer = {...b, since:t, live:true, angle:0, best:0, sign:0, moved:t};
    }
    if (layer?.live) {
      const h = state[layer.side], fresh = h?.t === t; let goal = null;
      if (fresh && h.gripping) goal = layer.kind === 'swing' ? layer.from-h.swing
        : followed(h.fingers[layer.tip]);
      if (goal !== null) {
        layer.angle += (clamp(goal,-3.3,3.3)-layer.angle)*(1-Math.exp(-dt/0.03));
        layer.sign ||= Math.sign(goal);
        if (layer.angle*layer.sign > layer.best+0.06) { layer.best = layer.angle*layer.sign; layer.moved = t; }
      }
      const back = layer.best-layer.angle*layer.sign > 0.3;
      if (back) layer.angle = layer.best*layer.sign;
      if (back || layer.best > c.full || t-layer.moved > c.still*1000) finish(t);
    }
    if (layer && !layer.live) {
      const u = clamp((t-layer.left)/(c.settle*1000),0,1);
      layer.angle = layer.go+(layer.to-layer.go)*u;
      if (u === 1) {
        for (let i=Math.round(Math.abs(layer.to)/(Math.PI/2)); i>0; i--) moves.push(moveName(layer.axis, layer.slice, Math.sign(layer.to)));
        layer = null;
      }
    }
    const touching = [], fingers = [];
    for (const s of SIDES) {
      const h = state[s]; if (!h || h.t !== t) continue;
      for (const i of TIPS) {
        const joints = [i-2,i-1,i].map(j => ({x:rect.x+hands[s].image[j].x*rect.w, y:rect.y+hands[s].image[j].y*rect.h}));
        fingers.push({thumb:i === 4, joints});
        if (h.tips[i].every(v => Math.abs(v) < 1.9)) touching.push({side:s, tip:i, x:joints[2].x, y:joints[2].y});
      }
    }
    return {moves, touching, fingers, layer:layer && {axis:layer.axis, slice:layer.slice, angle:layer.angle, side:layer.side}};
  }
  return {holding, step, forget() { state.Left = state.Right = null; }};
}
