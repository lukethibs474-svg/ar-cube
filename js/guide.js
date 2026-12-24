// Asks for each turn in turn, so a recording says which one was meant. Any finger will do.
const NAMES = {U:'top layer', D:'bottom layer', R:'right side', L:'left side', F:'front'};
const READY = 1500, DO = 3000;

export function createGuide() {
  const steps = ['U','R','F','L','D'].flatMap(f => [f, f+"'"]).map(m => ({say:`Turn the ${NAMES[m[0]]} ${m[1] ? 'the other way' : 'clockwise'}`, want:m}));
  steps.push({say:'Now just move and tilt the cube', want:null, long:6000});
  let i = -1, since = 0, open = false, got = [];
  const results = [];
  return {
    steps, results,
    // Call every frame. Returns {text, started, done}.
    tick(t) {
      let started = null;
      if (i < 0) { i = 0; since = t; }
      const s = steps[i];
      if (!open && t - since > READY) { open = true; got = []; started = s; }
      if (open && t - since > READY + (s.long || DO)) {
        results.push({...s, got, ok:s.want ? got.length === 1 && got[0] === s.want : !got.length});
        open = false; i++; since = t;
        if (i === steps.length) return {done:true, text:''};
      }
      const now = steps[i];
      return {started, text:`${i+1}/${steps.length} ${open ? 'Now: ' : 'Next: '}${now.say}${now.want ? ` (${now.want})` : ''}`};
    },
    move(m) { if (open) got.push(m); },
  };
}
