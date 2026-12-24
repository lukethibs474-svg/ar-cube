// A low bar for spotting a palm, with the landmark model deciding whether it really is a hand. On video of real
// hands this found both four times as often as 0.4 throughout, without more false hands.
const CONFIDENCE = {find:0.1, keep:0.3};

const url = p => new URL(p, import.meta.url).href;

export async function createTracker() {
  const {FilesetResolver, HandLandmarker} = await import('../vendor/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(url('../vendor/wasm'));
  const make = delegate => HandLandmarker.createFromOptions(files, {
    baseOptions: {modelAssetPath: url('../vendor/hand_landmarker.task'), delegate},
    runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: CONFIDENCE.find, minHandPresenceConfidence: CONFIDENCE.keep, minTrackingConfidence: CONFIDENCE.keep,
  });
  try { return await make('GPU'); } catch { return await make('CPU'); }
}

// Which detection is the user's left hand and which the right. Seen through the back camera, the left
// hand is on the left of the picture. MediaPipe's own labels assume a mirrored selfie and are ignored.
// Distances are in palm lengths (wrist to middle knuckle), as seen in the picture.
const PALM = 0.09;            // metres
const KNUCKLES = [5,9,13,17];
const APART = 1.3;            // usual distance between two hands holding a cube
const MEMORY = 3000;          // ms a lost hand's place is remembered
const SETTLE = 800;           // ms over which that memory gives way to "beside the visible hand"
const LIVE = 150;             // ms since last seen for a hand to count as still there
const COAST = 100;            // ms a hand is assumed to keep its speed
const COPY = 0.45;            // two detections closer than this, landmark by landmark, are the same hand
const STEP = 0.35;            // furthest a hand strays from its predicted place while in view
const COPY_PATIENCE = 300;    // ms after which an overlapping second detection is believed anyway
const LOOKS = 1;              // weight of how a hand looks against where it is
const PROOF = {pair:250, single:500};  // ms of clear contrary evidence before labels are swapped...
const TRUST = 4;              // ...and how many times longer once the labels have proved right

const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi, v));
const mean = (pts,ids,k) => ids.reduce((s,i) => s+pts[i][k], 0)/ids.length;
const sign = side => side === 'Left' ? 1 : -1;
const other = side => side === 'Left' ? 'Right' : 'Left';

function spread(pts) {
  const all = pts.map((_,i) => i), x = mean(pts,all,'x'), y = mean(pts,all,'y');
  return Math.sqrt(pts.reduce((s,p) => s + (p.x-x)**2 + (p.y-y)**2, 0)/pts.length);
}

// +1 looks like a left hand, -1 like a right hand.
// Forearms come in from the sides, so a left hand points right; this held in every frame of a real recording.
// The side the fingers curl to says the same, but MediaPipe often gets the depth inside out, so it counts less.
export function looksLeft(world) {
  const v = (a,b) => ['x','y','z'].map(k => world[a][k]-world[b][k]);
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const a = v(5,0), b = v(17,0), palm = Math.hypot(...v(9,0)) || 1;
  const n = [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]], l = Math.hypot(...n) || 1;
  const curl = [8,12,16,20].reduce((s,i) => s + dot(n, v(i,i-3)), 0)/(4*l*palm);
  const point = (mean(world,KNUCKLES,'x') - world[0].x)/palm;
  return 0.65*Math.tanh(3*point) - 0.35*Math.tanh(3*curl);
}

// For a frame or a few the tracker may see a hand upside down or with its fingers mixed up. A real hand cannot change
// shape that fast, so such a frame is replaced by the last good shape at the new place, unless the new one lasts.
export const GLITCH = {change:0.45, rate:3, last:60};   // share of the hand's size, more per second gone by, ms
export function createDoubter(config=GLITCH) {
  let good = null, odd = null;
  const shape = h => {
    const x = mean(h.image,KNUCKLES,'x'), y = mean(h.image,KNUCKLES,'y');
    return {x, y, size:spread(h.image) || 1, points:h.image.map(p => [p.x-x, p.y-y])};
  };
  const differ = (a,b) => Math.sqrt(a.points.reduce((s,p,i) => s+(p[0]-b.points[i][0])**2+(p[1]-b.points[i][1])**2,0)/21)/Math.max(a.size,b.size);
  return (hand, t) => {
    if (!hand) return null;
    const now = shape(hand);
    if (good && t-good.t < 300 && differ(now,good.shape) > config.change+config.rate*Math.max(0,t-good.t-34)/1000) {
      odd ||= {since:t};
      if (t-odd.since < config.last) {
        const dx = now.x-good.shape.x, dy = now.y-good.shape.y;
        return {...good.hand, image:good.hand.image.map(p => ({x:p.x+dx, y:p.y+dy, z:p.z}))};
      }
    }
    odd = null; good = {hand, shape:now, t};
    return hand;
  };
}

