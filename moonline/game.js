// Moonline: lie back and fish the night sky. WebXR (Quest) with a mouse fallback.
import * as THREE from './vendor/three.module.js';
import { KINDS, WHALE, buildCreature } from './creatures.js';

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
world.add(new THREE.HemisphereLight(0xcfdcff, 0x4a3478, 1.7));
const moonlight = new THREE.DirectionalLight(0xfff0cc, 1.4); moonlight.position.set(-2, 3, 4); world.add(moonlight, moonlight.target);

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
const creatures = [];
function spawn(kind) {
  const c = buildCreature(kind);
  c.aura = glow(kind.color, kind.size * 5, 0.25); c.g.add(c.aura);
  c.home = kind === WHALE ? V(0, 0.6, -8) : V(rand(-3, 3), rand(-1.2, 2), rand(-7, -5));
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
    // turn smoothly to face the way it is swimming (still a little towards you)
    const face = ['jelly', 'puff'].includes(k.shape) ? 0 : Math.cos(s) >= 0 ? -0.35 : Math.PI + 0.35;
    if (k.shape !== 'puff') c.body.rotation.y += (face - c.body.rotation.y) * Math.min(1, dt * 3);
    c.g.position.lerp(next, Math.min(1, dt * 1.5));
  }
  c.anim(t + c.phase);
}

// ---------- sparkles, hearts, bubbles ----------
const bits = [];
function emoji(ch) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.font = '52px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ff7d9c'; g.fillText(ch, 32, 36);
  return new THREE.CanvasTexture(c);
}
const heart = emoji('\u2665');
function burst(pos, color, n = 12, speed = 1, map = dot) {
  for (let i = 0; i < n; i++) {
    const o = glow(color, 0.12); o.material.map = map; o.position.copy(pos);
    if (map === heart) o.material.blending = THREE.NormalBlending;
    const v = V().randomDirection().multiplyScalar(speed * rand(0.4, 1));
    if (map === heart) v.set(rand(-0.15, 0.15), rand(0.25, 0.5), 0);
    world.add(o); bits.push({ o, v, life: 1 });
  }
}
const bubbles = Array.from({ length: 7 }, () => {
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshStandardMaterial({ color: 0xbfe4ff, emissive: 0x4466aa, transparent: true, opacity: 0.35, roughness: 0.15 }));
  b.add(glow(0xffffff, 0.12, 0.8)); b.children[0].position.set(-0.07, 0.07, 0.12);
  const reset = (y) => b.position.set(rand(-2.8, 2.8), y, rand(-4.5, -3.2));
  reset(rand(-1.5, 2.5)); world.add(b);
  return { b, reset, wait: 0 };
});
function drift(dt, t, origin, dir) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const p = bits[i]; p.life -= dt;
    p.o.position.addScaledVector(p.v, dt); p.o.material.opacity = Math.max(0, p.life);
    if (p.life <= 0) { world.remove(p.o); p.o.material.dispose(); bits.splice(i, 1); }
  }
  bubbles.forEach((u, i) => {
    u.wait -= dt; u.b.visible = u.wait <= 0;
    u.b.position.y += dt * (0.12 + i * 0.015); u.b.position.x += Math.sin(t + i) * dt * 0.08;
    if (u.b.position.y > 2.8) u.reset(-1.8);
    // just sweep your pointer through a bubble to pop it
    if (u.b.visible && state === 'idle' && !target && dir.angleTo(u.b.getWorldPosition(V()).sub(origin)) < 0.055) {
      burst(u.b.position, 0xbfe4ff, 9, 0.8); tone(rand(600, 1100), 0.12, 0.08); buzz(0.25, 20);
      u.reset(-1.8); u.wait = rand(1, 4);
    }
  });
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
let held = false, pressed = false, progress = 0, strain = 0, timer = 0, phase = 'calm', beat = 0, fakeIn = 0, note = 0, noteText = ['', ''];
let flickIn = 0, flickOpen = 0, love = 0, purr = 0, aimSpeed = 0;
const lastAim = V(0, 0, -1);
const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffd75e }));
world.add(ring); ring.visible = false;
const castFrom = V(), stuck = V(), trophies = [];
const comet = glow(0xffffff, 0.5); world.add(comet); comet.visible = false;
let cometIn = rand(12, 20), cometT = 0, wishes = 0;

