// Webcam: the bare hand, tracked in the browser with MediaPipe Hand Landmarker.
//   pinch on the part   grip: the same as pressing the mouse there
//   pinch on empty space, or an open palm   orbit the view
//   any other hand      a pointer, to aim before you pinch
// Everything is written to the input bus as source 'webcam'. Nothing leaves the computer.

import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import * as bus from './bus.js';
import { read, OneEuro, toView } from './gesture.js';

const SOURCE = 'webcam';
const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const LOST_MS = 350;
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

let landmarker = null, stream = null, running = false;

/** Start the camera. Returns a handle with stop() and live stats, or throws a message for the user. */
export async function start({ video, overlay, viewport, onState = () => {} }) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use a camera here. The page must be on HTTPS or localhost.');
  onState('Asking for the camera…');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Camera permission was refused. Allow it in the address bar to use your hand.' : `No camera could be opened (${e.name}).`);
  }
  video.srcObject = stream;
  await video.play();
  if (!landmarker) {
    onState('Loading the hand model (about 8 MB, once)…');
    const files = await FilesetResolver.forVisionTasks(WASM);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
    try { landmarker = await HandLandmarker.createFromOptions(files, opts('GPU')); }
    catch (e) { landmarker = await HandLandmarker.createFromOptions(files, opts('CPU')); }
  }
  running = true;
  const fx = new OneEuro(), fy = new OneEuro();
  const ctx = overlay.getContext('2d');
  const stats = { fps: 0, gesture: 'no hand', frames: 0 };
  let mode = 'idle', pinched = false, last = null, seen = 0, lastVideoTime = -1, t0 = performance.now(), n = 0;

  function end() {
    if (mode === 'grip') bus.release(SOURCE);
    mode = 'idle'; pinched = false; last = null;
  }

  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    const now = performance.now();
    const res = landmarker.detectForVideo(video, now);
    n++; if (now - t0 > 1000) { stats.fps = Math.round(n * 1000 / (now - t0)); n = 0; t0 = now; }
    stats.frames++;
    const lm = res.landmarks?.[0];
    draw(ctx, overlay, lm, mode);
    if (!lm) {
      if (now - seen > LOST_MS) { end(); bus.point(SOURCE, null); stats.gesture = 'no hand'; fx.reset(); fy.reset(); }
      return;
    }
    seen = now;
    const h = read(lm, pinched);
    const raw = toView(h.point, viewport.clientWidth, viewport.clientHeight);
    const p = { x: fx.filter(raw.x, now), y: fy.filter(raw.y, now) };
    const dx = last ? p.x - last.x : 0, dy = last ? p.y - last.y : 0;
    last = p;

    if (h.pinched && !pinched) { // pinch starts: grip what is under the hand, else orbit
      const handle = bus.pick(p.x, p.y, SOURCE);
      if (handle) { bus.press(SOURCE, p.x, p.y, handle); mode = 'grip'; } else mode = 'orbit';
    } else if (!h.pinched && pinched) { end(); last = p; }
    pinched = h.pinched;

    if (mode === 'grip') bus.move(SOURCE, dx, dy);
    else if (mode === 'orbit' || h.open) bus.orbit(SOURCE, dx, dy);
    bus.point(SOURCE, mode === 'grip' ? null : p);
    stats.gesture = mode === 'grip' ? 'pinch: grip' : mode === 'orbit' ? 'pinch: orbit' : h.open ? 'open palm: orbit' : 'pointing';
  }
  requestAnimationFrame(frame);
  onState('');
  return {
    stats,
    stop() { running = false; end(); bus.point(SOURCE, null); stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; ctx.clearRect(0, 0, overlay.width, overlay.height); },
  };
}

function draw(ctx, cv, lm, mode) {
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  if (!lm) return;
  const P = (i) => [(1 - lm[i].x) * w, lm[i].y * h]; // mirrored, like the preview
  ctx.lineWidth = 2; ctx.strokeStyle = mode === 'grip' ? '#FF5A45' : '#E9E5D8';
  ctx.beginPath();
  for (const [a, b] of BONES) { ctx.moveTo(...P(a)); ctx.lineTo(...P(b)); }
  ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle;
  for (const i of [4, 8]) { const [x, y] = P(i); ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); }
}
