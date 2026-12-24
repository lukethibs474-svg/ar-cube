import {handPose} from './pose.js';
// Placeholder: the first version's placement and smoothing.
export function createGrip() {
  let pose=null, seen=-1e9;
  return function grip(hands, t, rect, twisting={}) {
    const target=handPose(hands, rect, pose?.up);
    if (!target) { if (t-seen>600) pose=null; return pose; }
    seen=t; if (!pose) return pose=target;
    const k=Math.min(0.9, 0.3+3*Math.hypot(target.x-pose.x,target.y-pose.y)/target.size);
    for (const n of ['x','y']) pose[n]+=(target[n]-pose[n])*k;
    pose.size+=(target.size-pose.size)*0.25;
    for (const n of ['across','up','front']) pose[n]=pose[n].map((v,i)=>v+(target[n][i]-v)*0.45);
    return pose;
  };
}
