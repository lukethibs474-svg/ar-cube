import test from 'node:test';
import assert from 'node:assert/strict';
import {createGestures} from '../js/gestures.js';
import {gripHand, REST, app, rot} from '../sim/hand.js';
import {makeScene} from '../sim/scenes.js';

const FRAME = 20;
// keys: {Left:[[ms, pose],...], Right:[...]}, linearly interpolated. pose: finger values, twist, and tilt (whole cube).
// opts: hide(side, t) drops a hand, score, image:false leaves out the picture, spoil(side, t, points) damages a frame.
function play(keys, {hide, spoil, score=0.95, image=true}={}) {
  const gestures = createGestures(), moves = [], twisting = [], end = Math.max(...Object.values(keys).map(k => k.at(-1)[0]));
  for (let t=0; t<=end; t+=FRAME) {
    const hands = {Left:null, Right:null};
    for (const side of ['Left','Right']) {
      if (hide?.(side, t)) continue;
      const k = keys[side] || [[0,{}],[end,{}]], i = Math.max(1, k.findIndex(x => x[0] >= t)), [t0,a] = k[i-1], [t1,b] = k[i];
      const pose = {...REST, tilt:0}, u = (t-t0)/(t1-t0);
      for (const n in pose) pose[n] = (a[n]||0) + ((b[n]||0)-(a[n]||0))*u;
      let p = gripHand(side, pose).map(v => app(rot([1,0,0], pose.tilt), v));
      p = spoil?.(side, t, p) ?? p;
      hands[side] = {score, world:p.map(([x,y,z]) => ({x,y,z}))};
      if (image) hands[side].image = p.map(([x,y,z]) => ({x:.5+1.3*x/(z+.35), y:.5+.75*y/(z+.35)}));
    }
    const r = gestures(hands, t);
    moves.push(...r.moves); twisting.push({t, ...r.twisting});
  }
  return {moves, twisting};
}
const stroke = (pose, up=140) => [[0,{}],[600,{}],[600+up,pose],[660+up,pose],[880+up,{}],[1800,{}]];
const only = (side, pose, opts, up) => play({[side]:stroke(pose, up)}, opts).moves;

