// Turns per-hand 3D landmarks (MediaPipe world landmarks: x right, y down, z away) into cube moves.
// Flicks are a finger curling quickly; the return stroke (uncurling) never counts.
export const CONFIG = {
  window: 220,            // ms a flick must happen within
  flick: { index: 0.24, ring: 0.20, thumb: 0.18 },  // curl, in palm lengths
  dominance: 0.65,        // runner-up finger must score below this fraction of the winner
  cooldown: 300,          // ms
  settle: 0.08,           // curl below this re-arms flicks
  twist: 0.65,            // radians of wrist rotation
  twistHome: 0.25,
  minScore: 0.8,
};

const sub=(a,b)=>({x:a.x-b.x, y:a.y-b.y, z:a.z-b.z});
const len=v=>Math.hypot(v.x,v.y,v.z);
const dist=(a,b)=>len(sub(a,b));
const wrap=a=>Math.atan2(Math.sin(a), Math.cos(a));

export const MOVES = {
  Right: { both:'y',  index:'U',  ring:"D'", thumb:'F',  up:'R',  down:"R'" },
  Left:  { both:"y'", index:"U'", ring:'D',  thumb:"F'", up:"L'", down:'L'  },
};

export function features(lm) {
  const palm = dist(lm[0], lm[9]) || 1;
  const k = sub(lm[5], lm[17]);   // knuckle line, little finger to index
  return {
    index: dist(lm[8], lm[0])/palm,
    middle: dist(lm[12], lm[0])/palm,
    ring: dist(lm[16], lm[0])/palm,
    thumb: dist(lm[4], lm[17])/palm,
    roll: Math.atan2(-k.z, -k.y),   // 0 = knuckles stacked upright, positive = top tipped to camera
    rollValid: Math.hypot(k.y,k.z) > 0.5*len(k),
  };
}

export function createDetector(hand, config=CONFIG) {
  let hist=[], armed=true, last=-1e9, home=null, twisted=false;
  const reset = () => { hist=[]; armed=true; home=null; twisted=false; };

  return function update(lm, t, score=1) {
    if (!lm || score < config.minScore) { reset(); return null; }
    if (hist.length && t - hist.at(-1).t > 200) reset();
    const f = {...features(lm), t};
    hist.push(f);
    while (t - hist[0].t > config.window) hist.shift();

    // Wrist twist: measured from a resting angle, so coming back does not fire the reverse move.
    let dr = 0;
    if (f.rollValid) {
      if (home === null) home = f.roll;
      dr = wrap(f.roll - home);
      if (twisted) {
        if (Math.abs(dr) < config.twistHome) twisted = false;
      } else if (Math.abs(dr) > config.twist) {
        const quick = hist.some(h => Math.abs(wrap(f.roll - h.roll)) > config.twist*0.5);
        if (quick && t - last > config.cooldown) {
          twisted = true; armed = false; last = t;
          return MOVES[hand][dr < 0 ? 'up' : 'down'];
        }
        home = wrap(home + dr*0.1);   // slow drift: follow it
      } else {
        home = wrap(home + dr*0.04);
      }
    }
    if (twisted || Math.abs(dr) > config.twistHome) return null;

    const curl = n => Math.max(...hist.map(h => h[n])) - f[n];
    const c = { index:curl('index'), middle:curl('middle'), ring:curl('ring'), thumb:curl('thumb') };
    if (!armed) {
      const recent = hist.filter(h => t - h.t <= 100);
      const still = ['index','ring','thumb'].every(n => Math.max(...recent.map(h=>h[n])) - f[n] < config.settle);
      if (still && t - last > config.cooldown) { armed = true; hist = [f]; }
      return null;
    }
    // Index and middle together turn the whole cube.
    const i = c.index/config.flick.index, mi = c.middle/config.flick.index;
    if (i >= 1 && mi >= 1 && Math.min(i,mi) > Math.max(i,mi)*0.6 && c.ring < c.middle*0.75 && c.thumb < config.flick.thumb*0.6) {
      armed = false; last = t;
      return MOVES[hand].both;
    }
    const scores = ['index','ring','thumb'].map(n => [n, c[n]/config.flick[n]]).sort((a,b)=>b[1]-a[1]);
    const [[best, s], [, second]] = scores;
    if (s < 1 || second > s*config.dominance) return null;
    // Whole hand closing: the middle finger moves as much as the "flicking" one.
    if (best !== 'thumb' && c.middle > c[best]*0.8) return null;
    armed = false; last = t;
    return MOVES[hand][best];
  };
}

// Both wrists turning the same way rotate the whole cube. A wrist turn waits briefly for its partner.
const PAIRS = { "R L'":'x', "R' L":"x'" };
export function createCombiner(wait=180) {
  let held = null;
  const isWrist = m => /^[RL]/.test(m);
  return function combine(moves, t) {
    const out = [];
    for (const m of moves) {
      const pair = held && (PAIRS[held.m+' '+m] || PAIRS[m+' '+held.m]);
      if (pair) { out.push(pair); held = null; continue; }
      if (held) { out.push(held.m); held = null; }
      if (isWrist(m)) held = {m, t}; else out.push(m);
    }
    if (held && t - held.t >= wait) { out.push(held.m); held = null; }
    return out;
  };
}

// Both hands together. twisting says which wrists are mid-turn, so the cube is not dragged along.
export function createGestures(config=CONFIG) {
  const detect = {Left:createDetector('Left',config), Right:createDetector('Right',config)}, combine = createCombiner();
  return function gestures(hands, t) {
    const found = ['Left','Right'].map(s => detect[s](hands[s]?.world, t, hands[s]?.score)).filter(Boolean);
    return {moves:combine(found, t), twisting:{Left:false,Right:false}};
  };
}
