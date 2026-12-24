import test from 'node:test';
import assert from 'node:assert/strict';
import {handPose} from '../js/pose.js';

const rect = {x:0, y:0, w:400, h:800};
// A hand at screen position (cx,cy), knuckles upright unless tipped toward the camera.
function hand(cx, cy, {tip=0, zoom=1}={}) {
  const world = Array.from({length:21}, ()=>({x:0,y:0,z:0}));
  world[5]={x:0, y:-0.04*Math.cos(tip), z:-0.04*Math.sin(tip)};
  world[17]={x:0, y:0.04*Math.cos(tip), z:0.04*Math.sin(tip)};
  world[9]={x:0.09,y:0,z:0}; world[2]={x:0.02,y:-0.03,z:0}; world[1]={x:0.01,y:-0.01,z:0};
  const image = world.map(p => ({x:(cx+p.x*1000*zoom)/rect.w, y:(cy+p.y*1000*zoom)/rect.h}));
  return {world, image};
}
const near = (a,b,e=0.05) => assert.ok(Math.abs(a-b)<=e, `${a} != ${b}`);
const two = (opts={}, dx=0, dy=0) => handPose({Left:hand(100+dx,400+dy,opts), Right:hand(220+dx,400+dy,opts)}, rect);

test('level hands give a level cube that moves with them', () => {
  const a = two(), b = two({}, 50, -30);
  near(a.across[0],1); near(a.up[1],1); near(a.front[2],1);
  near(b.x-a.x,50,0.01); near(b.y-a.y,-30,0.01); near(a.size,63,0.5);
});
test('closer hands make a bigger cube', () => near(two({zoom:1.5}).size/two().size, 1.5));
test('tipping both wrists tips the cube', () => {
  const p = two({tip:0.6}); near(p.up[2], Math.sin(0.6)); near(p.up[1], Math.cos(0.6));
});
test('one wrist turning does not drag the cube', () => {
  const p = handPose({Left:hand(100,400), Right:hand(220,400,{tip:1.1})}, rect, [0,1,0]);
  near(p.up[1],1);
});
test('raising one hand rolls the cube', () => {
  const p = handPose({Left:hand(100,430), Right:hand(220,370)}, rect);
  assert.ok(p.across[1] > 0.3);
});
test('one hand is enough to hold it', () => {
  const p = handPose({Left:null, Right:hand(200,300)}, rect);
  assert.ok(p && Math.hypot(p.x-200, p.y-300) < p.size);
});
