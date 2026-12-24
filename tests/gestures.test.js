import test from 'node:test';
import assert from 'node:assert/strict';
import {createDetector, createCombiner} from '../js/gestures.js';

// Synthetic hand: wrist at origin, palm length 1. curl shortens a fingertip, roll tips the knuckles.
function hand({index=0, middle=0, ring=0, thumb=0, roll=0, noise=0}={}, rand=Math.random) {
  const lm = Array.from({length:21}, ()=>({x:0,y:0,z:0}));
  const p = (i,x,y,z=0) => { const n=()=>(rand()-0.5)*noise; lm[i]={x:x+n(), y:y+n(), z:z+n()}; };
  p(9, 1, 0);
  p(8, 1.8-index, 0); p(12, 1.9-middle, 0); p(16, 1.7-ring, 0);
  p(17, 0.9, 0.4); p(5, 0.9, 0.4-0.7*Math.cos(roll), -0.7*Math.sin(roll));
  p(4, 0.9, 1.4-thumb);
  return lm;
}
// keys: [ms, pose] pairs, linearly interpolated at 30 fps.
function run(side, keys, opts={}) {
  const d = createDetector(side), out=[];
  for (let t=0; t<=keys.at(-1)[0]; t+=33) {
    const i = Math.max(1, keys.findIndex(k=>k[0]>=t)), [t0,a]=keys[i-1], [t1,b]=keys[i];
    const u = t1===t0 ? 1 : (t-t0)/(t1-t0), pose={noise:opts.noise||0};
    for (const n of ['index','middle','ring','thumb','roll']) pose[n] = (a[n]||0) + ((b[n]||0)-(a[n]||0))*u;
    const m = d(hand(pose), t, opts.score ?? 1); if (m) out.push(m);
  }
  return out;
}
const stroke = pose => [[0,{}],[400,{}],[530,pose],[700,pose],[850,{}],[1400,{}]];

test('each flick fires once, return stroke ignored', () => {
  assert.deepEqual(run('Right', stroke({index:0.5})), ['U']);
  assert.deepEqual(run('Left',  stroke({index:0.5})), ["U'"]);
  assert.deepEqual(run('Right', stroke({ring:0.45, middle:0.15})), ["D'"]);
  assert.deepEqual(run('Left',  stroke({thumb:0.4})), ["F'"]);
});
test('wrist twists fire once, return ignored', () => {
  assert.deepEqual(run('Right', stroke({roll:-1.0})), ['R']);
  assert.deepEqual(run('Right', stroke({roll:1.0})), ["R'"]);
  assert.deepEqual(run('Left',  stroke({roll:1.0})), ['L']);
  assert.deepEqual(run('Left',  stroke({roll:-1.0})), ["L'"]);
});
test('two quick flicks count twice', () => {
  const k=[[0,{}],[400,{}],[500,{index:0.5}],[650,{}],[950,{}],[1050,{index:0.5}],[1200,{}],[1600,{}]];
  assert.deepEqual(run('Right', k), ['U','U']);
});
test('unclear movements are ignored', () => {
  assert.deepEqual(run('Right', stroke({index:0.5,middle:0.5,ring:0.5,thumb:0.3})), []);  // fist
  assert.deepEqual(run('Right', stroke({index:0.5,ring:0.45})), []);                      // two fingers
  assert.deepEqual(run('Right', [[0,{}],[2000,{index:0.5}]]), []);                        // slow
  assert.deepEqual(run('Right', [[0,{}],[3000,{}]], {noise:0.04}), []);                   // jitter
  assert.deepEqual(run('Right', stroke({index:0.5}), {score:0.5}), []);                   // low confidence
});

test('two-finger flick spins the whole cube', () => {
  assert.deepEqual(run('Right', stroke({index:0.5,middle:0.45})), ['y']);
  assert.deepEqual(run('Left',  stroke({index:0.5,middle:0.45})), ["y'"]);
});
test('wrists together tip the cube, alone they turn a face', () => {
  const c = createCombiner();
  assert.deepEqual([...c(['R'],0), ...c(["L'"],60)], ['x']);
  assert.deepEqual([...c(["R'",'L'],500)], ["x'"]);
  assert.deepEqual([...c(['R'],1000), ...c([],1100), ...c([],1200)], ['R']);
});
