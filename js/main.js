import {createCube, applyMove, isSolved, scramble, COLORS} from './cube.js';
import {createEngine} from './engine.js';
import {createTracker} from './tracking.js';
import {createRenderer} from './render.js';
import {createRecorder} from './recorder.js';
import {createGuide} from './guide.js';

const $ = id => document.getElementById(id);
const video = $('video'), over = $('over'), ctx = over.getContext('2d');
const recorder = createRecorder();
let cubies = createCube(), W = 0, H = 0;
const view = createRenderer($('cube'), () => cubies);
let engine = createEngine(), hands = {Left:null, Right:null}, pose = null, layer = null, wide = true, lastVideoTime = -1, tracker, guide = null;
const seen = {Left:0, Right:0};
let timing = 'off', startAt = 0, debug = false, solved = false;

function resize() {
  W = innerWidth; H = innerHeight;
  const r = Math.min(devicePixelRatio,2);
  over.width = W*r; over.height = H*r; ctx.setTransform(r,0,0,r,0,0);
  view.resize(W,H);
}
addEventListener('resize', resize);

// Same place as object-fit: contain. Cropping the sides would cut off the hands.
function videoRect() {
  const s = Math.min(W/video.videoWidth, H/video.videoHeight), w = video.videoWidth*s, h = video.videoHeight*s;
  return {x:(W-w)/2, y:(H-h)/2, w, h};
}
const toScreen = (p,r) => ({x:r.x+p.x*r.w, y:r.y+p.y*r.h});

// Fingers in front of the cube are drawn again from the camera on top of it; the cube hides the ones behind.
function drawHands(r, out) {
  ctx.clearRect(0,0,W,H);
  if (pose) {
    const unit = pose.size/3;
    ctx.save(); ctx.beginPath();
    for (const {thumb, joints} of out.fingers) for (let i=0;i<joints.length-1;i++) {
      if (!thumb) continue;                       // thumbs are on the near side of the cube, fingers on the far side
      const a = joints[i], b = joints[i+1];
      for (let u=0;u<=1;u+=0.125) {
        const x = a.x+(b.x-a.x)*u, y = a.y+(b.y-a.y)*u, radius = unit*0.42;
        ctx.moveTo(x+radius,y); ctx.arc(x,y,radius,0,7);
      }
    }
    ctx.clip(); ctx.drawImage(video, r.x, r.y, r.w, r.h); ctx.restore();
    // A soft glow where a finger touches, since it cannot be felt.
    for (const p of out.touching) {
      const g = ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,unit*0.6);
      g.addColorStop(0,'rgba(255,255,255,.55)'); g.addColorStop(1,'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(p.x-unit,p.y-unit,unit*2,unit*2);
    }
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
  solved = false;
  if (timing === 'ready') { timing = 'running'; startAt = t; }
  recorder.note(t, {move:m}); guide?.move(m);
  $('last').textContent = m;
  applyMove(cubies, m); view.sync(); drawNet();
  if (timing === 'running' && isSolved(cubies)) {
    timing = 'off';
    $('time').textContent = ((t-startAt)/1000).toFixed(2);
    $('status').textContent = 'Solved!'; solved = true;
  }
}

// What to tell the user about their hands.
function handHint(now) {
  for (const s of ['Left','Right']) if (hands[s]) seen[s] = now;
  const gone = ['Left','Right'].filter(s => now - seen[s] > 900);
  if (gone.length === 2) return 'Show both hands';
  if (gone.length === 1) return `Move your ${gone[0].toLowerCase()} hand into view`;
  return timing === 'ready' ? 'Timer starts on your first turn' : '';
}

function runGuide(now) {
  const g = guide.tick(now);
  if (g.started) recorder.note(now, {want:g.started.want ?? 'none'});
  if (!g.done) return void ($('status').textContent = g.text);
  const list = $('results').querySelector('ul');
  list.replaceChildren(...guide.results.map(r => {
    const li = document.createElement('li');
    li.textContent = `${r.ok ? '✓' : '✗'} ${r.say}${r.ok ? '' : r.got.length ? `: read as ${r.got.join(' ')}` : ': not seen'}`;
    return li;
  }));
  $('score').textContent = `${guide.results.filter(r => r.ok).length} of ${guide.results.length} read correctly`;
  $('results').hidden = false; guide = null;
}

function frame(t) {
  requestAnimationFrame(frame);
  if (timing === 'running') $('time').textContent = ((t-startAt)/1000).toFixed(2);
  if (!video.videoWidth) return;
  const r = videoRect();
  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    const out = engine.step(tracker.detectForVideo(video, now), now, r);
    ({hands, pose, layer} = out);
    if (out.whole.length) { out.whole.forEach(m => applyMove(cubies, m)); view.sync(); drawNet(); }
    for (const m of out.moves) move(m, now);
    if ($('results').hidden) recorder.frame(now, hands, pose);   // keep a finished test as it was
    if (guide) runGuide(now);
    else if (!solved || handHint(now)) $('status').textContent = handHint(now);
    drawHands(r, out);
    view.draw(pose, layer, W, H);
  }
}

