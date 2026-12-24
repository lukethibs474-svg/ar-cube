// Turns the two tracked hands into cube moves.
// Flick: one finger curls quickly while the others stay behind. Uncurling never counts.
// Wrist: the palm pitches up or down quickly, compared with the other hand, so moving the whole cube never counts.
// Whenever it is unclear which move was meant, nothing is fired: a missed turn is easier to fix than a wrong one.
export const CONFIG = {
  gap: 160,               // ms a hand may vanish without losing its history
  jump: { base: 0.4, rate: 16, frames: 3 },    // palm swings beyond base + rate*seconds are tracking errors, for a few frames
  score: { good: 0.85, slope: 2.2, max: 1.8 }, // thresholds grow by slope for each point of score below good
  flick: {
    window: 260,          // ms a stroke may take
    full: { index: 1.02, middle: 1.02, ring: 1.02, pinky: 1.02, thumb: 0.29, thumbBend: 0.58 }, // size of a full stroke (radians; thumb in palm lengths)
    need: 0.42,           // share of a full stroke that counts
    clear: 0.35,          // fire at once if the runner-up is below this share of the winner...
    unclear: 0.6,         // ...or at the end of the stroke if it is below this one
    pairOthers: 0.7,      // ...while the others stay below this share
    shake: 2.5,           // times the usual frame-to-frame trembling
    beyond: 0.4,          // share of the stroke that must lie past the usual finger position
    pair: 0.7,            // index and middle this alike turn the whole cube
    cooldown: 200, still: 450,   // ms
  },
  wrist: {
    window: 330,          // ms
    need: 0.7, both: 0.85, // radians: one wrist, both together
    lag: 80, memory: 500, // ms the other hand may be out of view at the end and at the start of a turn
    agree: 0.5,           // share of the turn that must be visible in the picture
    follow: 0.4,          // a face turn: the other wrist did less than this share of it
    together: 0.6,        // a cube turn: the other wrist did more than this share of it
    start: 0.35,          // radians; from here on it may be a turn, so flicks wait and the cube is held
    home: 0.3, back: 0.35, hold: 1200,  // the turn is over this close to its start, or after hold ms
    still: 0.25, steady: 250, forget: 1500, undo: 700,   // a wrist moving less than still in steady ms is resting
  },
};

export const MOVES = {
  Right: { both:'y',  index:'U',  ring:"D'", thumb:'F',  up:'R',  down:"R'" },
  Left:  { both:"y'", index:"U'", ring:'D',  thumb:"F'", up:"L'", down:'L'  },
};

const sub = (a,b) => ({x:a.x-b.x, y:a.y-b.y, z:a.z-b.z});
const dot = (a,b) => a.x*b.x + a.y*b.y + a.z*b.z;
const len = v => Math.hypot(v.x, v.y, v.z);
const angle = (a,b) => Math.acos(Math.max(-1, Math.min(1, dot(a,b)/(len(a)*len(b) || 1))));
const median = a => a.sort((x,y) => x-y)[a.length>>1] ?? 0;
const KNUCKLES = { index:5, middle:9, ring:13, pinky:17 };
const FINGERS = Object.keys(KNUCKLES);

// How much higher the knuckles sit than the wrist, and the index knuckle than the little finger's.
const rises = p => [p[9].y-p[0].y, p[5].y-p[17].y];
const spread = p => { const m = p.reduce((a,q) => a+q.y, 0)/p.length; return Math.sqrt(p.reduce((a,q) => a+(q.y-m)**2, 0)/p.length); };

