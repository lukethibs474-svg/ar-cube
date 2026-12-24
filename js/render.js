import * as THREE from '../vendor/three.module.min.js';
import {COLORS} from './cube.js';

const ORDER = ['R','L','U','D','F','B'];   // BoxGeometry material order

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
  let turning = null;
  function resize(w,h) {
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    renderer.setSize(w,h,false);
    camera.aspect = w/h;
    camera.position.z = h/2/Math.tan(THREE.MathUtils.degToRad(camera.fov/2)); // 1 unit = 1px at z=0
    camera.updateProjectionMatrix();
  }

  return {
    resize, sync,
    // layer: {axis, slice, angle} for a layer that is part-way round, or null.
    draw(pose, layer, w, h) {
      const id = layer ? layer.axis+','+layer.slice : null;
      if (id !== turning) {
        sync(); turning = id;
        if (layer) getCubies().forEach((q,i) => { if (q.pos[layer.axis] === layer.slice) pivot.add(meshes[i]); });
      }
      if (layer) pivot.rotation['xyz'[layer.axis]] = layer.angle;
      root.visible = !!pose;
      if (pose) {
        root.position.set(pose.x - w/2, h/2 - pose.y, 0);
        root.scale.setScalar(pose.size/3);
        x.fromArray(pose.across).normalize(); y.fromArray(pose.up);
        z.crossVectors(x, y).normalize(); y.crossVectors(z, x);
        basis.makeBasis(x, y, z);
        root.quaternion.setFromRotationMatrix(basis);
      }
      renderer.render(scene, camera);
    },
  };
}
