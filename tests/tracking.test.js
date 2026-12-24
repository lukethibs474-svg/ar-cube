import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssigner, looksLeft} from '../js/tracking.js';
import {makeScene} from '../sim/scenes.js';
import {gripHand} from '../sim/hand.js';

const world = side => gripHand(side).map(([x,y,z]) => ({x,y,z}));
// A gripping hand drawn at (x,y) in the picture.
const hand = (side, x, y=0.5, score=0.9) => ({score, world:world(side), image:world(side).map(p => ({x:x+p.x*3, y:y+p.y*3, z:0}))});
const result = hands => ({landmarks:hands.map(h=>h.image), worldLandmarks:hands.map(h=>h.world),
  handedness:hands.map(h=>[{score:h.score, categoryName:'Left'}])});
// Feeds a list of frames 20 ms apart and returns the last answer.
function play(assign, from, n, frame) { let o; for (let i=0;i<n;i++) o = assign(result(frame(i)), from+i*20); return o; }

function swaps(options) {
  const assign = createAssigner(); let n = 0;
  for (const f of makeScene(options).frames) {
    const o = assign(f.result, f.t);
    for (const s of ['Left','Right']) {
      const i = o[s] ? f.result.landmarks.indexOf(o[s].image) : -1;
      if (i >= 0 && f.sides[i] !== 'ghost' && f.sides[i] !== s) n++;
    }
  }
  return n;
}

test('left and right hands look different', () => {
  assert.ok(looksLeft(world('Left')) > 0.3);
  assert.ok(looksLeft(world('Right')) < -0.3);
});

test('hands are told apart whatever order and label they come with', () => {
  const l = hand('Left',0.35), r = hand('Right',0.65), o = createAssigner()(result([r,l]), 0);
  assert.equal(o.Left.image, l.image);
  assert.equal(o.Right.image, r.image);
  assert.deepEqual(createAssigner()({landmarks:[],worldLandmarks:[],handedness:[]}, 0), {Left:null, Right:null});
});

test('a false second copy of a hand is ignored, and does not relabel it', () => {
  const assign = createAssigner(), l = hand('Left',0.35);
  play(assign, 0, 20, () => [l, hand('Right',0.65)]);
  play(assign, 400, 20, () => [l]);
  const both = play(assign, 800, 4, () => [hand('Left',0.37,0.5,0.6), l]);
  assert.equal(both.Left.image, l.image);
  assert.equal(both.Right, null);
  assert.equal(play(assign, 880, 5, () => [l]).Left.image, l.image);
});

test('a hand that was labelled wrongly is put right soon after the other appears', () => {
  // A right-looking detection far to the right: labelled Right. It is really the left hand.
  const assign = createAssigner(), first = {...hand('Left',0.7), world:world('Right')};
  assert.ok(play(assign, 0, 10, () => [first]).Right);
  const l = hand('Left',0.6), r = hand('Right',0.9), o = play(assign, 200, 20, () => [l,r]);
  assert.equal(o.Left.image, l.image);
  assert.equal(o.Right.image, r.image);
});

test('a hand that comes back keeps its label', () => {
  const assign = createAssigner(), l = hand('Left',0.4), r = hand('Right',0.7);
  play(assign, 0, 20, () => [l,r]);
  play(assign, 400, 20, () => []);
  assert.ok(play(assign, 800, 1, () => [r]).Right);
  assert.ok(play(assign, 820, 1, () => [l]).Left);
});

test('no swaps while the cube tilts, hands drop out or ghosts appear', () => {
  for (const seed of [1,2,3]) {
    assert.equal(swaps({path:'tilt', seed}), 0);
    assert.equal(swaps({path:'sway', faults:'dropouts', seed}), 0);
    assert.equal(swaps({path:'sway', faults:'recorded', seed}), 0);
  }
});

test('results with holes in them are skipped', () => {
  const assign=createAssigner(), bad=v=>Array.from({length:21},()=>({x:v,y:v,z:v})), label=[[{score:.9}]];
  for (const r of [null, {}, {landmarks:[bad(NaN)],worldLandmarks:[bad(0)],handedness:label}, {landmarks:[bad(.5)],worldLandmarks:[bad(0)],handedness:label}, {landmarks:[bad(.5)]}])
    assert.deepEqual(assign(r,0), {Left:null,Right:null});
});
