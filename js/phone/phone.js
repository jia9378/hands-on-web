// Phone page: permission, then a touch pad, a grip button and tilt. It sends moves to the
// Studio and shows the force that comes back: vibration on Android, a red tint and a tone
// on iPhone (web pages there cannot vibrate).

import { Peer } from 'peerjs';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
$('room').value = params.get('room') || '';
const canVibrate = 'vibrate' in navigator;

let peer = null, conn = null, gripping = false, tiltOn = false, base = null;
let acc = { dx: 0, dy: 0 }, force = 0, audio = null;

function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id); }

async function permission() {
  // iPhone asks for motion only from a tap like this one.
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') {
    try { return (await D.requestPermission()) === 'granted'; } catch (e) { return false; }
  }
  return !!D && window.isSecureContext;
}

function startAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || audio) return;
  const ctx = new AC(), o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; g.gain.value = 0; o.connect(g).connect(ctx.destination); o.start();
  audio = { ctx, o, g };
}

$('start').addEventListener('click', async () => {
  const room = $('room').value.trim();
  if (!/^handson-[a-z0-9]{4,12}$/.test(room)) { $('error').textContent = 'Type the room shown in the Studio, like handson-ab12cd.'; return; }
  $('error').textContent = '';
  startAudio();
  const motion = await permission();
  $('tilt').disabled = !motion;
  if (!motion) $('tilt').parentElement.title = 'Motion is not available on this page';
  connect(room);
});
$('again').addEventListener('click', () => connect($('room').value.trim()));

function connect(room) {
  $('to').textContent = 'Connecting…';
  peer?.destroy();
  peer = new Peer({ debug: 0 });
  peer.on('open', () => {
    conn = peer.connect(room, { reliable: false });
    conn.on('open', () => { conn.send({ t: 'hello', ua: /iPhone|iPad/.test(navigator.userAgent) ? 'ios' : 'other' }); show('tool'); });
    conn.on('data', receive);
    conn.on('close', lost);
    setTimeout(() => { if (!conn?.open) { $('error').textContent = 'The Studio did not answer. Is its pairing dialog still open?'; $('to').textContent = ''; show('connect'); } }, 9000);
  });
  peer.on('error', (e) => { $('error').textContent = e.type === 'peer-unavailable' ? 'No Studio with that room is open.' : `Could not connect (${e.type}).`; show('connect'); });
}

function lost() { setGrip(false); force = 0; render(); show('lost'); }

function send(m) { if (conn?.open) conn.send(m); }

function receive(m) {
  if (m.t === 'hi') $('file').textContent = m.name;
  else if (m.t === 'fb') { force = m.f; if (m.op) $('op').textContent = m.op; render(); }
  else if (m.t === 'pulse') {
    if (canVibrate) navigator.vibrate(Math.round(12 + 40 * m.p));
    else flash(m.p);
  }
}

// Force: a vibration whose on-share follows the force (Android), or tint and tone (iPhone).
let buzzT = 0;
function render() {
  $('fill').style.width = `${Math.round(force * 100)}%`;
  document.body.style.setProperty('--force', force.toFixed(3));
  if (audio && !canVibrate) {
    const t = audio.ctx.currentTime;
    audio.g.gain.setTargetAtTime(gripping ? 0.12 * force : 0, t, 0.04);
    audio.o.frequency.setTargetAtTime(120 + 420 * force, t, 0.05);
  }
}
setInterval(() => {
  if (!canVibrate || !gripping || force < 0.05) return;
  if (++buzzT % 1 === 0) navigator.vibrate(Math.round(8 + 90 * force)); // in a 120 ms beat
}, 120);
function flash(p) { document.body.classList.add('flash'); setTimeout(() => document.body.classList.remove('flash'), 60 + 120 * p); }

// Pad: one finger. Moves are summed and sent about 30 times a second.
let last = null;
const pad = $('pad');
pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); last = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.preventDefault(); });
pad.addEventListener('pointermove', (e) => {
  if (!last || e.pointerId !== last.id) return;
  acc.dx += e.clientX - last.x; acc.dy += e.clientY - last.y;
  last = { ...last, x: e.clientX, y: e.clientY };
});
const up = (e) => { if (last && e.pointerId === last.id) last = null; };
pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);

function setGrip(on) {
  if (gripping === on) return;
  gripping = on;
  $('grip').classList.toggle('on', on);
  pad.querySelector('p').textContent = on ? 'Drag to push' : 'Drag to aim';
  base = null;
  send({ t: 'grip', on });
  if (!on) send({ t: 'tilt', x: 0, y: 0 });
  render();
}
const grip = $('grip');
grip.addEventListener('pointerdown', (e) => { grip.setPointerCapture(e.pointerId); setGrip(true); e.preventDefault(); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) grip.addEventListener(t, () => setGrip(false));
grip.addEventListener('contextmenu', (e) => e.preventDefault());

// Tilt: while gripping, leaning the phone from how it was held at the grip pushes that way.
$('tilt').addEventListener('change', (e) => { tiltOn = e.target.checked; base = null; });
let tiltNow = null;
window.addEventListener('deviceorientation', (e) => { if (e.beta != null) tiltNow = { x: e.gamma, y: e.beta }; });

setInterval(() => {
  if (acc.dx || acc.dy) { send({ t: 'move', dx: +acc.dx.toFixed(1), dy: +acc.dy.toFixed(1) }); acc = { dx: 0, dy: 0 }; }
  if (tiltOn && gripping && tiltNow) {
    if (!base) base = { ...tiltNow };
    send({ t: 'tilt', x: +(tiltNow.x - base.x).toFixed(1), y: +(tiltNow.y - base.y).toFixed(1) });
  }
}, 33);