test('each flick fires once, the return stroke never', () => {
  assert.deepEqual(only('Right', {index:1}), ['U']);
  assert.deepEqual(only('Left',  {index:1}), ["U'"]);
  assert.deepEqual(only('Right', {ring:1, pinky:.6, middle:.3}), ["D'"]);
  assert.deepEqual(only('Left',  {ring:1, pinky:.6, middle:.3}), ['D']);
  assert.deepEqual(only('Right', {thumb:1}), ['F']);
  assert.deepEqual(only('Left',  {thumb:1}), ["F'"]);
  assert.deepEqual(only('Right', {index:1, middle:.9, ring:.3}), ['y']);
  assert.deepEqual(only('Left',  {index:1, middle:.9, ring:.3}), ["y'"]);
});
test('two quick flicks count twice', () => {
  const k = [[0,{}],[600,{}],[720,{index:1}],[900,{}],[1050,{}],[1170,{index:1}],[1350,{}],[2000,{}]];
  assert.deepEqual(play({Right:k}).moves, ['U','U']);
});
test('a wrist turn fires once and holds the cube until the wrist is back', () => {
  assert.deepEqual(only('Right', {twist:-1.2}, {}, 200), ['R']);
  assert.deepEqual(only('Right', {twist:1.2}, {}, 200), ["R'"]);
  assert.deepEqual(only('Left',  {twist:1.2}, {}, 200), ['L']);
  const {moves, twisting} = play({Left:stroke({twist:-1.2}, 200)});
  assert.deepEqual(moves, ["L'"]);
  assert.ok(!twisting.some(x => x.Right));
  assert.ok(twisting.filter(x => x.t >= 720 && x.t <= 900).every(x => x.Left));
  assert.ok(twisting.filter(x => x.t < 600 || x.t > 1200).every(x => !x.Left));
});
test('both wrists together turn the cube, but only quickly', () => {
  for (const [twist, m] of [[-1.2,'x'],[1.2,"x'"]])
    assert.deepEqual(play({Right:stroke({twist},200), Left:stroke({twist},220)}).moves, [m]);
  const slow = [[0,{}],[600,{}],[1300,{tilt:1}],[1500,{tilt:1}],[2200,{}],[2600,{}]];
  const r = play({Left:slow, Right:slow});
  assert.deepEqual(r.moves, []);
  assert.ok(!r.twisting.some(x => x.Left || x.Right));
});
test('one visible hand cannot tell a face turn from a cube turn, so it does nothing', () => {
  assert.deepEqual(only('Right', {twist:-1.2}, {hide:s => s === 'Left'}, 200), []);
  assert.deepEqual(only('Right', {index:1}, {hide:s => s === 'Left'}), ['U']);
});
test('unclear movements are ignored', () => {
  assert.deepEqual(only('Right', {index:1, middle:1, ring:1, pinky:1, thumb:.5}), []);  // fist
  assert.deepEqual(only('Right', {index:1, ring:.9}), []);                              // two fingers
  assert.deepEqual(only('Right', {index:-.6}), []);                                     // lifting a finger and putting it back
  assert.deepEqual(only('Right', {pinky:1, ring:.4}), []);
  assert.deepEqual(only('Right', {index:.25}), []);
  assert.deepEqual(play({Right:[[0,{}],[2000,{index:1}],[2500,{index:1}]]}).moves, []); // slow
});
test('short dropouts neither lose a flick nor invent one', () => {
  for (let from=560; from<=1000; from+=40)
    assert.deepEqual(only('Right', {index:1}, {hide:(s,t) => s === 'Right' && t >= from && t < from+100}), ['U'], `gap at ${from}`);
  assert.deepEqual(play({}, {hide:(s,t) => t%400 < 120}).moves, []);
});
test('coming back into view after a missed turn does not fire the opposite one', () => {
  const twist = [[0,{}],[600,{}],[800,{twist:-1.2}],[900,{twist:-1.2}],[1150,{}],[1800,{}]];
  assert.deepEqual(play({Right:twist}, {hide:(s,t) => s === 'Right' && t > 600 && t < 860}).moves, []);
  assert.deepEqual(only('Right', {index:1}, {hide:(s,t) => s === 'Right' && t > 600 && t < 800}), []);
});
test('a hand that flips or changes size for a few frames is ignored', () => {
  const flip = (s,t,p) => t >= 1000 && t < 1060 ? p.map(v => app(rot([0,1,0], 2.4), v)) : p;
  assert.deepEqual(play({Right:[[0,{}],[2000,{}]]}, {spoil:flip}).moves, []);
  const breathe = (s,t,p) => p.map(v => v.map(x => x*(1+.25*Math.sin(t/70))));
  assert.deepEqual(play({Right:[[0,{}],[2000,{}]]}, {spoil:breathe}).moves, []);
  assert.deepEqual(only('Right', {index:1}, {spoil:breathe}), ['U']);
});
test('weak tracking needs a clearer flick, and the picture is optional', () => {
  assert.deepEqual(only('Right', {index:.6}), ['U']);
  assert.deepEqual(only('Right', {index:.6}, {score:.5}), []);
  assert.deepEqual(only('Right', {index:1}, {score:.6}), ['U']);
  assert.deepEqual(only('Right', {twist:-1.2}, {image:false}, 200), ['R']);
});

// Simulated scenes with the true left and right hands.
function simulate(options) {
  const scene = makeScene(options), gestures = createGestures(), moves = [];
  for (const f of scene.frames) {
    const hands = {Left:null, Right:null};
    f.sides.forEach((s,i) => { if (s in hands) hands[s] = {image:f.result.landmarks[i], world:f.result.worldLandmarks[i], score:f.result.handedness[i][0].score}; });
    for (const m of gestures(hands, f.t).moves) moves.push({m, t:f.t});
  }
  return {moves, events:scene.events};
}
test('simulated turns while swaying are recognised', () => {
  const list = ['U',"U'",'D',"D'",'F',"F'",'R',"R'",'L',"L'",'x',"x'",'y',"y'"];
  assert.deepEqual(simulate({path:'sway', moves:list, seed:3}).moves.map(x => x.m), list);
});
test('moving the cube around fires nothing', () => {
  for (const path of ['sway','brisk','tilt','depth']) for (const faults of ['none','dropouts','recorded'])
    assert.deepEqual(simulate({path, faults, seconds:15, seed:7, fidget:.12}).moves, [], `${path}, ${faults}`);
});
