// The first version of the app's tracking code, kept as the baseline the simulator compares against.
import {createDetector, createCombiner} from './old/gestures.js';
import {handPose} from './old/pose.js';
function assignHands(result, previous) {
  const hands=(result.landmarks||[]).map((image,i)=>({image,world:result.worldLandmarks[i],score:result.handedness[i]?.[0]?.score??0}));
  const out={Left:null,Right:null};
  if(hands.length>=2){hands.sort((a,b)=>a.image[0].x-b.image[0].x);[out.Left,out.Right]=hands;}
  else if(hands.length===1){const w=hands[0].image[0];const d=s=>previous[s]?Math.hypot(w.x-previous[s].image[0].x,w.y-previous[s].image[0].y):Infinity;
    out[d('Left')===d('Right')?(w.x<.5?'Left':'Right'):(d('Left')<d('Right')?'Left':'Right')]=hands[0];}
  return out;
}
export function createOldEngine(){
  const combine=createCombiner(), det={Left:createDetector('Left'),Right:createDetector('Right')};
  let hands={Left:null,Right:null}, pose=null, seen=-1e9;
  return {step(result,t,rect){
    hands=assignHands(result,hands);
    const found=['Left','Right'].map(s=>det[s](hands[s]?.world,t,hands[s]?.score)).filter(Boolean), moves=combine(found,t).filter(()=>pose);
    const target=handPose(hands,rect,pose?.up);
    if(!target){if(t-seen>600)pose=null;} else {seen=t; if(!pose)pose=target; else {
      const k=Math.min(.9,.3+3*Math.hypot(target.x-pose.x,target.y-pose.y)/target.size);
      for(const n of ['x','y'])pose[n]+=(target[n]-pose[n])*k; pose.size+=(target.size-pose.size)*.25;
      for(const n of ['across','up','front'])pose[n]=pose[n].map((v,i)=>v+(target[n][i]-v)*.45);}}
    // The renderer squared the axes up before drawing, so do the same for a fair comparison.
    let p=null; if(pose){const u=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l);},c=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
      const x=u(pose.across),z=u(c(x,pose.up));p={x:pose.x,y:pose.y,size:pose.size,across:x,up:c(z,x),front:z};}
    return {hands,moves,pose:p};
  }};
}
