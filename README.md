# AR Cube

A Rubik's cube that floats between your hands on an iPhone and turns when you flick it.

Open the site over https in Safari, stand the phone between your chest and hands (back camera
toward your hands), and tap **Start camera**. Video never leaves the phone.

If a flick misreads: tap **Debug**, repeat the flick, then **Copy recording** (last 15 seconds of hand
positions). Thresholds are in `js/gestures.js` (`CONFIG`).

Run tests with `npm test`; serve locally with `python3 -m http.server`.

Includes [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) (Apache-2.0) and its hand
landmarker model, and [three.js](https://threejs.org) (MIT).
