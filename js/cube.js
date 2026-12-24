// Axes: +x right, +y up, +z front (toward you).
export const FACES = { U:[1,1], D:[1,-1], R:[0,1], L:[0,-1], F:[2,1], B:[2,-1] };
export const COLORS = { U:'#ffffff', D:'#ffd500', R:'#c8102e', L:'#ff6a00', F:'#009b48', B:'#0051ba' };
const key = n => Object.keys(FACES).find(f => FACES[f][0] === n.findIndex(v => v) && FACES[f][1] === n.find(v => v));
export const normal = f => { const n=[0,0,0]; n[FACES[f][0]] = FACES[f][1]; return n; };

export function createCube() {
  const cubies = [];
  for (let x=-1;x<=1;x++) for (let y=-1;y<=1;y++) for (let z=-1;z<=1;z++) {
    const pos=[x,y,z], stickers={};
    for (const [f,[a,s]] of Object.entries(FACES)) if (pos[a]===s) stickers[f]=f;
    cubies.push({pos, stickers});
  }
  return cubies;
}

// Quarter turn about axis a; dir +1 is counterclockwise seen from the positive end.
export function rotate(v, a, dir) {
  const r=v.slice(), i=(a+1)%3, j=(a+2)%3;
  r[i] = -dir*v[j] || 0; r[j] = dir*v[i] || 0;
  return r;
}

// x, y and z turn the whole cube, in the same direction as R, U and F. M, E and S are the middle layers.
const WHOLE = { x:'R', y:'U', z:'F' }, MIDDLE = { M:'L', E:'D', S:'F' };
export function parseMove(m) {
  if (MIDDLE[m[0]]) return {...parseMove(m.replace(m[0], MIDDLE[m[0]])), layer:0};
  const [axis, side] = FACES[WHOLE[m[0]] || m[0]];
  const layer = WHOLE[m[0]] ? null : side;
  const dir = (m.endsWith("'") ? 1 : -1) * side;
  return {axis, layer, dir};
}

export function applyMove(cubies, m) {
  const {axis, layer, dir} = parseMove(m);
  for (const c of cubies) {
    if (layer !== null && c.pos[axis] !== layer) continue;
    c.pos = rotate(c.pos, axis, dir);
    c.stickers = Object.fromEntries(Object.entries(c.stickers)
      .map(([f,col]) => [key(rotate(normal(f), axis, dir)), col]));
  }
  return cubies;
}

export function isSolved(cubies) {
  return Object.keys(FACES).every(f => new Set(cubies.map(c => c.stickers[f]).filter(Boolean)).size === 1);
}

// The name of a quarter turn: sign is +1 for counterclockwise seen from the positive end of the axis.
export function moveName(axis, slice, sign) {
  const m = [...'UDRLFBMES'].find(n => { const p = parseMove(n); return p.axis === axis && p.layer === slice; });
  return parseMove(m).dir === sign ? m : m+"'";
}

export const invert = m => m.endsWith("'") ? m[0] : m + "'";

export function scramble(n=20, rand=Math.random) {
  const out=[];
  while (out.length < n) {
    const f = 'UDRLFB'[Math.floor(rand()*6)];
    if (out.length && FACES[out.at(-1)[0]][0] === FACES[f][0]) continue;
    out.push(f + (rand()<0.5 ? "'" : ''));
  }
  return out;
}
