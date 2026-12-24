// Where the cube sits, how big it is and which way it faces, from the tracked hands.
// Output axes: +x right, +y up, +z toward the camera. Positions are screen pixels.
const CUBE_M = 0.063;        // a real cube, slightly oversized so it is readable
const FOCAL = 0.75;          // focal length as a fraction of the longer video side (iPhone main camera)
const BONES = [[0,5],[0,9],[0,17],[5,17],[1,2]];

const avg = pts => ({x:pts.reduce((s,p)=>s+p.x,0)/pts.length, y:pts.reduce((s,p)=>s+p.y,0)/pts.length});
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const add = (a,b) => a.map((v,i)=>v+b[i]);
const scale = (a,s) => a.map(v=>v*s);
const unit = a => { const l=Math.hypot(...a); return l > 1e-6 ? scale(a,1/l) : null; };

function measure(hand, r) {
  const px = hand.image.map(p => ({x:r.x+p.x*r.w, y:r.y+p.y*r.h}));
  const w = hand.world;
  let seen=0, real=0;   // pixels per metre, from bones that do not bend
  for (const [i,j] of BONES) {
    seen += Math.hypot(px[i].x-px[j].x, px[i].y-px[j].y);
    real += Math.hypot(w[i].x-w[j].x, w[i].y-w[j].y);
  }
  return {
    ppm: seen/Math.max(real,1e-6),
    palm: avg([px[2],px[5],px[9]]),
    grip: avg([px[4],px[8],px[12]]),
    up: unit([w[5].x-w[17].x, -(w[5].y-w[17].y), -(w[5].z-w[17].z)]) || [0,1,0],
  };
}

// previousUp keeps the cube steady while one wrist turns a face.
export function handPose(hands, r, previousUp=[0,1,0]) {
  const L = hands.Left && measure(hands.Left, r), R = hands.Right && measure(hands.Right, r);
  const one = L || R;
  if (!one) return null;
  const ppm = L && R ? (L.ppm+R.ppm)/2 : one.ppm;
  const size = CUBE_M*ppm;
  let center = one.grip, across = [1,0,0], up = one.up;
  if (L && R) {
    center = avg([L.palm, R.palm]);
    const f = FOCAL*Math.max(r.w,r.h);
    const depth = Math.max(-0.12, Math.min(0.12, f/L.ppm - f/R.ppm));  // positive: right hand is closer
    across = unit([(R.palm.x-L.palm.x)/ppm, -(R.palm.y-L.palm.y)/ppm, depth*0.6]) || across;
    if (dot(L.up,R.up) > 0.82) up = unit(add(L.up,R.up));
    else up = dot(L.up,previousUp) > dot(R.up,previousUp) ? L.up : R.up;
  }
  up = unit(add(up, scale(across, -dot(up,across)))) || unit(add([0,1,0], scale(across,-across[1])));
  const front = [across[1]*up[2]-across[2]*up[1], across[2]*up[0]-across[0]*up[2], across[0]*up[1]-across[1]*up[0]];
  return {x:center.x, y:center.y, size, across, up, front};
}
