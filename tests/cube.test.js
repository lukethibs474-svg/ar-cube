import test from 'node:test';
import assert from 'node:assert/strict';
import {createCube, applyMove, isSolved, scramble, invert, FACES} from '../js/cube.js';

const snap = c => c.map(q=>q.pos.join()+JSON.stringify(Object.entries(q.stickers).sort())).sort().join();
const moves = Object.keys(FACES).flatMap(f=>[f, f+"'"]);

test('every move has order four and an inverse', () => {
  for (const m of moves) {
    const c = createCube(), start = snap(c);
    applyMove(c,m); assert.ok(!isSolved(c)); applyMove(c,invert(m)); assert.equal(snap(c), start);
    for (let i=0;i<4;i++) applyMove(c,m);
    assert.equal(snap(c), start);
  }
});
test('U sends the front stickers to the left', () => {
  const c = applyMove(createCube(),'U');
  assert.equal(c.find(q=>q.pos.join()==='-1,1,0').stickers.L, 'F');
});
test('R sends the front stickers to the top', () => {
  const c = applyMove(createCube(),'R');
  assert.equal(c.find(q=>q.pos.join()==='1,1,0').stickers.U, 'F');
});
test("sexy move repeated six times is identity", () => {
  const c = createCube();
  for (let i=0;i<6;i++) for (const m of ['R','U',"R'","U'"]) applyMove(c,m);
  assert.ok(isSolved(c));
});
test('scramble undone solves', () => {
  const c = createCube(), s = scramble(25);
  s.forEach(m=>applyMove(c,m));
  [...s].reverse().forEach(m=>applyMove(c,invert(m)));
  assert.ok(isSolved(c));
});
test('whole cube rotations keep it solved', () => {
  for (const m of ['x',"x'",'y',"y'"]) assert.ok(isSolved(applyMove(createCube(), m)));
  const c = applyMove(createCube(), 'y');
  assert.equal(c.find(q=>q.pos.join()==='-1,0,0').stickers.L, 'F');
});