// Everything the gestures look at. Curls grow as a finger flicks and are angles where possible,
// because the tracker's idea of the hand's size and depth is much shakier than its idea of the pose.
function measure(lm, size) {
  const palm = len(sub(lm[9], lm[0])) || 0.09, reach = -len(sub(lm[4], lm[17]));
  const curl = { thumbFixed: reach/(size || palm), thumbNow: reach/palm, thumbBend: angle(sub(lm[2],lm[17]), sub(lm[4],lm[2])) };
  for (const n of FINGERS) { const k = lm[KNUCKLES[n]]; curl[n] = angle(sub(k,lm[0]), sub(lm[KNUCKLES[n]+3],k)); }
  const mid = {x:0, y:0, z:0};
  for (const n of FINGERS) for (const c of 'xyz') mid[c] += lm[KNUCKLES[n]][c]/4;
  return {palm, curl, dir: sub(mid, lm[0]), across: sub(lm[5], lm[17]), rise: rises(lm), spread: spread(lm)};
}

// How far the palm pitched from a to b, in radians. Negative = fingers going up. Swings to the side don't count.
function pitch(a, b) {
  const axis = {x:a.y*b.z-a.z*b.y, y:a.z*b.x-a.x*b.z, z:a.x*b.y-a.y*b.x};
  const along = axis.x/(len(axis) || 1);
  return angle(a,b)*Math.max(-1, Math.min(1, along*1.4));   // forgiving up to 45 degrees off, the cube is rarely square-on
}

// One hand's recent past, without implausible frames.
function createHand(config) {
  const hand = {frames:[], size:0, zoom:0, from:-1e9};
  let odd = 0;
  hand.restart = t => { hand.from = t; };                // forget movements before t
  // Returns true when the frame can be used.
  hand.add = (h, t) => {
    if (!h?.world) return false;
    const f = {t, score:h.score ?? 1, ...measure(h.world, hand.size), image:h.image && rises(h.image)}, last = hand.frames.at(-1);
    const gap = t - (last?.t ?? -1e9);
    if (gap > config.gap && gap - odd*50 > config.gap) hand.frames = [];
    else if (angle(f.dir, last.dir) > config.jump.base + config.jump.rate*gap/1000) {
      if (++odd <= config.jump.frames) return false;
      hand.frames = [];                               // it stays there, so it is real after all
    }
    odd = 0;
    hand.size = hand.size ? hand.size + (f.palm-hand.size)*Math.min(1, Math.min(gap,50)/2000) : f.palm;
    if (f.image) { const k = spread(h.image)/(f.spread || 1); hand.zoom = hand.zoom ? hand.zoom + (k-hand.zoom)*0.05 : k; }
    hand.frames.push(f);
    while (t - hand.frames[0].t > 1200) hand.frames.shift();
    return true;
  };
  hand.since = (t, ms) => hand.frames.filter(f => t - f.t <= ms && f.t >= hand.from);
  // Second opinions on a pitch from a to b: the knuckle line turned the same way, and the picture shows it too.
  // The 3D guess alone wobbles a lot when tracking is weak.
  hand.confirmed = (a, b) => {
    const turn = pitch(a.dir, b.dir);
    if (pitch(a.across, b.across)*Math.sign(turn) < config.wrist.agree*Math.abs(turn)) return false;
    if (!a.image || !b.image) return true;
    const w = [0,1].map(i => b.rise[i]-a.rise[i]), p = [0,1].map(i => (b.image[i]-a.image[i])/hand.zoom);
    return w[0]*p[0] + w[1]*p[1] > config.wrist.agree*(w[0]**2 + w[1]**2);
  };
  // Weak tracking needs bigger movements.
  hand.strict = t => {
    const f = hand.since(t, 200), s = f.reduce((a,x) => a+x.score, 0)/(f.length || 1), c = config.score;
    return Math.max(1, Math.min(c.max, 1 + (c.good-s)*c.slope));
  };
  return hand;
}

