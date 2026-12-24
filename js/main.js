import {createCube, applyMove, isSolved, scramble, COLORS} from './cube.js';
import {createDetector} from './gestures.js';
import {createTracker, assignHands} from './tracking.js';
import {createRenderer} from './render.js';

const $ = id => document.getElementById(id);
const video = $('video'), over = $('over'), ctx = over.getContext('2d');
let cubies = createCube(), W = 0, H = 0;
const view = createRenderer($('cube'), () => cubies);
const detectors = {Left:createDetector('Left'), Right:createDetector('Right')};
let hands = {Left:null, Right:null}, pose = null, seen = -1e9, lastVideoTime = -1, tracker;
let timing = 'off', startAt = 0, debug = false;
const recording = [], moveLog = [];

function resize() {
  W = innerWidth; H = innerHeight;
  const r = Math.min(devicePixelRatio,2);
  over.width = W*r; over.height = H*r; ctx.setTransform(r,0,0,r,0,0);
  view.resize(W,H);
}
addEventListener('resize', resize);

// Same crop as object-fit: cover.
function videoRect() {
  const s = Math.max(W/video.videoWidth, H/video.videoHeight), w = video.videoWidth*s, h = video.videoHeight*s;
  return {x:(W-w)/2, y:(H-h)/2, w, h};
}
const toScreen = (p,r) => ({x:r.x+p.x*r.w, y:r.y+p.y*r.h});
const mid = (a,b) => ({x:(a.x+b.x)/2, y:(a.y+b.y)/2});

function targetPose(r) {
  const {Left:L, Right:R} = hands;
  if (!L || !R) return null;
  const palm = h => { const a=toScreen(h.image[0],r), b=toScreen(h.image[9],r); return {c:mid(a,b), size:Math.hypot(a.x-b.x,a.y-b.y)}; };
  const l = palm(L), rr = palm(R), c = mid(l.c, rr.c);
  const dx = rr.c.x-l.c.x, dy = rr.c.y-l.c.y;
  const size = Math.min(Math.max(Math.hypot(dx,dy)*0.55, (l.size+rr.size)*0.6), Math.min(W,H)*0.7);
  const roll = Math.max(-0.6, Math.min(0.6, -Math.atan2(dy,dx)));
  return {x:c.x, y:c.y, size, roll};
}

function follow(target, t) {
  if (target) {
    seen = t;
    if (!pose) pose = target;
    else for (const k in pose) pose[k] += (target[k]-pose[k])*0.35;
  } else if (t - seen > 800) pose = null;   // hold briefly through dropouts
}

// Redraw the thumbs from the camera on top of the cube, since they are in front of it.
function drawHands(r) {
  ctx.clearRect(0,0,W,H);
  if (pose) {
    ctx.save(); ctx.beginPath();
    for (const h of Object.values(hands)) {
      if (!h) continue;
      const a = toScreen(h.image[0],r), b = toScreen(h.image[9],r), radius = Math.hypot(a.x-b.x,a.y-b.y)*0.17;
      for (const [i,j] of [[2,3],[3,4]]) {
        const p = toScreen(h.image[i],r), q = toScreen(h.image[j],r);
        for (let u=0;u<=1;u+=0.2) {
          const x = p.x+(q.x-p.x)*u, y = p.y+(q.y-p.y)*u;
          ctx.moveTo(x+radius,y); ctx.arc(x,y,radius,0,7);
        }
      }
    }
    ctx.clip(); ctx.drawImage(video, r.x, r.y, r.w, r.h); ctx.restore();
  }
  if (debug) for (const [side,h] of Object.entries(hands)) {
    if (!h) continue;
    ctx.fillStyle = side==='Left' ? '#0ff' : '#f0f';
    for (const p of h.image) { const s = toScreen(p,r); ctx.fillRect(s.x-3,s.y-3,6,6); }
    const w = toScreen(h.image[0],r); ctx.font = '700 16px system-ui'; ctx.fillText(side, w.x-18, w.y+22);
  }
}

