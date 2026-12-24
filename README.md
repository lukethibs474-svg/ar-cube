# AR Cube

A Rubik's cube that sits between your hands on an iPhone and turns when you push it, like a real one.

Open the site over https in Safari, stand the phone between your chest and hands (back camera
toward your hands), and tap **Start camera**. Video never leaves the phone.

If something misreads: tap **Debug**, then **Guided test**. It asks for each move in turn, shows which were
read correctly, and **Share recording** saves the hand positions (no video) as a text file. Without the test,
**Share recording** holds the last 15 seconds.

How it turns: a hand that swings round its side of the cube turns that side; a finger that pulls or pushes while the
rest of the hand holds still turns the layer under it; both hands rolling together roll the whole cube. A layer follows
your hand and clicks into place. To turn the same side again, pull the hand away sideways and take a new grip.

How it fits together: `js/tracking.js` finds the hands and tells left from right, `js/hold.js` keeps the cube between
them, `js/touch.js` works out which layer is being pushed, and `js/engine.js` joins them. `npm run sim` plays virtual
hands with realistic tracking faults through the same code and compares it with the first version (`sim/old`).

Run tests with `npm test`; serve locally with `python3 -m http.server`.

Includes [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) (Apache-2.0) and its hand
landmarker model, and [three.js](https://threejs.org) (MIT).
