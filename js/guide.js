// Asks for each move in turn, so a recording says which move was meant.
import {MOVES} from './gestures.js';

const HOW = {index:'index flick', ring:'ring finger flick', thumb:'thumb flick', up:'wrist up, then back', down:'wrist down, then back', both:'index + middle flick'};
const READY = 1300, DO = 2200;

export function createGuide() {
  const steps = ['index','ring','thumb','up','down','both'].flatMap(g =>
    ['Right','Left'].map(side => ({say:`${side} ${HOW[g]}`, want:MOVES[side][g]})));
  steps.push({say:'Both wrists up, then back', want:'x'}, {say:'Both wrists down, then back', want:"x'"});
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
