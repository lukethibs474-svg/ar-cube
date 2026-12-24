

const url = p => new URL(p, import.meta.url).href;

export async function createTracker() {
  const {FilesetResolver, HandLandmarker} = await import('../vendor/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(url('../vendor/wasm'));
  const make = delegate => HandLandmarker.createFromOptions(files, {
    baseOptions: {modelAssetPath: url('../vendor/hand_landmarker.task'), delegate},
    runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: 0.4, minTrackingConfidence: 0.4, minHandPresenceConfidence: 0.4,
  });
  try { return await make('GPU'); } catch { return await make('CPU'); }
}

// MediaPipe's left/right labels assume a mirrored selfie, so decide by position instead:
// seen through the back camera, your left hand is on the left of the picture.
export function assignHands(result, previous) {
  const hands = (result.landmarks || []).map((image,i) => ({
    image, world: result.worldLandmarks[i], score: result.handedness[i]?.[0]?.score ?? 0,
  }));
  const out = {Left:null, Right:null};
  if (hands.length >= 2) {
    hands.sort((a,b)=>a.image[0].x - b.image[0].x);
    [out.Left, out.Right] = hands;
  } else if (hands.length === 1) {
    const w = hands[0].image[0];
    const d = s => previous[s] ? Math.hypot(w.x-previous[s].image[0].x, w.y-previous[s].image[0].y) : Infinity;
    const side = d('Left') === d('Right') ? (w.x < 0.5 ? 'Left':'Right') : (d('Left') < d('Right') ? 'Left':'Right');
    out[side] = hands[0];
  }
  return out;
}

export function createAssigner() {
  let previous = {Left:null, Right:null};
  return result => previous = assignHands(result, previous);
}
