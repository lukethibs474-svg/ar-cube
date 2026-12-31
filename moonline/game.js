// Moonline: lie back and fish the night sky. WebXR (Quest) with a mouse fallback.
import * as THREE from './vendor/three.module.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local'); // no floor needed: you're in bed
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 200);
scene.add(camera);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Everything you see hangs off `world`, which is turned to face wherever you're looking.
const world = new THREE.Group();
scene.add(world);
world.add(new THREE.HemisphereLight(0xbfd0ff, 0x302050, 2.2));

// ---------- sky ----------
const skyColors = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() } };
world.add(new THREE.Mesh(new THREE.SphereGeometry(90, 32, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: skyColors,
  vertexShader: 'varying vec3 p; void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform vec3 top,low; varying vec3 p; void main(){float h=clamp(normalize(p).y*.8+.45,0.,1.); gl_FragColor=vec4(mix(low,top,h),1.);\n#include <colorspace_fragment>\n}',
})));
const NIGHT = [new THREE.Color(0x03041a), new THREE.Color(0x151c4d)];
const DAWN = [new THREE.Color(0x3b5ba8), new THREE.Color(0xff9d7a)];
let dawn = 0;

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(0.25, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const dot = dotTexture();
const glow = (color, size, opacity = 1) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size);
  return s;
};

const starPos = [];
for (let i = 0; i < 700; i++) starPos.push(...V().randomDirection().multiplyScalar(60).toArray());
const stars = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3)),
  new THREE.PointsMaterial({ map: dot, size: 0.7, transparent: true, depthWrite: false }));
world.add(stars);

const moon = new THREE.Mesh(new THREE.SphereGeometry(3, 32, 24), new THREE.MeshBasicMaterial({ color: 0xfff2c4 }));
moon.position.set(-17, 13, -34);
moon.add(glow(0xffe9a8, 14, 0.5));
world.add(moon);

// ---------- creatures ----------
// calm/pull: seconds of each phase. speed: reel progress per second. fake: harmless twitches.
const KINDS = [
  { name: 'Lamp Jelly', line: 'It hums lullabies to itself.', color: 0x7fe7ff, size: 0.34, calm: [2.5, 3.5], pull: [0.7, 1], speed: 0.24, swim: 0.3, shape: 'jelly' },
  { name: 'Paper Koi', line: 'Folded from a lost love letter.', color: 0xff8a70, size: 0.3, calm: [1, 1.8], pull: [0.5, 0.8], speed: 0.27, swim: 0.9, shape: 'fish' },
  { name: 'Puffstar', line: 'Puffs up when it says no.', color: 0xffd75e, size: 0.26, calm: [1.8, 2.8], pull: [1.2, 1.6], speed: 0.25, swim: 0.45, shape: 'puff', puffs: true },
  { name: 'Ribbon Eel', line: 'A terrible liar. Ignore the twitches.', color: 0x9dff9a, size: 0.24, calm: [2.5, 3.5], pull: [0.8, 1.2], speed: 0.21, swim: 0.7, shape: 'eel', fake: true },
  { name: 'Comet Snail', line: 'Was in a hurry, once.', color: 0xd59bff, size: 0.3, calm: [4, 6], pull: [0.6, 0.9], speed: 0.14, swim: 0.15, shape: 'snail' },
];
const WHALE = { name: 'The Sleeping Whale', line: 'It carries the morning on its back.', color: 0x8fb4ff, size: 1.1, calm: [2.5, 3.2], pull: [1.4, 1.8], speed: 0.1, swim: 0.12, shape: 'whale' };