function newNight() {
  creatures.splice(0).forEach((c) => world.remove(c.g));
  trophies.splice(0).forEach((o) => world.remove(o));
  caught = 0; wishes = 0; fish = target = null;
  order = [...KINDS].sort(() => Math.random() - 0.5);
  order.slice(0, 3).forEach(spawn);
  order = order.slice(3, 5);
  order.push(WHALE);
  state = 'idle';
}

// caught: it drifts up close to say hello
function greet() {
  state = 'visit'; love = 0; timer = 0; purr = 0; ring.visible = false;
  fish.mat.emissive.set(fish.k.color); fish.body.scale.setScalar(fish.k.size);
  burst(fish.g.position, fish.k.color, 24, 1.6);
  chime([523, 659, 784]); buzz(0.5, 200);
}
// then floats off to join your constellation
function release() {
  const k = fish.k, i = caught++;
  burst(fish.g.position, k.color, 24, 1.2);
  world.remove(fish.g); creatures.splice(creatures.indexOf(fish), 1); fish = null;
  const star = glow(k.color, 0.7);
  star.position.set(-4.5 + i * 1.7, 3.6 + Math.sin(i * 2) * 0.5, -8);
  world.add(star); trophies.push(star);
  if (i) {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([trophies.at(-2).position, star.position]), new THREE.LineBasicMaterial({ color: 0x8899dd, transparent: true, opacity: 0.6 }));
    world.add(l); trophies.splice(trophies.length - 1, 0, l);
  }
  chime([659, 784, 1047]);
  noteText = [`${k.name} joins your sky`, k.line]; note = 3;
  if (k === WHALE) { state = 'end'; timer = 3; return; }
  state = 'idle';
  if (order[0] && order[0] !== WHALE) spawn(order.shift());
  else if (!creatures.length) { spawn(order.shift()); noteText = ['Something huge is waking up\u2026', '']; }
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
  // how fast you are moving your pointer, for flicks and strokes
  const aimNow = dir.clone().applyQuaternion(world.quaternion.clone().invert());
  aimSpeed = lastAim.angleTo(aimNow) / Math.max(dt, 0.001);
  lastAim.copy(aimNow);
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
    say('Moonline', 'Lie back. Fish the sky. Pop a few bubbles.', 'Side grip: centre the view. Trigger: start.');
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
      state = 'reel'; progress = 0.15; strain = 0; phase = 'calm'; timer = rand(...fish.k.calm); beat = 0; fakeIn = rand(1, 2);
      flickIn = rand(0.8, 1.6); flickOpen = 0;
      stuck.copy(fish.g.position);
      chime([880]); buzz(0.6, 80);
    }
  } else if (state === 'reel') {
    const k = fish.k;
    timer -= dt; beat -= dt; fakeIn -= dt;
    if (timer <= 0) {
      // calm, then a gentle heads-up, then the pull
      if (phase === 'calm') { phase = 'warn'; timer = 0.7; tone(330, 0.25, 0.06); buzz(0.3, 40); }
      else if (phase === 'warn') { phase = 'pull'; timer = rand(...k.pull); beat = 0; }
      else { phase = 'calm'; timer = rand(...k.calm); tone(660, 0.2, 0.05); }
    }
    const pulling = phase === 'pull';
    if (beat <= 0) {
      if (pulling) { buzz(0.4, 60); beat = 0.3; }
      else if (held) { buzz(0.1, 15); beat = 0.28 - progress * 0.12; }
    }
    let twitch = 0;
    if (k.fake && phase === 'calm' && fakeIn <= 0) { buzz(0.25, 30); fakeIn = rand(1.2, 2.2); twitch = 0.12; }
    if (pulling) {
      if (held) strain += dt * 0.6;
      else strain = Math.max(0, strain - dt * 0.8);
    } else {
      strain = Math.max(0, strain - dt * 0.6);
      if (held) progress += dt * k.speed;
    }
    // a golden ring: flick your wrist for a big haul (no penalty if you skip it)
    if (flickOpen > 0) {
      flickOpen -= dt;
      if (aimSpeed > 2.2) { flickOpen = 0; progress += 0.2; burst(fish.g.position, 0xffd75e, 20, 1.5); chime([988, 1319]); buzz(0.7, 110); }
    } else if ((flickIn -= dt) <= 0 && phase === 'calm') { flickOpen = 1.3; flickIn = rand(2, 3.5); tone(1200, 0.3, 0.07); buzz(0.35, 30); }
    // never lose a creature: at worst it swims back a little way
    if (strain >= 1) { strain = 0; progress = Math.max(0.1, progress - 0.2); phase = 'calm'; timer = rand(...k.calm); tone(220, 0.3, 0.08); buzz(0.5, 120); }
    const near = stuck.clone().multiplyScalar(1 - Math.min(progress, 1) * 0.55);
    const jitter = pulling ? 0.09 : twitch;
    near.x += Math.sin(t * 23) * jitter; near.y += Math.cos(t * 19) * jitter;
    fish.g.position.lerp(near, Math.min(1, dt * 8));
    fish.mat.emissive.set(phase === 'calm' ? k.color : 0xff9a3c);
    fish.body.scale.setScalar(k.size * (k.puffs && pulling ? 1.5 : 1));
    ring.visible = flickOpen > 0;
    ring.position.copy(fish.g.position); ring.scale.setScalar(k.size * (1.6 + Math.max(0, flickOpen) * 0.8));
    fish.g.getWorldPosition(hook.position);
    const dots = clamp(Math.round(progress * 10), 0, 10);
    say(flickOpen > 0 ? 'Flick your wrist!' : phase === 'calm' ? 'Hold to reel' : phase === 'warn' ? 'About to tug\u2026' : 'Ease off',
      `${k.name}  ${'\u25cf'.repeat(dots)}${'\u25cb'.repeat(10 - dots)}`);
    if (progress >= 1) greet();
  } else if (state === 'visit') {
    const k = fish.k;
    timer += dt; purr -= dt;
    fish.g.position.lerp(V(0, 0.05, -1.7), Math.min(1, dt * 2.5));
    fish.g.scale.setScalar(Math.min(1, 0.22 / k.size) + (1 - Math.min(1, timer)) * (1 - Math.min(1, 0.22 / k.size)));
    fish.aura.material.opacity = 0.12;
    fish.body.rotation.y += ((['jelly', 'puff'].includes(k.shape) ? 0 : -0.6) - fish.body.rotation.y) * Math.min(1, dt * 3);
    // stroke it by waving your pointer over it
    const at = fish.g.getWorldPosition(V());
    if (timer > 0.6 && dir.angleTo(at.sub(origin)) < 0.3 && aimSpeed > 0.25) {
      love += dt * 0.55;
      fish.g.position.y += Math.sin(t * 14) * 0.006;
      if (purr <= 0) { buzz(0.2, 35); purr = 0.11; if (Math.random() < 0.3) burst(fish.g.position, 0xffffff, 1, 1, heart); }
    }
    say(`Hello, ${k.name}!`, 'Wave your pointer over it to stroke it', 'or pull the trigger to let it rise');
    if (love >= 1) { burst(fish.g.position, 0xffffff, 10, 1, heart); buzz(0.6, 250); release(); }
    else if ((pressed && timer > 0.8) || timer > 15) release();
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
  drift(dt, t, origin, dir);
  if (state !== 'reel') ring.visible = false;

  // sagging line from your hand to the hook; taut and red under strain
  const p = lineGeo.attributes.position, sag = state === 'reel' && (held || phase === 'pull') ? 0.02 : 0.35;
  for (let i = 0; i < 20; i++) {
    const u = i / 19, v = V().lerpVectors(tip, hook.position, u);
    v.addScaledVector(V(0, -1, 0).applyQuaternion(world.quaternion), Math.sin(u * Math.PI) * sag);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  lineMat.color.set(0xffe9a8).lerp(new THREE.Color(0xff7a3c), clamp(strain, 0, 1));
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
window.__game = { get: () => ({ state, fish: fish?.k.name, progress, strain, phase, flick: flickOpen > 0, love, caught, dawn }), creatures, world, camera, spawn, KINDS, WHALE };
