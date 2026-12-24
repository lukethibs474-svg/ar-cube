// The last seconds of hand tracking, for working out why something misfired. No video is kept.
const KEEP = 15000;
const flat = (points, keys, k) => points.flatMap(p => keys.map(n => Math.round(p[n]*k)));

export function createRecorder() {
  let frames = [], events = [], keepAll = false;
  return {
    keepAll(on) { keepAll = on; if (on) { frames = []; events = []; } },
    note(t, what) { events.push({t:Math.round(t), ...what}); },
    frame(t, hands, pose) {
      const f = {t:Math.round(t), h:{}};
      for (const s of ['Left','Right']) if (hands[s]) f.h[s[0]] = {
        s:Math.round(hands[s].score*100),
        w:flat(hands[s].world, ['x','y','z'], 1e4),   // tenths of a millimetre
        i:flat(hands[s].image, ['x','y'], 1e4),       // ten-thousandths of the picture
      };
      if (pose) f.p = [pose.x, pose.y, pose.size, ...[...pose.across, ...pose.up].map(v => v*1000)].map(Math.round);
      frames.push(f);
      if (!keepAll) {
        while (t - frames[0].t > KEEP) frames.shift();
        events = events.filter(e => t - e.t < KEEP);
      }
    },
    text(view) { return JSON.stringify({version:2, view, events, frames}); },
  };
}