// Unfolded view so the hidden faces can be read.
function drawNet() {
  const g = $('net').getContext('2d'), s = 18;
  const place = {U:[3,0], L:[0,3], F:[3,3], R:[6,3], B:[9,3], D:[3,6]};
  const cell = {   // column,row on each face, seen from outside
    U:p=>[p[0]+1, p[2]+1], D:p=>[p[0]+1, 1-p[2]], F:p=>[p[0]+1, 1-p[1]],
    B:p=>[1-p[0], 1-p[1]], R:p=>[1-p[2], 1-p[1]], L:p=>[p[2]+1, 1-p[1]],
  };
  g.clearRect(0,0,216,162);
  for (const q of cubies) for (const [f,col] of Object.entries(q.stickers)) {
    const [cx,cy] = cell[f](q.pos);
    g.fillStyle = COLORS[col];
    g.fillRect((place[f][0]+cx)*s, (place[f][1]+cy)*s, s-2, s-2);
  }
}

function move(m, t) {
  if (timing === 'ready') { timing = 'running'; startAt = t; }
  moveLog.push({t:Math.round(t), m});
  $('last').textContent = m;
  view.turn(m, () => {
    applyMove(cubies, m); drawNet();
    if (timing === 'running' && isSolved(cubies)) {
      timing = 'off';
      $('time').textContent = ((performance.now()-startAt)/1000).toFixed(2);
      $('status').textContent = 'Solved!';
    }
  });
}

function record(t) {
  const hs = {};
  for (const [s,h] of Object.entries(hands)) if (h) hs[s] = {
    score:+h.score.toFixed(2), world:h.world.map(p=>[+p.x.toFixed(4),+p.y.toFixed(4),+p.z.toFixed(4)]),
  };
  recording.push({t:Math.round(t), hands:hs});
  while (recording.length && t - recording[0].t > 15000) recording.shift();
}

function frame(t) {
  requestAnimationFrame(frame);
  if (timing === 'running') $('time').textContent = ((t-startAt)/1000).toFixed(2);
  if (!video.videoWidth) return;
  const r = videoRect();
  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    hands = assignHands(tracker.detectForVideo(video, now), hands);
    for (const side of ['Left','Right']) {
      const h = hands[side];
      const m = detectors[side](h?.world, now, h?.score);
      if (m && pose) move(m, now);
    }
    record(now);
    follow(targetPose(r), now);
    if (timing !== 'running' && $('status').textContent !== 'Solved!')
      $('status').textContent = pose ? (timing==='ready' ? 'Timer starts on your first turn' : '') : 'Show both hands';
    drawHands(r);
  }
  view.draw(performance.now(), pose, W, H);
}

async function start() {
  $('start').disabled = true; $('start').textContent = 'Loading…'; $('error').textContent = '';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This page needs https to use the camera.');
    video.srcObject = await navigator.mediaDevices.getUserMedia({audio:false,
      video:{facingMode:{ideal:'environment'}, width:{ideal:1280}, height:{ideal:720}}});
    await video.play();
    tracker ||= await createTracker();
    $('intro').hidden = true; document.querySelector('nav').hidden = false;
    resize(); view.sync(); drawNet();
    navigator.wakeLock?.request('screen').catch(()=>{});
    requestAnimationFrame(frame);
  } catch (e) {
    video.srcObject?.getTracks().forEach(tr=>tr.stop());
    $('error').textContent = e.name === 'NotAllowedError'
      ? 'Camera access was blocked. Allow it for this site in Safari, then try again.' : `Could not start: ${e.message}`;
    $('start').disabled = false; $('start').textContent = 'Start camera';
  }
}

$('start').onclick = start;
$('reset').onclick = () => {
  cubies = createCube(); view.clear(); drawNet(); timing = 'off';
  $('time').textContent = '0.00'; $('status').textContent = ''; $('last').textContent = '';
};
$('scramble').onclick = () => {
  $('reset').onclick();
  scramble().forEach(m => applyMove(cubies, m));
  view.sync(); drawNet(); timing = 'ready';
};
$('debug').onclick = () => {
  debug = !debug;
  $('debug').setAttribute('aria-pressed', debug); $('copy').hidden = !debug;
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify({frames:recording, moves:moveLog.slice(-30)}));
    $('copy').textContent = 'Copied';
  } catch { $('copy').textContent = 'Copy failed'; }
  setTimeout(()=>$('copy').textContent='Copy recording', 1500);
};