// Finds single-finger strokes. Returns 'index', 'ring', 'thumb', 'both' or null.
function createFlicks(hand, config) {
  const c = config.flick;
  let fired = null;                                    // {t, name, top, size} until that finger is back
  function strokes(t) {
    const past = hand.since(t, c.window), [a, b] = past.slice(-2), out = {};
    if (!b) return null;
    // The smaller of the last two frames, so one bad frame can't make a stroke. It has to go beyond where the finger
    // usually is (or it just comes back from being lifted) and stand out from the trembling.
    const s = k => {
      const all = hand.frames.map(f => f.curl[k]), end = Math.min(a.curl[k], b.curl[k]);
      const shake = median(all.slice(2).map((v,i) => Math.abs(v - 2*all[i+1] + all[i])));
      const size = end - Math.min(...past.map(f => f.curl[k])), beyond = end - median([...all]);
      return size < c.shake*shake || beyond < c.beyond*size ? 0 : size;
    };
    for (const n of FINGERS) out[n] = s(n)/c.full[n];
    out.thumb = Math.min(s('thumbFixed')/c.full.thumb, s('thumbNow')/c.full.thumb, s('thumbBend')/c.full.thumbBend);
    out.rising = n => { const k = n === 'thumb' ? 'thumbNow' : n; return (b.curl[k]-a.curl[k])/c.full[n] > 0.03; };
    return out;
  }
  return function update(t, blocked) {
    const now = hand.frames.at(-1).curl;
    if (fired) {
      const v = now[fired.key];
      fired.top = Math.max(fired.top, v);
      const back = fired.top - v > fired.size*0.5, settled = t - fired.t > c.still;
      if ((back || settled) && t - fired.t > c.cooldown) { fired = null; hand.restart(t); }
      return null;
    }
    if (blocked) return null;
    const s = strokes(t);
    if (!s) return null;
    const need = c.need*hand.strict(t), fire = (name, finger) => {
      const key = finger === 'thumb' ? 'thumbNow' : finger;
      fired = {t, key, top:now[key], size:s[finger]*c.full[finger]};
      return name;
    };
    const [best, second] = ['index','middle','ring','thumb'].sort((a,b) => s[b]-s[a]);
    if (s[best] < need) return null;
    const done = !s.rising(best), limit = done ? c.unclear : c.clear;
    if (best === 'ring' && s.pinky > s.ring*1.5) return null;   // the little finger moved, not the ring finger
    if (best !== 'middle' && s[second] < s[best]*limit) return fire(best, best);
    const pair = Math.min(s.index, s.middle), rest = Math.max(s.ring, s.thumb);
    if (done && pair >= need && pair > c.pair*Math.max(s.index, s.middle) && rest < pair*c.pairOthers) return fire('both', 'index');
    return null;
  };
}

