// Everything between the hand tracker and the screen. The app and the simulator both run this.
import {createAssigner} from './tracking.js';
import {createGestures} from './gestures.js';
import {createGrip} from './grip.js';

export function createEngine() {
  const assign = createAssigner(), gestures = createGestures(), grip = createGrip();
  return {
    // result: raw HandLandmarker output. rect: where the video sits on screen, in pixels.
    // Returns {hands:{Left,Right}, moves:['U',...], pose:{x,y,size,across,up,front}|null}
    step(result, t, rect) {
      const hands = assign(result, t);
      const {moves, twisting} = gestures(hands, t);
      const pose = grip(hands, t, rect, twisting);
      return {hands, pose, moves: pose ? moves : []};
    },
  };
}
