// Everything between the hand tracker and the screen. The app and the simulator both run this.
import {createAssigner} from './tracking.js';
import {createTouch} from './touch.js';
import {createHold} from './hold.js';

export function createEngine() {
  const assign = createAssigner(), hold = createHold();
  let touch = createTouch(), size = 0, layer = null;
  return {
    // result: raw HandLandmarker output. rect: where the video sits on screen, in pixels.
    // Returns {hands:{Left,Right}, pose:{x,y,size,across,up,front}|null, layer:{axis,slice,angle}|null,
    // whole: turns of the whole cube to apply first, moves: layer turns that just clicked, touching:[{x,y}],
    // fingers:[{thumb, joints:[{x,y}]}]}
    step(result, t, rect) {
      const hands = assign(result, t), loose = {...touch.holding(hands, t, rect, size)};
      // The hand that is turning a layer does not carry the cube, as long as the other one can.
      const away = {...loose}, side = layer?.side; if (side) away[side] = true;
      const pose = hold(hands, t, rect, away, !!layer);
      if (!pose) { touch = createTouch(); layer = null; size = 0; return {hands, pose, layer, whole:[], moves:[], touching:[], fingers:[], loose}; }
      size = pose.size;
      if (pose.whole.length) touch.forget();          // finger positions were for the old sides
      const out = touch.step(hands, t, rect, pose); layer = out.layer;
      return {hands, pose, whole:pose.whole, loose, ...out};
    },
  };
}
