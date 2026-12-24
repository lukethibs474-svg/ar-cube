// node sim/run.mjs [old|new|both] [seeds] [name filter]
import {makeScene, ACTIONS, rng} from './scenes.js';
import {trouble} from './trouble.js';
import {score} from './score.js';
const [which='both',n='6',only='']=process.argv.slice(2);
const engines={};
if(which!=='new') engines.old=(await import('./old-engine.js')).createOldEngine;
if(which!=='old') engines.new=(await import('../js/engine.js')).createEngine;
const all=Object.keys(ACTIONS), shuffle=s=>{const g=rng(s);return [...all,...all].map(m=>[g.u(),m]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);};
export const SUITE={
  'still':s=>({path:'still',seed:s}), 'sway':s=>({path:'sway',seed:s}), 'brisk':s=>({path:'brisk',seed:s}),
  'depth':s=>({path:'depth',seed:s}), 'tilt':s=>({path:'tilt',seed:s}),
  'still, hands drop out':s=>({path:'still',faults:'dropouts',seed:s}), 'sway, hands drop out':s=>({path:'sway',faults:'dropouts',seed:s}),
  'still, as recorded':s=>({path:'still',faults:'recorded',seconds:20,seed:s}), 'sway, as recorded':s=>({path:'sway',faults:'recorded',seconds:20,seed:s}),
  'turns, held still':s=>({moves:shuffle(s),seed:s}), 'turns while swaying':s=>({path:'sway',moves:shuffle(s),seed:s}),
  'turns back and forth':s=>({moves:shuffle(s),seed:s,held:true}),
  'turns, hands drop out':s=>({path:'sway',faults:'dropouts',moves:shuffle(s),seed:s}), 'turns, as recorded':s=>({path:'sway',faults:'recorded',moves:shuffle(s),seed:s}),
  'moving only, 10 min':s=>({path:['sway','brisk','tilt','depth'][s%4],faults:s%3===2?'dropouts':'none',seconds:600/Number(n),seed:s+50,fidget:.12}),
  'brisk, as recorded':s=>({path:'brisk',faults:'recorded',seconds:20,seed:s}), 'tilt, as recorded':s=>({path:'tilt',faults:'recorded',seconds:20,seed:s}),
  'turns while brisk':s=>({path:'brisk',moves:shuffle(s),seed:s}), 'turns while tilting':s=>({path:'tilt',moves:shuffle(s),seed:s}),
  ...Object.fromEntries(['flipped','oneByOne','elsewhere','crossing','rotated','hitches','slow','broken','wobbly'].map(k=>['trouble: '+k,s=>({path:'sway',seconds:20,seed:s,trouble:k})])),
  'trouble: turns at 10 fps':s=>({path:'sway',moves:shuffle(s),seed:s,trouble:'slow'}),
};
const names=Object.keys(SUITE).filter(k=>k.includes(only));
if(process.env.SIM_SCENE===undefined){            // parent: one process per scene, a few at a time
  const {execFile}=await import('node:child_process'), {cpus}=await import('node:os');
  const out=[]; let next=0;
  const work=async()=>{while(next<names.length){const i=next++;
    out[i]=await new Promise((ok,bad)=>execFile(process.execPath,[process.argv[1],which,n,only],{env:{...process.env,SIM_SCENE:names[i]},maxBuffer:1e8},(e,o)=>e?bad(e):ok(JSON.parse(o))));}};
  await Promise.all(Array.from({length:Math.max(1,cpus().length-1)},work));
  if(process.env.WHY) for(const r of out.flat()) console.log(r.scene,'|',r.engine,'| missed',r.missed,'| wrong',r.wrong);
  console.table(out.flat().map(({missed,wrong,...r})=>r));
} else {
  const name=process.env.SIM_SCENE, rows=[];
  for(const [e,create] of Object.entries(engines)){
    const r=[];for(let s=1;s<=Number(n);s++){const o=SUITE[name](s), scene=makeScene(o); r.push(score(create(),o.trouble?trouble(o.trouble,scene,s):scene));}
    const max=k=>Math.max(...r.map(x=>x[k])).toFixed(1), sum=k=>r.reduce((a,x)=>a+x[k],0), avg=k=>(sum(k)/r.length).toFixed(1);
    rows.push({scene:name,engine:e,'jump% p99':max('jump'),'max':max('jumpMax'),'size% p99':max('size'),'rot° p99':max('turn'),'shake%':max('shake'),'shake°':max('shakeTurn'),'drift%':avg('drift'),'drift°':avg('angDrift'),lag:avg('lag'),'away%':avg('away'),'askew°':avg('askew'),swaps:sum('swaps'),'gone%':avg('missing'),
      turns:sum('asked')?`${sum('hit')}/${sum('asked')}`:'',extra:sum('false'),wrongs:r.flatMap(x=>x.wrong).length,crash:sum('crashes'),missed:r.flatMap(x=>x.miss).join(' '),wrong:r.flatMap(x=>x.wrong).join(' ')});
  }
  console.log(JSON.stringify(rows));
}
