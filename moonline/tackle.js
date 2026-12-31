// Rod, line and lure. The line is a small rope simulation, so it swings, sags and snaps taut.
import * as THREE from './vendor/three.module.js';

const N = 28, SIDES = 6;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const GOLD = new THREE.Color(0xffe9a8), HOT = new THREE.Color(0xff7a3c);

// A tube whose path can change every frame.
function tube(count, material, scene) {
  const geo = new THREE.BufferGeometry(), index = [];
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * SIDES * 3), 3));
  for (let i = 0; i < count - 1; i++) for (let j = 0; j < SIDES; j++) {
    const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES);
    index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
  }
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false; scene.add(mesh);
  const t = V(), n = V(), m = V(), p = V();
  mesh.shape = (pts, radius) => {
    const attr = geo.attributes.position;
    for (let i = 0; i < count; i++) {
      t.subVectors(pts[Math.min(i + 1, count - 1)], pts[Math.max(i - 1, 0)]).normalize();
      n.set(0, 1, 0).cross(t); if (n.lengthSq() < 1e-4) n.set(1, 0, 0).cross(t);
      n.normalize(); m.crossVectors(t, n);
      const r = radius(i / (count - 1));
      for (let j = 0; j < SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2;
        p.copy(pts[i]).addScaledVector(n, Math.cos(a) * r).addScaledVector(m, Math.sin(a) * r);
        attr.setXYZ(i * SIDES + j, p.x, p.y, p.z);
      }
    }
    attr.needsUpdate = true;
  };
  return mesh;
}

export function createTackle(scene, glow) {
  const lineMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9 });
  const rope = tube(N, lineMat, scene);
  const rod = tube(10, new THREE.MeshBasicMaterial({ color: 0x8a6bd1 }), scene);
  const reel = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 20), new THREE.MeshBasicMaterial({ color: 0xffd75e }));
  for (const a of [0, Math.PI / 2]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.004, 0.004), reel.material); s.rotation.z = a; reel.add(s); }
  scene.add(reel);

  // crescent-moon lure with a little star in its lap
  const lure = new THREE.Group();
  const moon = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 8, 24, 4.3), new THREE.MeshBasicMaterial({ color: 0xfff2c4 }));
  moon.rotation.z = 2.55;
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.014), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  lure.add(moon, star, glow(0xffe9a8, 0.2, 0.7));
  scene.add(lure);

  // sparks that run down the line into your rod while you reel
  const beads = Array.from({ length: 7 }, () => { const b = glow(0xffffff, 0.05); scene.add(b); return b; });

  const pts = Array.from({ length: N }, () => V()), old = pts.map((v) => v.clone()), drawn = pts.map((v) => v.clone());
  const tip = V(), rodPts = Array.from({ length: 10 }, () => V());
  let wasFree = null, flow = 0;

  // end: where the lure is pinned, or null to let it dangle
  function update(dt, t, { grip, aim, down, end, tension = 0, taut = false, shake = 0, reeling = 0 }) {
    // rod: points where you aim and bends towards whatever it is pulling
    const dir = aim.clone().sub(grip).normalize();
    const straight = grip.clone().addScaledVector(dir, 0.32);
    tip.copy(straight);
    if (end) tip.addScaledVector(end.clone().sub(straight).normalize(), 0.02 + tension * 0.09);
    const mid = grip.clone().addScaledVector(dir, 0.2);
    rodPts.forEach((p, i) => { const u = i / 9; p.copy(grip).multiplyScalar((1 - u) ** 2).addScaledVector(mid, 2 * u * (1 - u)).addScaledVector(tip, u * u); });
    rod.shape(rodPts, (u) => 0.012 - u * 0.009);
    reel.position.copy(grip).addScaledVector(dir, 0.07).addScaledVector(down, 0.03);
    reel.lookAt(reel.position.clone().add(V(1, 0, 0).cross(dir)));
    reel.rotateZ((flow * 14) % (Math.PI * 2));

    const free = !end;
    const length = free ? 0.22 : tip.distanceTo(end) * (taut ? 1.0005 : 1.012);
    if (free !== wasFree && free) pts.forEach((p, i) => { p.copy(tip).addScaledVector(down, (length * i) / (N - 1)); old[i].copy(p); });
    if (wasFree && !free) pts.forEach((p, i) => { p.lerpVectors(tip, end, i / (N - 1)); old[i].copy(p); });
    wasFree = free;

    for (let i = 1; i < N; i++) {
      const p = pts[i], vx = (p.x - old[i].x) * 0.94, vy = (p.y - old[i].y) * 0.94, vz = (p.z - old[i].z) * 0.94;
      old[i].copy(p);
      p.x += vx; p.y += vy; p.z += vz;
      p.addScaledVector(down, 4 * dt * dt);
    }
    const seg = length / (N - 1), d = V();
    for (let k = 0; k < 40; k++) {
      pts[0].copy(tip); if (end) pts[N - 1].copy(end);
      for (let j = 0; j < N - 1; j++) {
        const i = k % 2 ? N - 2 - j : j, a = pts[i], b = pts[i + 1];
        const len = d.subVectors(b, a).length() || 1e-6;
        const fixedA = i === 0, fixedB = end && i + 1 === N - 1;
        const fix = (len - seg) / len / (fixedA || fixedB ? 1 : 2);
        if (!fixedA) a.addScaledVector(d, fix);
        if (!fixedB) b.addScaledVector(d, -fix);
      }
    }
    pts[0].copy(tip); if (end) pts[N - 1].copy(end);
    // under load the line pulls straight; slack, it keeps most of its sag
    if (end) for (let i = 1; i < N - 1; i++) pts[i].lerp(d.lerpVectors(tip, end, i / (N - 1)), Math.min(1, dt * (taut ? 12 : 0.6)));

    // a tugging creature sets the line humming
    const side = V(0, 1, 0).cross(dir).normalize();
    drawn.forEach((p, i) => { const u = i / (N - 1); p.copy(pts[i]).addScaledVector(side, Math.sin(u * 22 - t * 38) * Math.sin(u * Math.PI) * shake); });
    rope.shape(drawn, (u) => (free ? 0.0018 : 0.0035 + u * 0.01));
    lineMat.color.copy(GOLD).lerp(HOT, tension);

    lure.position.copy(drawn[N - 1]);
    lure.scale.setScalar(free ? 0.8 : 1 + tip.distanceTo(lure.position) * 0.3);
    lure.lookAt(tip.x, lure.position.y, tip.z);
    lure.rotateZ(Math.sin(t * 2.3) * 0.3);
    star.rotation.y = t * 3;

    flow += dt * reeling;
    beads.forEach((b, i) => {
      b.visible = reeling > 0;
      const u = 1 - ((flow * 0.6 + i / beads.length) % 1), x = u * (N - 1), j = Math.min(Math.floor(x), N - 2);
      b.position.lerpVectors(drawn[j], drawn[j + 1], x - j);
      b.scale.setScalar(0.04 + u * 0.12);
      b.material.color.copy(lineMat.color);
    });
  }
  return { update, tip };
}