function buildCreature(k) {
  const g = new THREE.Group(), body = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: k.color, emissive: k.color, emissiveIntensity: 0.45, roughness: 0.6, flatShading: true });
  const dark = new THREE.MeshBasicMaterial({ color: 0x141432 });
  const add = (geo, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, m = mat) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); body.add(o); return o;
  };
  const ball = new THREE.IcosahedronGeometry(1, 2), cone = new THREE.ConeGeometry(1, 1, 8);
  const eyes = (x, y, z, r) => { for (const s of [-1, 1]) add(ball, x, y, z * s, r, r, r, dark); };
  const tail = [];
  if (k.shape === 'jelly') {
    add(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    for (let i = 0; i < 6; i++) tail.push(add(cone, Math.cos(i) * 0.6, -0.7, Math.sin(i) * 0.6, 0.09, -1.4, 0.09));
    for (const s of [-0.35, 0.35]) add(ball, s, 0.35, 0.9, 0.1, 0.1, 0.1, dark);
  } else if (k.shape === 'fish') {
    add(ball, 0, 0, 0, 1.2, 0.6, 0.35);
    tail.push(add(cone, -1.5, 0, 0, 0.6, 0.8, 0.12)); tail[0].rotation.z = -Math.PI / 2;
    add(cone, 0, 0.7, 0, 0.35, 0.6, 0.08);
    eyes(0.75, 0.12, 0.28, 0.12);
  } else if (k.shape === 'puff') {
    add(ball);
    for (let i = 0; i < 16; i++) {
      const d = V().setFromSphericalCoords(1, Math.acos(1 - (i + 0.5) / 8), i * 2.4);
      add(cone, d.x * 1.15, d.y * 1.15, d.z * 1.15, 0.18, 0.6, 0.18).quaternion.setFromUnitVectors(V(0, 1, 0), d);
    }
    for (const s of [-0.35, 0.35]) add(ball, s, 0.2, 0.93, 0.13, 0.13, 0.13, dark);
  } else if (k.shape === 'eel') {
    for (let i = 0; i < 9; i++) { const r = 0.55 - i * 0.045; tail.push(add(ball, 0.8 - i * 0.55, 0, 0, r, r, r)); }
    eyes(1.15, 0.2, 0.35, 0.11);
  } else if (k.shape === 'snail') {
    add(new THREE.TorusGeometry(0.55, 0.4, 10, 20), -0.2, 0.35, 0);
    add(ball, 0.2, -0.45, 0, 1.3, 0.3, 0.45);
    for (const s of [-0.25, 0.25]) { add(cone, 1.15, 0.05, s, 0.07, 0.8, 0.07); add(ball, 1.15, 0.5, s, 0.14, 0.14, 0.14, dark); }
  } else { // whale
    add(ball, 0, 0, 0, 1.5, 0.75, 0.8);
    tail.push(add(cone, -1.75, 0.1, 0, 0.35, 1, 0.35)); tail[0].rotation.z = Math.PI / 2;
    add(ball, -2.3, 0.2, 0, 0.25, 0.08, 0.8);
    for (const s of [-1, 1]) add(ball, 0.1, -0.45, s * 0.8, 0.5, 0.08, 0.35);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.22, 0.035, 0.035), 1.1, 0.05, s * 0.58, 1, 1, 1, dark);
  }
  body.scale.setScalar(k.size);
  const aura = glow(k.color, k.size * 5, 0.35);
  g.add(body, aura);
  return { g, body, aura, tail, mat, k };
}

const creatures = [];
function spawn(kind) {
  const c = buildCreature(kind);
  c.home = kind === WHALE ? V(0, 0.6, -8) : V(rand(-3, 3), rand(-1.4, 2), rand(-7.5, -5));
  c.phase = rand(0, 9);
  c.g.position.copy(c.home);
  world.add(c.g);
  creatures.push(c);
  return c;
}
function animate(c, t, dt) {
  const k = c.k, s = t * k.swim + c.phase;
  if (c !== fish) {
    const next = V(c.home.x + Math.sin(s) * 1.2, c.home.y + Math.sin(s * 1.7) * 0.4, c.home.z + Math.cos(s * 0.8) * 0.5);
    if (k.shape !== 'jelly' && k.shape !== 'puff') c.body.rotation.y = Math.cos(s) >= 0 ? 0 : Math.PI;
    c.g.position.lerp(next, Math.min(1, dt * 1.5));
  }
  if (k.shape === 'jelly') c.body.scale.set(1, 1 + Math.sin(t * 2.5) * 0.12, 1).multiplyScalar(k.size);
  if (k.shape === 'fish') c.tail[0].rotation.y = Math.sin(t * 7) * 0.4;
  if (k.shape === 'eel') c.tail.forEach((m, i) => (m.position.y = Math.sin(t * 4 - i * 0.7) * 0.35));
}

// ---------- line, hook, text ----------
const hand = new THREE.Group(); // tip of your line, in world space
hand.add(new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe9a8 })), glow(0xffe9a8, 0.12, 0.7));
scene.add(hand);
const lineGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(60), 3));
const lineMat = new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.8 });
const line = new THREE.Line(lineGeo, lineMat); line.frustumCulled = false; scene.add(line);
const hook = glow(0xffffff, 0.3); scene.add(hook);
const reticle = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.09, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthTest: false }));
scene.add(reticle);

