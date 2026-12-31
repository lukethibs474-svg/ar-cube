// The sky creatures: smooth, big-eyed models, each with its own idle animation.
import * as THREE from './vendor/three.module.js';

// calm/pull: seconds of each phase. speed: reel progress per second. fake: harmless twitches.
export const KINDS = [
  { name: 'Lamp Jelly', line: 'It hums lullabies to itself.', color: 0x7fe7ff, size: 0.34, calm: [2.5, 3.5], pull: [0.7, 0.9], speed: 0.25, swim: 0.3, shape: 'jelly' },
  { name: 'Paper Koi', line: 'Folded from a lost love letter.', color: 0xff8a70, size: 0.3, calm: [1.8, 2.6], pull: [0.5, 0.7], speed: 0.27, swim: 0.9, shape: 'fish' },
  { name: 'Puffstar', line: 'Puffs up when it says no.', color: 0xffd75e, size: 0.28, calm: [2, 3], pull: [1, 1.3], speed: 0.25, swim: 0.45, shape: 'puff', puffs: true },
  { name: 'Ribbon Eel', line: 'A terrible liar. Ignore the twitches.', color: 0x8ff5a8, size: 0.25, calm: [2.5, 3.5], pull: [0.7, 1], speed: 0.22, swim: 0.7, shape: 'eel', fake: true },
  { name: 'Comet Snail', line: 'Was in a hurry, once.', color: 0xd59bff, size: 0.3, calm: [4, 5], pull: [0.6, 0.8], speed: 0.17, swim: 0.15, shape: 'snail' },
  { name: 'Island Turtle', line: 'Somebody planted a tree. It let them.', color: 0x6fd6b0, size: 0.34, calm: [3, 4], pull: [0.8, 1.1], speed: 0.2, swim: 0.2, shape: 'turtle' },
];
export const WHALE = { name: 'The Sleeping Whale', line: 'It carries the morning on its back.', color: 0x8fb4ff, size: 0.95, calm: [3, 4], pull: [1.1, 1.4], speed: 0.13, swim: 0.12, shape: 'whale' };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const std = (color, glow = 0.3, extra) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.55, ...extra });
const flat = (color) => new THREE.MeshBasicMaterial({ color });
const ball = new THREE.SphereGeometry(1, 24, 18);
const WHITE = flat(0xffffff), INK = flat(0x17163a), BLUSH = new THREE.MeshBasicMaterial({ color: 0xff7d9c, transparent: true, opacity: 0.7 });

function put(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m;
}
// A pair of glossy eyes. `side` eyes sit either side of the head; `front` eyes look at you.
function eyes(p, x, y, z, r, front) {
  for (const s of [-1, 1]) {
    const e = new THREE.Group();
    e.position.set(front ? x * s : x, y, front ? z : z * s);
    if (!front && s < 0) e.rotation.y = Math.PI;
    put(e, ball, WHITE, 0, 0, 0, r, r, r * 0.6);
    put(e, ball, INK, 0, 0, r * 0.4, r * 0.65, r * 0.65, r * 0.35);
    put(e, ball, WHITE, r * 0.22, r * 0.25, r * 0.72, r * 0.2);
    put(e, ball, BLUSH, 0, -r * 1.35, 0, r * 0.65, r * 0.35, r * 0.3);
    p.add(e);
  }
}
// A flat fin or fluke drawn from 2D points, visible from both sides.
function fin(parent, pts, mat, x, y, z) {
  const s = new THREE.Shape(); s.moveTo(...pts[0]);
  for (let i = 1; i < pts.length; i += 2) s.quadraticCurveTo(...pts[i], ...pts[i + 1]);
  return put(parent, new THREE.ShapeGeometry(s), mat, x, y, z);
}
// Smooth body spun from a [radius, along] profile, nose towards +x.
const lathe = (profile) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateZ(-Math.PI / 2);