// The wide (0.5x) lens fits both whole hands in the picture, which matters more than anything else for tracking.
// Its name is only known once the camera has been allowed, so the normal one opens first.
async function openCamera() {
  const open = v => navigator.mediaDevices.getUserMedia({audio:false, video:{...v, width:{ideal:1280}, height:{ideal:720}}});
  const stop = () => video.srcObject?.getTracks().forEach(tr => tr.stop());
  stop(); video.srcObject = await open({facingMode:{ideal:'environment'}});
  const lens = (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === 'videoinput' && /ultra.?wide/i.test(d.label));
  if (wide && lens) {
    stop();
    try { video.srcObject = await open({deviceId:{exact:lens.deviceId}}); }
    catch { wide = false; video.srcObject = await open({facingMode:{ideal:'environment'}}); }
  }
  $('lens').hidden = !lens; $('lens').textContent = wide ? '0.5x' : '1x';
  await video.play();
}

async function start() {
  $('start').disabled = true; $('start').textContent = 'Loading…'; $('error').textContent = '';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This page needs https to use the camera.');
    await openCamera();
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
  cubies = createCube(); view.sync(); drawNet(); timing = 'off'; solved = false;
  $('time').textContent = '0.00'; $('status').textContent = ''; $('last').textContent = '';
};
$('scramble').onclick = () => {
  $('reset').onclick();
  scramble().forEach(m => applyMove(cubies, m));
  view.sync(); drawNet(); timing = 'ready';
};
$('lens').onclick = async () => {
  wide = !wide; $('lens').disabled = true;
  try { await openCamera(); engine = createEngine(); } catch (e) { $('status').textContent = `Camera: ${e.message}`; }
  $('lens').disabled = false;
};
$('debug').onclick = () => {
  debug = !debug;
  $('debug').setAttribute('aria-pressed', debug); $('share').hidden = $('test').hidden = !debug;
};
$('test').onclick = () => { $('results').hidden = true; recorder.keepAll(true); guide = createGuide(); };
$('close').onclick = () => { $('results').hidden = true; recorder.keepAll(false); };

// Opens the share sheet with a small text file; copies the text where sharing files is not possible.
async function share(button) {
  const label = button.textContent, r = videoRect();
  const text = recorder.text({w:W, h:H, video:[video.videoWidth, video.videoHeight], rect:[r.x,r.y,r.w,r.h].map(Math.round)});
  const file = new File([text], 'cube-recording.txt', {type:'text/plain'});
  try {
    if (navigator.canShare?.({files:[file]})) await navigator.share({files:[file]});
    else { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; }
  } catch (e) { if (e.name !== 'AbortError') button.textContent = 'Could not share'; }
  setTimeout(() => button.textContent = label, 1500);
}
$('share').onclick = $('share2').onclick = e => share(e.currentTarget);
