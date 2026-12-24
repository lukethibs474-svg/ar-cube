import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../js/engine.js';
import {makeScene} from '../sim/scenes.js';

function play(options) {
  const scene = makeScene(options), engine = createEngine(), moves = [], poses = []; let live = 0;
  for (const f of scene.frames) {
    const out = engine.step(f.result, f.t, scene.view);
    moves.push(...out.moves); poses.push(out.pose);
    if (out.layer && Math.abs(out.layer.angle) > 0.2 && Math.abs(out.layer.angle) < 1.3) live++;
  }
  return {moves, poses, live, scene};
}

for (const [move, how] of [['U','right finger pulls the top'], ["U'",'left finger pulls the top'], ['D','left finger pulls the bottom'],
  ["D'",'right finger pulls the bottom'], ['R','right hand swings up'], ["R'",'right hand swings down'], ['L','left hand swings down'], ["L'",'left hand swings up'],
  ['F','right thumb pushes down'], ["F'",'left thumb pushes down']])
  test(`${how}: ${move}, part-way first, and nothing when the hand comes back`, () => {
    const {moves, live} = play({moves:[move,move], seed:2});
    assert.deepEqual(moves, [move,move]);
    assert.ok(live > 2, 'the layer should be seen part-way');
  });

test('turning back while still holding undoes the turn', () => {
  assert.deepEqual(play({moves:['R'], held:true, seed:21}).moves, ['R',"R'"]);
});

test('hands that hold still or carry the cube about turn nothing', () => {
  for (const path of ['still','sway','depth','tilt','brisk']) for (const seed of [1,2,3])
    assert.deepEqual(play({path, seed, seconds:15, fidget:0.12}).moves, [], `${path} ${seed}`);
});

test('the cube stays midway between the fingertips and keeps its size', () => {
  const {poses, scene} = play({path:'sway', seed:4, seconds:8}), TIPS = [4,8,12,16,20];
  const settled = poses.slice(120);
  scene.frames.slice(120).forEach((f,n) => {
    const all = f.result.landmarks.flatMap(h => TIPS.map(i => [h[i].x*scene.view.w, h[i].y*scene.view.h]));
    const mid = [0,1].map(k => all.reduce((s,p) => s+p[k],0)/all.length), p = settled[n];
    assert.ok(Math.hypot(p.x-mid[0], p.y-mid[1]) < p.size*0.6);
  });
  const sizes = settled.map(p => p.size); assert.ok(Math.max(...sizes)/Math.min(...sizes) < 1.15);
});

test('no hands, no cube; and nothing turns while the hands are gone', () => {
  const engine = createEngine(), none = {landmarks:[], worldLandmarks:[], handedness:[]};
  for (let t = 0; t < 2000; t += 33) { const o = engine.step(none, t, {x:0,y:0,w:720,h:1280}); assert.equal(o.pose, null); assert.deepEqual(o.moves, []); }
});