const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 320;
const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.75), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false }));
panel.position.set(0, -1.25, -3.2); panel.lookAt(0, 0, 0); panel.renderOrder = 5;
world.add(panel);
let shown = '';
function say(title, sub = '', hint = '') {
  const key = title + sub + hint;
  if (key === shown) return;
  shown = key;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 1024, 320);
  g.textAlign = 'center'; g.shadowColor = '#000'; g.shadowBlur = 12;
  [[title, 'bold 68px', '#ffe9a8', 90], [sub, '44px', '#eef0ff', 175], [hint, '36px', '#aab4e8', 260]].forEach(([s, font, color, y]) => {
    g.font = `${font} system-ui, sans-serif`; g.fillStyle = color; g.fillText(s, 512, y, 1000);
  });
  texture.needsUpdate = true;
}

// ---------- sound and haptics ----------
let audio;
function tone(freq, dur = 0.4, vol = 0.12, delay = 0, type = 'sine') {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
}
const chime = (notes) => notes.forEach((f, i) => tone(f, 0.9, 0.1, i * 0.13));
let source = null; // the controller in use
function buzz(strength, ms) {
  const pad = source?.gamepad, motor = pad?.hapticActuators?.[0];
  if (motor?.pulse) motor.pulse(strength, ms)?.catch?.(() => {});
  else pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })?.catch?.(() => {});
}

// ---------- game ----------
let state = 'title', fish = null, target = null, order = [], caught = 0;
let held = false, pressed = false, progress = 0, strain = 0, timer = 0, pulling = false, beat = 0, fakeIn = 0, note = 0, noteText = ['', ''];
const castFrom = V(), stuck = V(), trophies = [];
const comet = glow(0xffffff, 0.5); world.add(comet); comet.visible = false;
let cometIn = rand(12, 20), cometT = 0, wishes = 0;

function newNight() {
  creatures.splice(0).forEach((c) => world.remove(c.g));
  trophies.splice(0).forEach((o) => world.remove(o));
  caught = 0; wishes = 0; fish = target = null;
  order = [...KINDS].sort(() => Math.random() - 0.5);
  order.slice(0, 3).forEach(spawn);
  order = order.slice(3);
  order.push(WHALE);
  state = 'idle';
}

function land() {
  const k = fish.k, i = caught++;
  world.remove(fish.g); creatures.splice(creatures.indexOf(fish), 1); fish = null;
  // each catch joins a constellation around the moon side of the sky
  const star = glow(k.color, 0.7);
  star.position.set(-4.5 + i * 1.7, 3.6 + Math.sin(i * 2) * 0.5, -8);
  world.add(star); trophies.push(star);
  if (i) {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([trophies.at(-2).position, star.position]), new THREE.LineBasicMaterial({ color: 0x8899dd, transparent: true, opacity: 0.6 }));
    world.add(l); trophies.splice(trophies.length - 1, 0, l);
  }
  chime([523, 659, 784, 1047]); buzz(0.5, 250);
  noteText = [`You caught ${k.name}!`, k.line]; note = 3.5;
  if (k === WHALE) { state = 'end'; timer = 3; return; }
  state = 'idle';
  if (order[0] && order[0] !== WHALE) spawn(order.shift());
  else if (!creatures.length) { spawn(order.shift()); noteText = ['Something huge is waking up…', k.line]; }
}

function escape() {
  chime([330, 247]); buzz(1, 300);
  noteText = ['Snip! It slipped away.', 'No rush. It is still up there.']; note = 2.5;
  fish.home.set(rand(-3, 3), rand(-1.4, 2), fish.k === WHALE ? -8 : rand(-7.5, -5));
  fish.mat.emissive.set(fish.k.color); fish.body.scale.setScalar(fish.k.size);
  fish = null; state = 'idle';
}

function aimed(origin, dir) {
  let best = null, bestAngle = 0;
  for (const c of creatures) {
    const to = c.g.getWorldPosition(V()).sub(origin);
    const angle = dir.angleTo(to), reach = 0.09 + Math.atan2(c.k.size, to.length()); // generous: arms are tired
    if (angle < reach && (!best || angle < bestAngle)) { best = c; bestAngle = angle; }
  }
  return best;
}

