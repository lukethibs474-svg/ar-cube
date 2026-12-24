// A jointed pair of virtual hands gripping a cube. Units are metres, camera axes: x right, y down, z away.
export const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], len=a=>Math.hypot(...a), unit=a=>mul(a,1/len(a));
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const rot=(axis,t)=>{const [x,y,z]=unit(axis),c=Math.cos(t),s=Math.sin(t),C=1-c;
  return [[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]];};
export const app=(M,v)=>M.map(r=>dot(r,v));
export const mm=(A,B)=>A.map(r=>[0,1,2].map(j=>r[0]*B[0][j]+r[1]*B[1][j]+r[2]*B[2][j]));
const D=Math.PI/180;
const FINGERS=[ // knuckle (along, sideways), bone lengths
  [[.092,.028],[.045,.026,.022]], [[.095,.006],[.050,.030,.024]],
  [[.088,-.014],[.045,.028,.023]], [[.078,-.032],[.035,.021,.020]]];
export const REST={index:0,middle:0,ring:0,pinky:0,thumb:0,twist:0,off:0};

// act: finger values are 0 (resting on the cube) to 1 (fully flicked); twist is radians about the cube's x axis;
// off is how far the hand has pulled away sideways, in metres.
// style: elevation of the fingers and how far they come in from the side (radians), size of the hand,
// apart: how far beyond a real grip the hand stays from the middle, in metres.
export function gripHand(side, act=REST, style={elev:.35,yaw:.2,scale:1}) {
  const a=unit([Math.sin(style.yaw),-Math.sin(style.elev),Math.cos(style.elev)]);
  let n=[1,0,0]; n=unit(sub(n,mul(a,dot(n,a)))); const k=cross(n,a);
  const at=(x,y,z)=>add(add(mul(a,x),mul(k,y)),mul(n,z));
  const p=[at(0,0,0)];
  const t=act.thumb;                        // shape measured from real open hands: thumb wide, fingers nearly straight
  p.push(at(.030,.022,.010),at(.060,.038,.016),at(.090,.049-.016*t,.024),at(.114,.055-.045*t,.028));
  FINGERS.forEach(([[x,y],bones],i)=>{
    const f=[act.index,act.middle,act.ring,act.pinky][i]; let ang=0, q=[x,y,0]; p.push(at(...q));
    [8+50*f,14+50*f,14+30*f].forEach((d,j)=>{ang+=d*D;q=[q[0]+bones[j]*Math.cos(ang),y,q[2]+bones[j]*Math.sin(ang)];p.push(at(...q));});
  });
  const c=at(.10,0,.045), T=rot([1,0,0],act.twist);
  return p.map(v=>{v=app(T,mul(sub(v,c),style.scale));v=[v[0]-(act.off||0)-(style.apart||0),v[1],v[2]];return side==='Left'?v:[-v[0],v[1],v[2]];});
}
