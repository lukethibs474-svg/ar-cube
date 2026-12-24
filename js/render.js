import * as THREE from '../vendor/three.module.min.js';
import {COLORS, parseMove} from './cube.js';

const ORDER = ['R','L','U','D','F','B'];   // BoxGeometry material order
const TURN_MS = 130;

export function createRenderer(canvas, getCubies) {
  const renderer = new THREE.WebGLRenderer({canvas, alpha:true, antialias:true});
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 20000);
  const root = new THREE.Group(), pivot = new THREE.Group();
  root.add(pivot); scene.add(root);

  const geometry = new THREE.BoxGeometry(0.96,0.96,0.96);
  const meshes = getCubies().map(() => {
    const m = new THREE.Mesh(geometry, ORDER.map(()=>new THREE.MeshBasicMaterial({transparent:true, opacity:0.94})));
    root.add(m); return m;
  });

  // Sticker colours with a dark border drawn into a texture.
  const textures = new Map();
  function texture(color) {
    if (!textures.has(color)) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#141414'; g.fillRect(0,0,64,64);
      if (color) { g.fillStyle = color; g.beginPath(); g.roundRect(5,5,54,54,9); g.fill(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      textures.set(color, t);
    }
    return textures.get(color);
  }

  function sync() {
    getCubies().forEach((q,i) => {
      const m = meshes[i];
      root.add(m); m.position.set(...q.pos); m.rotation.set(0,0,0);
      ORDER.forEach((f,k) => {
        m.material[k].map = texture(q.stickers[f] ? COLORS[q.stickers[f]] : null);
        m.material[k].needsUpdate = true;
      });
    });
    pivot.rotation.set(0,0,0);
  }

  const basis = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, -0.3, 0));
  let anim = null;
  const queue = [];
  function resize(w,h) {
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    renderer.setSize(w,h,false);
    camera.aspect = w/h;
    camera.position.z = h/2/Math.tan(THREE.MathUtils.degToRad(camera.fov/2)); // 1 unit = 1px at z=0
    camera.updateProjectionMatrix();
  }

  return {
    resize, sync,
    clear() { queue.length = 0; anim = null; sync(); },
    // apply() updates the cube state once the animation finishes.
    turn(move, apply) { queue.push({move, apply}); },
    draw(t, pose, w, h) {
      if (!anim && queue.length) {
        anim = {...queue.shift(), start:t};
        const {axis, layer} = parseMove(anim.move);
        getCubies().forEach((q,i) => { if (layer===null || q.pos[axis]===layer) pivot.add(meshes[i]); });
      }
      if (anim) {
        const u = Math.min(1, (t-anim.start)/TURN_MS), {axis, dir} = parseMove(anim.move);
        pivot.rotation.set(0,0,0);
        pivot.rotation['xyz'[axis]] = dir*Math.PI/2*u;
        if (u === 1) { const done = anim; anim = null; done.apply(); sync(); }
      }
      root.visible = !!pose;
      if (pose) {
        root.position.set(pose.x - w/2, h/2 - pose.y, 0);
        root.scale.setScalar(pose.size/3);
        // Follow the hands, plus a slight tip so the top and right faces stay readable.
        x.fromArray(pose.across).normalize(); y.fromArray(pose.up);
        z.crossVectors(x, y).normalize(); y.crossVectors(z, x);
        basis.makeBasis(x, y, z);
        root.quaternion.setFromRotationMatrix(basis).multiply(tilt);
      }
      renderer.render(scene, camera);
    },
  };
}