function update(dt, t, origin, dir) {
  note -= dt;
  const tip = hand.position;
  reticle.visible = state === 'idle' || state === 'title' || state === 'end';
  target = state === 'idle' ? aimed(origin, dir) : null;
  const aimPoint = target ? target.g.getWorldPosition(V()) : origin.clone().addScaledVector(dir, 4);
  reticle.position.copy(aimPoint); reticle.lookAt(origin);
  reticle.scale.setScalar(target ? 2.5 + Math.sin(t * 8) * 0.3 : 1);
  reticle.material.color.set(target ? 0xffe9a8 : 0xffffff);
  line.visible = hook.visible = state === 'cast' || state === 'reel';
  creatures.forEach((c) => c.aura.material.opacity = c === target ? 0.8 : 0.35);

  if (state === 'title') {
    say('Moonline', 'Lie back. Fish the sky.', 'Squeeze the side grip to centre the view. Trigger to start.');
    if (pressed) { newNight(); chime([392, 523, 659]); buzz(0.4, 120); }
  } else if (state === 'idle') {
    if (note > 0) say(noteText[0], noteText[1], `${caught} of 6 stars`);
    else say(target ? target.k.name : 'Point at a sky creature', target ? 'Pull the trigger to cast' : '', `${caught} of 6 stars${wishes ? ` · ${wishes} wishes` : ''}`);
    if (target && target !== idleTarget) buzz(0.15, 25);
    if (pressed && target) { fish = target; state = 'cast'; timer = 0; castFrom.copy(tip); tone(300, 0.3); buzz(0.3, 60); }
  } else if (state === 'cast') {
    timer += dt / 0.35;
    hook.position.lerpVectors(castFrom, fish.g.getWorldPosition(V()), Math.min(timer, 1));
    if (timer >= 1) {
      state = 'reel'; progress = 0.12; strain = 0; pulling = false; timer = rand(...fish.k.calm); beat = 0; fakeIn = rand(0.6, 1.4);
      stuck.copy(fish.g.position);
      chime([880]); buzz(0.9, 120);
    }
  } else if (state === 'reel') {
    const k = fish.k;
    timer -= dt; beat -= dt; fakeIn -= dt;
    if (timer <= 0) {
      pulling = !pulling;
      timer = rand(...(pulling ? k.pull : k.calm));
      beat = 0;
      if (pulling) tone(110, 0.5, 0.15, 0, 'triangle');
    }
    if (beat <= 0) {
      if (pulling) { buzz(0.9, 90); beat = 0.13; }
      else if (held) { buzz(0.18, 25); beat = 0.22 - progress * 0.12; tone(500 + progress * 500, 0.05, 0.03); }
    }
    let twitch = 0;
    if (k.fake && !pulling && fakeIn <= 0) { buzz(0.45, 45); fakeIn = rand(0.7, 1.5); twitch = 0.15; }
    if (pulling) {
      // the first quarter second of a pull is forgiven, so there's time to let go
      if (held) strain += dt * (beat > 0 ? 0.75 : 0);
      else strain = Math.max(0, strain - dt * 0.5);
      progress = Math.max(0.05, progress - dt * 0.035);
    } else {
      strain = Math.max(0, strain - dt * 0.4);
      if (held) progress += dt * k.speed;
    }
    // creature is drawn toward you as you reel
    const near = stuck.clone().multiplyScalar(1 - progress * 0.6);
    const jitter = pulling ? 0.12 : twitch;
    near.x += Math.sin(t * 31) * jitter; near.y += Math.cos(t * 27) * jitter;
    fish.g.position.lerp(near, Math.min(1, dt * 10));
    fish.mat.emissive.set(pulling ? 0xff2040 : k.color);
    fish.body.scale.setScalar(k.size * (k.puffs && pulling ? 1.6 : 1));
    fish.g.getWorldPosition(hook.position);
    say(pulling ? 'LET GO!' : 'Hold to reel', `${k.name}  ${'●'.repeat(Math.round(progress * 10))}${'○'.repeat(10 - clamp(Math.round(progress * 10), 0, 10))}`,
      strain > 0.45 ? 'The line is about to snap…' : pulling ? 'It is pulling. Rest your finger.' : '');
    if (progress >= 1) land();
    else if (strain >= 1) escape();
  } else if (state === 'end') {
    dawn = Math.min(1, dawn + dt * 0.25);
    timer -= dt;
    say('Good morning', `6 stars caught · ${wishes} wishes`, timer > 0 ? '' : 'Trigger for another night. Or just doze.');
    if (pressed && timer <= 0) newNight();
  }
  idleTarget = target;

  // shooting star: flick the trigger at it for a wish
  if (state === 'idle') cometIn -= dt;
  if (cometIn <= 0 && !comet.visible) { comet.visible = true; cometT = 0; cometIn = rand(15, 28); tone(1500, 0.8, 0.04); }
  if (comet.visible) {
    cometT += dt / 3.5;
    comet.position.set(5 - cometT * 10, 3 - cometT * 1.5, -7);
    if (pressed && !target && state === 'idle' && dir.angleTo(comet.getWorldPosition(V()).sub(origin)) < 0.17) {
      wishes++; comet.visible = false; chime([1047, 1319, 1568]); buzz(0.7, 200);
      noteText = ['You made a wish.', 'Keep it to yourself.']; note = 2;
    }
    if (cometT >= 1) comet.visible = false;
  }

  if (state !== 'end') dawn += (caught / 8 - dawn) * Math.min(1, dt);
  skyColors.top.value.lerpColors(NIGHT[0], DAWN[0], dawn);
  skyColors.low.value.lerpColors(NIGHT[1], DAWN[1], dawn);
  stars.material.opacity = 1 - dawn * 0.8;

  creatures.forEach((c) => animate(c, t, dt));

  // sagging line from your hand to the hook; taut and red under strain
  const p = lineGeo.attributes.position, sag = state === 'reel' && (held || pulling) ? 0.02 : 0.35;
  for (let i = 0; i < 20; i++) {
    const u = i / 19, v = V().lerpVectors(tip, hook.position, u);
    v.addScaledVector(V(0, -1, 0).applyQuaternion(world.quaternion), Math.sin(u * Math.PI) * sag);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  lineMat.color.set(0xffe9a8).lerp(new THREE.Color(0xff2040), clamp(strain, 0, 1));
}
let idleTarget = null;

// ---------- input ----------
let needCentre = 0;
function centre() {
  // full head rotation, so it works flat on your back or curled on your side
  camera.updateMatrixWorld();
  camera.getWorldPosition(world.position);
  camera.getWorldQuaternion(world.quaternion);
}
const controllers = [0, 1].map((i) => {
  const c = renderer.xr.getController(i);
  scene.add(c);
  c.addEventListener('connected', (e) => { c.userData.source = e.data; });
  c.addEventListener('disconnected', () => { c.userData.source = null; });
  c.addEventListener('selectstart', () => { active = c; source = c.userData.source; held = pressed = true; });
  c.addEventListener('selectend', () => { if (active === c) held = false; });
  c.addEventListener('squeezestart', () => { centre(); source = c.userData.source; buzz(0.3, 60); });
  return c;
});
let active = controllers[0];

const mouse = new THREE.Vector2(), ray = new THREE.Raycaster();
addEventListener('pointermove', (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2));
renderer.domElement.addEventListener('pointerdown', () => { audio ??= new AudioContext(); held = pressed = true; });
addEventListener('pointerup', () => (held = false));

const clock = new THREE.Clock();
let t = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  t += dt;
  const origin = V(), dir = V();
  if (renderer.xr.isPresenting) {
    if (needCentre && --needCentre === 0) centre(); // wait a few frames for a real head pose
    if (!active.userData.source) active = controllers.find((c) => c.userData.source) ?? active;
    source ??= active.userData.source;
    active.getWorldPosition(origin);
    dir.set(0, 0, -1).applyQuaternion(active.getWorldQuaternion(new THREE.Quaternion()));
    hand.position.copy(origin);
  } else {
    ray.setFromCamera(mouse, camera);
    origin.copy(ray.ray.origin); dir.copy(ray.ray.direction);
    hand.position.set(0.25, -0.25, -0.6);
  }
  update(dt, t, origin, dir);
  pressed = false;
  renderer.render(scene, camera);
});

const button = document.getElementById('vr');
navigator.xr?.isSessionSupported('immersive-vr').then(ready, () => ready(false)) ?? ready(false);
function ready(ok) {
  button.disabled = !ok;
  button.textContent = ok ? 'Enter VR' : 'Open this page on your Quest to play in VR';
}
button.addEventListener('click', async () => {
  audio ??= new AudioContext();
  audio.resume();
  const session = await navigator.xr.requestSession('immersive-vr');
  session.addEventListener('end', () => {
    held = false; source = null; needCentre = 0;
    camera.position.set(0, 0, 0); camera.quaternion.identity(); world.position.set(0, 0, 0); world.quaternion.identity();
    document.getElementById('bar').hidden = false;
  });
  await renderer.xr.setSession(session);
  document.getElementById('bar').hidden = true;
  needCentre = 10;
});

// handle for automated play-testing
window.__game = { get: () => ({ state, fish: fish?.k.name, progress, strain, pulling, caught, dawn }), creatures, world, camera };