// Both hands together. twisting says which wrists are mid-turn, so the cube is not dragged along.
export function createGestures(config=CONFIG) {
  const w = config.wrist, SIDES = ['Left','Right'];
  const hands = {}, flicks = {}, wrist = {};
  for (const s of SIDES) {
    hands[s] = createHand(config); flicks[s] = createFlicks(hands[s], config);
    wrist[s] = {turned:null, rest:{}};               // turned: {t, home} from a turn until the wrist is back
  }

  const other = side => hands[side === 'Left' ? 'Right' : 'Left'];
  // How far the other wrist pitched between two moments, or null if it was not in view.
  function meanwhile(side, from, to) {
    const at = time => other(side).frames.findLast(f => f.t <= time+w.lag), a = at(from), b = at(to);
    return a && b && a !== b && from - a.t < w.memory && to - b.t < w.lag ? pitch(a.dir, b.dir) : null;
  }
  // Pitch of this wrist from an earlier {t, dir} to frame f, not counting what the whole cube did.
  const ownPitch = (side, was, f) => pitch(was.dir, f.dir) - (meanwhile(side, was.t, f.t) ?? 0);

  // The largest recent pitch of this wrist, and what the other one did meanwhile (null if unseen).
  function swing(side, t) {
    const past = hands[side].since(t, w.window), [a, b] = past.slice(-2);
    if (!b) return null;
    let best = null;
    for (const f of past.slice(0,-1)) {
      const p = pitch(f.dir, a.dir), q = pitch(f.dir, b.dir), size = p*q > 0 ? Math.min(Math.abs(p),Math.abs(q)) : 0;
      if (!best || size > best.size) best = {size, sign:Math.sign(q), from:f, rising:Math.abs(q) - Math.abs(p) > 0.02};
    }
    best.other = meanwhile(side, best.from.t, t);
    if (best.other !== null) best.other *= best.sign;
    return best;
  }

  // Remember where the wrist rests, so that coming back from a turn we missed is not taken for the opposite turn.
  // Kept twice: in space, and relative to the other hand.
  const PITCH = { space:(side, was, f) => pitch(was.dir, f.dir), own:ownPitch };
  const moved = (kind, side, was, f) => Math.abs(PITCH[kind](side, was, f));
  function updateRest(side, t) {
    const now = hands[side].frames.at(-1);
    for (const kind in PITCH) {
      const rest = wrist[side].rest[kind], known = rest && t - rest.t < w.forget;
      const ms = !known ? w.steady : moved(kind, side, rest, now) < w.start ? w.steady/2 : w.steady*2.5;
      const past = hands[side].since(t, ms);
      if (t - past[0].t > ms*0.8 && past.every(f => moved(kind, side, f, now) < w.still)) wrist[side].rest[kind] = now;
    }
  }
  function fromRest(side, a, kind) {
    const rest = wrist[side].rest[kind];
    if (!rest || moved(kind, side, rest, a.from) > Math.max(w.start, a.size*0.4)) return false;
    // A swing the other way just before means this is the way back.
    return !hands[side].since(a.from.t, w.undo).some(f => f.t < a.from.t && -a.sign*PITCH[kind](side, f, a.from) > a.size*0.5);
  }

  return function gestures(input, t) {
    const moves = [], twisting = {}, swings = {}, fresh = {};
    for (const s of SIDES) {
      const r = wrist[s];
      fresh[s] = hands[s].add(input[s], t);
      if (r.turned && t - r.turned.t > w.hold) { r.turned = null; r.rest = {}; hands[s].restart(t); }
      if (!fresh[s]) continue;
      if (r.turned) {
        const now = hands[s].frames.at(-1), {home, both} = r.turned;
        const left = moved(both ? 'space' : 'own', s, home, now);
        r.turned.top = Math.max(r.turned.top, left);
        if (left < w.home || left < r.turned.top*w.back) {
          r.turned = null; r.rest = left < w.home ? {space:now, own:now} : {}; hands[s].restart(t);
        }
        continue;
      }
      updateRest(s, t);
      swings[s] = swing(s, t);
    }
    const turn = (...sides) => { for (const s of sides) wrist[s].turned = {t, home:swings[s]?.from ?? hands[s].frames.at(-1), top:0, both:sides.length > 1}; };
    for (const s of SIDES) {
      const a = swings[s], o = s === 'Left' ? 'Right' : 'Left';
      // With the other hand out of view a face turn (R) and a cube turn (x) look the same, so neither is fired.
      if (!a || a.other === null || wrist[s].turned || a.rising) continue;
      const both = a.other > a.size*w.together;
      if (!fromRest(s, a, both ? 'space' : 'own') || !hands[s].confirmed(a.from, hands[s].frames.at(-1))) continue;
      // Without a picture to confirm it, a weakly tracked wrist has to turn further still.
      const strict = Math.max(...(both ? SIDES : [s]).map(x => hands[x].strict(t)**(hands[x].zoom ? 1 : 2))), own = a.size - a.other;
      if (both) {
        if (Math.min(a.size, a.other) > w.both*strict) { moves.push(a.sign < 0 ? 'x' : "x'"); turn(s, o); }
      } else if (Math.abs(a.other) < a.size*w.follow && Math.min(a.size, own) > w.need*strict) {
        moves.push(MOVES[s][a.sign < 0 ? 'up' : 'down']); turn(s);
      }
    }
    for (const s of SIDES) {
      const a = swings[s], starting = !!a && a.size - Math.max(0, a.other ?? 0) > w.start;
      twisting[s] = !!wrist[s].turned || (starting && a.other !== null);
      if (!fresh[s]) continue;
      const m = flicks[s](t, twisting[s] || starting || a?.size > w.need);
      if (m) moves.push(MOVES[s][m]);
    }
    return {moves, twisting};
  };
}