const BUILD = {
  jelly(body, mat, k) {
    const skin = std(k.color, 0.35, { transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
    const bell = new THREE.Group(); body.add(bell);
    put(bell, new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), skin);
    put(bell, ball, mat, 0, 0.25, -0.1, 0.45, 0.35, 0.45);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; put(bell, ball, mat, Math.cos(a) * 0.95, -0.25, Math.sin(a) * 0.95, 0.13); }
    eyes(bell, 0.35, 0.2, 0.93, 0.17, true);
    const beads = [];
    for (let j = 0; j < 7; j++) for (let i = 0; i < 9; i++) beads.push([put(body, ball, mat, 0, 0, 0, 0.11 - i * 0.008), (j / 7) * Math.PI * 2, i]);
    return (t) => {
      const b = Math.sin(t * 2.2); bell.scale.set(1 - b * 0.07, 1 + b * 0.1, 1 - b * 0.07);
      for (const [m, a, i] of beads) m.position.set(Math.cos(a) * 0.55 + Math.sin(t * 2.2 - i * 0.6 + a) * i * 0.03, -0.35 - i * 0.19, Math.sin(a) * 0.55);
    };
  },
  fish(body, mat) {
    const paper = std(0xfff1dd, 0.35, { side: THREE.DoubleSide }), red = std(0xff5a4f, 0.4, { side: THREE.DoubleSide });
    put(body, lathe([[0, -1.2], [0.22, -0.9], [0.55, -0.2], [0.62, 0.4], [0.45, 0.95], [0, 1.25]]), mat).scale.z = 0.7;
    for (const [x, y, r] of [[0.2, 0.42, 0.32], [-0.55, 0.22, 0.24], [0.75, 0.3, 0.18]]) put(body, ball, paper, x, y, 0, r, r * 0.55, r * 1.25);
    const tail = new THREE.Group(); tail.position.x = -0.95; body.add(tail);
    fin(tail, [[0, 0], [-0.4, 0.7], [-1.2, 0.8], [-0.7, 0], [-1.2, -0.8], [-0.4, -0.7], [0, 0]], paper, 0, 0, 0);
    fin(body, [[0.5, 0.5], [0, 1.25], [-0.6, 0.9], [-0.4, 0.6], [-0.7, 0.4]], red, 0, 0, 0);
    const sides = [-1, 1].map((s) => fin(body, [[0, 0], [-0.1, -0.7], [-0.7, -0.6], [-0.4, -0.2], [0, 0]], red, 0.25, -0.3, s * 0.45));
    eyes(body, 0.75, 0.1, 0.36, 0.19);
    return (t) => { tail.rotation.y = Math.sin(t * 5) * 0.45; sides.forEach((f, i) => (f.rotation.x = (i ? -1 : 1) * (0.5 + Math.sin(t * 3) * 0.25))); };
  },
  puff(body, mat, k) {
    put(body, ball, mat);
    const tip = std(0xffa94d, 0.5), cone = new THREE.ConeGeometry(0.16, 0.45, 10);
    for (let i = 0; i < 26; i++) {
      const d = V().setFromSphericalCoords(1, Math.acos(1 - (i + 0.5) / 13), i * 2.4);
      if (d.z > 0.6) continue; // keep the face clear
      put(body, cone, tip, d.x * 1.1, d.y * 1.1, d.z * 1.1).quaternion.setFromUnitVectors(V(0, 1, 0), d);
    }
    eyes(body, 0.36, 0.15, 0.93, 0.23, true);
    put(body, new THREE.TorusGeometry(0.13, 0.035, 8, 16, Math.PI), INK, 0, -0.22, 0.99).rotation.z = Math.PI;
    return (t) => body.rotation.set(Math.sin(t * 0.9) * 0.15, Math.sin(t * 0.6) * 0.25, Math.sin(t * 1.3) * 0.12);
  },
  eel(body, mat) {
    const stripe = std(0xfff58a, 0.4, { side: THREE.DoubleSide });
    const parts = [];
    for (let i = 0; i < 24; i++) {
      const g = new THREE.Group(), r = 0.45 - i * 0.015; body.add(g);
      put(g, ball, i % 5 === 3 ? stripe : mat, 0, 0, 0, r);
      if (i % 2) fin(g, [[-0.15, 0], [0, 0.45], [-0.35, 0.3], [-0.2, 0.1], [-0.15, 0]], stripe, 0, r * 0.8, 0);
      parts.push(g);
    }
    put(parts[0], ball, mat, 0.2, -0.02, 0, 0.5, 0.4, 0.45);
    eyes(parts[0], 0.35, 0.18, 0.37, 0.17);
    return (t) => parts.forEach((g, i) => g.position.set(1.3 - i * 0.2, Math.sin(t * 3.5 - i * 0.35) * 0.04 * Math.min(i, 9), 0));
  },
  snail(body, mat, k) {
    const skin = std(0xffd9c2, 0.25), pale = std(0xf3dcff, 0.35);
    for (let i = 0; i < 46; i++) {
      const a = i * 0.33 - 1.6, d = 0.75 * (1 - i / 50), r = 0.4 * (1 - i / 58);
      put(body, ball, i % 8 < 2 ? pale : mat, -0.25 + Math.cos(a) * d, 0.35 + Math.sin(a) * d, i * 0.009, r);
    }
    put(body, ball, skin, 0.15, -0.55, 0, 1.45, 0.3, 0.45);
    put(body, ball, skin, 1.25, -0.25, 0, 0.45, 0.48, 0.42);
    const stalks = [-0.22, 0.22].map((z) => {
      const s = new THREE.Group(); s.position.set(1.35, 0.1, z); body.add(s);
      put(s, new THREE.CylinderGeometry(0.05, 0.07, 0.55, 8), skin, 0, 0.25, 0);
      put(s, ball, WHITE, 0, 0.58, 0, 0.17); put(s, ball, INK, 0.05, 0.6, z > 0 ? 0.12 : -0.12, 0.09);
      return s;
    });
    return (t) => stalks.forEach((s, i) => s.rotation.set(Math.sin(t * 1.4 + i * 2) * 0.2, 0, -0.15 + Math.sin(t + i) * 0.15));
  },
  turtle(body, mat) {
    const shell = std(0x3f8f7a, 0.3), plate = std(0x8fe3b8, 0.35), leaf = std(0xff9ecb, 0.45);
    put(body, new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), shell, 0, 0, 0, 1.15, 0.8, 0.95);
    put(body, ball, std(0xffe6b0, 0.25), 0, 0, 0, 1.1, 0.22, 0.9);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; put(body, ball, plate, Math.cos(a) * 0.8, 0.4, Math.sin(a) * 0.65, 0.26, 0.16, 0.26); }
    const head = new THREE.Group(); head.position.set(1.4, 0.15, 0); body.add(head);
    put(head, ball, mat, 0, 0, 0, 0.48, 0.42, 0.42); eyes(head, 0.18, 0.08, 0.34, 0.16);
    const flippers = [[0.65, 0.75], [0.65, -0.75], [-0.75, 0.65], [-0.75, -0.65]].map(([x, z]) => {
      const f = new THREE.Group(); f.position.set(x, -0.05, z); body.add(f);
      put(f, ball, mat, x > 0 ? 0.15 : -0.1, 0, Math.sign(z) * 0.4, 0.28, 0.09, 0.55);
      return f;
    });
    put(body, new THREE.CylinderGeometry(0.07, 0.11, 0.7, 8), std(0x8a5a44, 0.2), -0.1, 1.05, 0);
    for (const [x, y, r] of [[-0.1, 1.55, 0.4], [-0.4, 1.35, 0.27], [0.22, 1.38, 0.27]]) put(body, ball, leaf, x, y, 0, r);
    return (t) => { flippers.forEach((f, i) => (f.rotation.x = Math.sin(t * 2 + (i % 2) * Math.PI) * 0.4)); head.position.y = 0.15 + Math.sin(t * 1.2) * 0.07; };
  },
  whale(body, mat) {
    const belly = std(0xdce8ff, 0.3), dk = std(0x6c8fe0, 0.4, { side: THREE.DoubleSide });
    put(body, lathe([[0, -1.9], [0.14, -1.6], [0.45, -0.9], [0.85, 0], [0.92, 0.7], [0.75, 1.3], [0.4, 1.65], [0, 1.75]]), mat);
    put(body, ball, belly, 0.35, -0.38, 0, 1.25, 0.58, 0.8);
    const tail = new THREE.Group(); tail.position.x = -1.85; body.add(tail);
    fin(tail, [[0, 0], [-0.3, 0.9], [-1, 1], [-0.6, 0.3], [-0.6, 0], [-0.6, -0.3], [-1, -1], [-0.3, -0.9], [0, 0]], dk, 0, 0, 0).rotation.x = -1.2;
    const fins = [-1, 1].map((s) => { const f = put(body, ball, mat, 0.2, -0.45, s * 0.95, 0.35, 0.09, 0.6); return f; });
    for (const s of [-1, 1]) {
      put(body, new THREE.TorusGeometry(0.16, 0.03, 8, 16, Math.PI), INK, 1.15, 0.08, s * 0.84).rotation.z = Math.PI;
      put(body, ball, BLUSH, 1.05, -0.17, s * 0.86, 0.17, 0.08, 0.05);
    }
    put(body, new THREE.CylinderGeometry(0.13, 0.19, 0.65, 12), std(0xfff6e8, 0.3), -0.2, 1.15, 0);
    put(body, new THREE.ConeGeometry(0.22, 0.25, 12), std(0xff6f61, 0.4), -0.2, 1.72, 0);
    put(body, ball, flat(0xffe9a8), -0.2, 1.53, 0, 0.12);
    const spout = Array.from({ length: 10 }, () => put(body, ball, belly, 0.8, 1, 0, 0.07));
    return (t) => {
      tail.rotation.z = Math.sin(t * 1.3) * 0.22; fins.forEach((f, i) => (f.rotation.x = (i ? -1 : 1) * Math.sin(t * 1.1) * 0.25));
      spout.forEach((m, i) => { const u = (t * 0.35 + i / 10) % 1; m.position.set(0.8 + Math.sin(i * 2.4) * u * 0.5, 0.85 + Math.sin(u * 2.4) * 1.1, Math.cos(i * 2.4) * u * 0.4); m.scale.setScalar(0.09 * (1 - u)); });
    };
  },
};

export function buildCreature(k) {
  const g = new THREE.Group(), body = new THREE.Group(), mat = std(k.color, 0.35);
  const anim = BUILD[k.shape](body, mat, k);
  body.scale.setScalar(k.size);
  g.add(body);
  anim(0);
  return { g, body, mat, anim, k };
}
