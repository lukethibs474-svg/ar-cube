import test from 'node:test';
import assert from 'node:assert/strict';
import {createGrip} from '../js/grip.js';
import {makeScene, ACTIONS} from '../sim/scenes.js';
import {trouble} from '../sim/trouble.js';

const AX=['across','up','front'];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,(AX.reduce((s,k)=>s+dot(a[k],b[k]),0)-1)/2)))*180/Math.PI;
const UPRIGHT={across:[1,0,0],up:[0,1,0],front:[0,0,1]};
const off=(p,f)=>Math.hypot(p.x-f.true.x,p.y-f.true.y)/f.true.size;

// Plays a simulated scene with the sides known. show(t, side) says which hands the camera sees.
function play(scene, {show=()=>true, rect=()=>scene.view}={}) {
  const grip=createGrip();
  return scene.frames.map(f=>{
    const hands={Left:null,Right:null}, r=f.result;
    f.sides.forEach((s,i)=>{ if (s!=='ghost' && show(f.t,s)) hands[s]={image:r.landmarks[i],world:r.worldLandmarks[i],score:r.handedness[i][0].score}; });
    return {t:f.t, f, p:structuredClone(grip(hands,f.t,rect(f.t),{}))};
  });
}
const biggestStep=rows=>Math.max(...rows.slice(1).map((r,i)=>Math.hypot(r.p.x-rows[i].p.x,r.p.y-rows[i].p.y)/r.p.size));

test('no hands, no cube; the first sight of a hand shows one', () => {
  const grip=createGrip(), {frames,view}=makeScene({seconds:1});
  assert.equal(grip({Left:null,Right:null},0,view,{}), null);
  const r=frames[0].result, i=frames[0].sides.indexOf('Right');
  const p=grip({Left:null,Right:{image:r.landmarks[i],world:r.worldLandmarks[i],score:.95}},20,view,{});
  assert.ok(off(p,frames[0])<.6);
});
test('it sits upright between still hands, with square axes', () => {
  for (const {f,p} of play(makeScene({seconds:4,seed:2})).slice(60)) {
    assert.ok(off(p,f)<.25); assert.ok(angle(p,UPRIGHT)<8); assert.ok(p.size>.75*f.true.size && p.size<1.4*f.true.size);
    assert.ok(Math.abs(dot(p.across,p.up))<1e-6 && Math.abs(dot(p.front,p.front)-1)<1e-6);
  }
});
test('either hand alone carries it, without a jump at the handover', () => {
  const rows=play(makeScene({path:'sway',seconds:9,seed:3}),{show:(t,s)=>t<2000||(t<5000?s==='Left':s==='Right')}).slice(80);
  for (const {f,p} of rows) assert.ok(off(p,f)<.4, `${off(p,f)} at ${f.t}`);
  assert.ok(biggestStep(rows)<.07);
});
test('one hand can tilt it to look at another face', () => {
  const rows=play(makeScene({path:'tilt',seconds:9,seed:5}),{show:(t,s)=>t<1500||s==='Right'}).slice(90);
  assert.ok(Math.max(...rows.map(r=>angle(r.p,UPRIGHT)))>30);
});
test('it waits in place while both hands are gone, then eases back; after a long absence it goes', () => {
  const rows=play(makeScene({path:'sway',seconds:14,seed:4}),{show:t=>t<2000||(t>3000&&t<5000)});
  const at=t=>rows.find(r=>r.t>=t).p;
  assert.ok(Math.hypot(at(2900).x-at(2500).x,at(2900).y-at(2500).y)<2);
  assert.ok(biggestStep(rows.filter(r=>r.t>2000&&r.t<5000))<.07);
  assert.equal(at(13500), null);
});
test('turning faces does not leave it tilted or drag it away', () => {
  const rows=play(makeScene({moves:Object.keys(ACTIONS),seed:1})).slice(90);
  for (const {f,p} of rows) { assert.ok(angle(p,UPRIGHT)<20, `${angle(p,UPRIGHT)} at ${f.t}`); assert.ok(off(p,f)<.4, `${off(p,f)} at ${f.t}`); }
});
test('turning the phone keeps it in the hands', () => {
  const rows=play(makeScene({seconds:5,seed:2}),{rect:t=>t<2500?{x:0,y:0,w:720,h:1280}:{x:50,y:20,w:1440,h:2560}});
  const last=rows.at(-1); assert.ok(Math.hypot(last.p.x-50-2*last.f.true.x,last.p.y-20-2*last.f.true.y)<.25*2*last.f.true.size);
});
test('hands that never keep still are gripped all the same', () => {
  for (const seed of [21,22,25]) for (const {f,p} of play(makeScene({path:'brisk',seconds:12,seed})).slice(90)) assert.ok(angle(p,f.true)<50, `${angle(p,f.true)} at ${f.t}, seed ${seed}`);
});
test('a palm seen back to front for seconds does not push the cube out of the hands', () => {
  for (const seed of [21,22,23]) for (const {f,p} of play(trouble('flipped',makeScene({path:'sway',seconds:15,seed}),seed-20)).slice(90)) assert.ok(off(p,f)<.35, `${off(p,f)} at ${f.t}, seed ${seed}`);
});
test('after a stall or a while out of view it is soon back in the hands', () => {
  const rows=play(trouble('elsewhere',makeScene({path:'sway',seconds:15,seed:3}),3)); let since=0;
  for (const {f,p,t} of rows) { if (!f.sides.length) since=t; else if (t>2000 && t-since>700) assert.ok(off(p,f)<.4, `${off(p,f)} at ${t}`); }
});