export function createAssigner() {
  const believe = {Left:createDoubter(), Right:createDoubter()};
  let track = {Left:null, Right:null};   // {x, y, vx, vy, size, t} where each hand was last seen
  let doubt = 0;                         // evidence that the labels are swapped: 1 swaps them, negative is trust
  let last = 0, copySince = null;

  // Where a hand should be now: its own track, or beside the other hand, or on its half of the picture.
  function expect(side, t, size) {
    const own = track[side], mate = track[other(side)];
    if (own) {
      const age = t-own.t, dt = Math.min(age, COAST);
      return {x:own.x+own.vx*dt, y:own.y+own.vy*dt, sure:0.25+Math.min(age,1500)/2000};
    }
    if (mate) return {x:mate.x - sign(side)*APART*size, y:mate.y, sure:1};
    return {x:0.5 - sign(side)*0.2, y:null, sure:1};
  }

  const gap = (a, b, size) => Math.hypot(a.x-b.x, b.y === null ? 0 : a.y-b.y)/size;
  const cost = (hand, side, t) => {
    const e = expect(side, t, hand.size), d = gap(hand, e, hand.size)/e.sure;
    return Math.min(d*d/2, 8) + Math.log(e.sure) - LOOKS*sign(side)*hand.left;
  };

  // A false second copy of one hand: keep both only if two hands were already in just these places.
  function dropCopy(hands, t) {
    const [a,b] = hands, size = (a.size+b.size)/2;
    const between = a.image.reduce((s,p,i) => s + Math.hypot(p.x-b.image[i].x, p.y-b.image[i].y), 0)/21/size;
    if (between > COPY || a.left*b.left < 0 && Math.abs(a.left-b.left) > 0.6) { copySince = null; return hands; }
    const off = (h,s) => track[s] && t-track[s].t < LIVE ? gap(h, expect(s,t), size) : Infinity;
    const worst = Math.min(Math.max(off(a,'Left'), off(b,'Right')), Math.max(off(b,'Left'), off(a,'Right')));
    if (worst < STEP) return hands;
    copySince ??= t;
    if (t-copySince > COPY_PATIENCE) return hands;
    const fit = h => Math.min(...['Left','Right'].filter(s => track[s]).map(s => gap(h, expect(s,t), size)), 3) - h.score;
    return [fit(a) <= fit(b) ? a : b];
  }

  function follow(side, hand, t) {
    const old = track[side], dt = old ? t-old.t : 0;
    const now = {x:hand.x, y:hand.y, vx:0, vy:0, size:hand.size, t};
    if (dt > 0 && dt < LIVE) for (const k of ['x','y']) now['v'+k] = (old['v'+k] + (hand[k]-old[k])/dt)/2;
    track[side] = now;
    return dt < LIVE && old ? {x:now.x-old.x, y:now.y-old.y} : {x:0, y:0};
  }

  return function assign(result, t) {
    for (const s of ['Left','Right']) if (track[s] && t-track[s].t > MEMORY) track[s] = null;
    doubt *= Math.exp(-Math.max(0, Math.min(...Object.values(track).map(h => h ? t-h.t : 1e9)) - LIVE)/2000);
    const dt = clamp(t-last, 0, 100); last = t;

    // The tracker now and then returns results with holes in them. One bad number would stay in the cube for good.
    let hands = (result?.landmarks || []).flatMap((image,i) => {
      const world = result.worldLandmarks?.[i];
      if (image?.length !== 21 || world?.length !== 21) return [];
      return {image, world, score:result.handedness?.[i]?.[0]?.score ?? 0, left:looksLeft(world),
        x:mean(image,KNUCKLES,'x'), y:mean(image,KNUCKLES,'y'), size:PALM*spread(image)/(spread(world)||1) || 0.1};
    });
    hands = hands.filter(h => Number.isFinite(h.x+h.y+h.left+h.size) && spread(h.world) > 0.01 && spread(h.image) > 0.001);
    if (hands.length === 2) hands = dropCopy(hands, t); else copySince = null;

    const found = {Left:null, Right:null};
    if (hands.length === 2) {
      const [a,b] = hands, straight = cost(a,'Left',t)+cost(b,'Right',t), crossed = cost(b,'Left',t)+cost(a,'Right',t);
      [found.Left, found.Right] = straight <= crossed ? [a,b] : [b,a];
    } else if (hands.length === 1) {
      found[cost(hands[0],'Left',t) <= cost(hands[0],'Right',t) ? 'Left' : 'Right'] = hands[0];
    }

    // Weigh up whether the labels are the wrong way round, and swap them if it stays clear for a while.
    const {Left:L, Right:R} = found;
    if (L && R) {
      const order = clamp((R.x-L.x)/(L.size+R.size)*4, -1, 1);
      doubt -= dt/PROOF.pair*clamp(order + 0.25*(L.left-R.left), -1, 1);
    } else if (L || R) doubt = Math.max(doubt - dt/PROOF.single*(L ? L.left : -R.left), Math.min(doubt, -1));
    doubt = Math.max(doubt, -TRUST);
    if (doubt >= 1) {
      doubt = 0;
      [found.Left, found.Right] = [found.Right, found.Left];
      [track.Left, track.Right] = [track.Right, track.Left];
    }

    for (const s of ['Left','Right']) {
      if (!found[s]) continue;
      const moved = follow(s, found[s], t), mate = track[other(s)];
      if (!mate || found[other(s)]) continue;
      // A hidden hand moves with the cube, and drifts to its usual place as the memory gets old.
      const k = 1-Math.exp(-dt/SETTLE), h = found[s];
      mate.x += moved.x + k*(h.x + sign(s)*APART*h.size - mate.x);
      mate.y += moved.y + k*(h.y - mate.y);
    }
    const pick = h => h && {image:h.image, world:h.world, score:h.score};
    return {Left:believe.Left(pick(found.Left), t), Right:believe.Right(pick(found.Right), t)};
  };
}
