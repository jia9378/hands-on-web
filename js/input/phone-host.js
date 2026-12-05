// Phone host: the Studio side of the phone link. It opens a PeerJS room, shows nothing
// itself (ui/pairing.js does), and turns what the phone sends into input bus events,
// source 'phone'. The link is peer to peer (WebRTC); PeerJS's public server only
// introduces the two ends. No server of our own.
//
// phone -> studio   { t: 'hello' }  { t: 'move', dx, dy }  { t: 'grip', on }  { t: 'tilt', x, y }
// studio -> phone   { t: 'hi', name }  { t: 'fb', f, op, tool, grip }  { t: 'pulse', k, p }

import { Peer } from 'peerjs';
import * as bus from './bus.js';

const SOURCE = 'phone';
const PAD = 1.6;   // studio px per phone px
const TILT = 0.35; // studio px per frame per degree of tilt

let peer = null, conn = null, room = null, status = 'off', listeners = new Set();
let pointer = null, mode = 'idle', tilt = { x: 0, y: 0 };

function say(s) { status = s; for (const f of listeners) f(s, room); }
export const onStatus = (f) => { listeners.add(f); f(status, room); return () => listeners.delete(f); };
export const connected = () => !!conn?.open;
export const roomId = () => room;

export function open(getView) {
  if (peer) return room;
  room = 'handson-' + Math.random().toString(36).slice(2, 8);
  say('opening');
  peer = new Peer(room, { debug: 0 });
  peer.on('open', () => say('waiting'));
  peer.on('error', (e) => say(e.type === 'network' || e.type === 'server-error' ? 'no-server' : 'error'));
  peer.on('disconnected', () => { if (!conn?.open) say('no-server'); try { peer.reconnect(); } catch (e) { /* closed */ } });
  peer.on('connection', (c) => {
    if (conn?.open) conn.close(); // one phone at a time: the newest wins
    conn = c;
    c.on('open', () => { say('connected'); c.send({ t: 'hi', name: document.getElementById('filename')?.value || 'untitled' }); });
    c.on('data', (m) => handle(m, getView()));
    c.on('close', () => { if (conn === c) { conn = null; end(); bus.point(SOURCE, null); say('waiting'); } });
  });
  return room;
}

export function close() {
  end(); bus.point(SOURCE, null);
  conn?.close(); peer?.destroy();
  peer = conn = room = null; pointer = null;
  say('off');
}

function end() {
  if (mode === 'grip') bus.release(SOURCE);
  mode = 'idle'; tilt = { x: 0, y: 0 };
}

function handle(m, view) {
  if (!m || typeof m !== 'object') return;
  const w = view.clientWidth, h = view.clientHeight;
  if (!pointer) pointer = { x: w / 2, y: h / 2 };
  if (m.t === 'move') {
    const dx = clamp(m.dx) * PAD, dy = clamp(m.dy) * PAD;
    if (mode === 'grip') bus.move(SOURCE, dx, dy);
    else if (mode === 'orbit') bus.orbit(SOURCE, dx, dy);
    else { pointer.x = Math.min(w, Math.max(0, pointer.x + dx)); pointer.y = Math.min(h, Math.max(0, pointer.y + dy)); bus.point(SOURCE, pointer); }
  } else if (m.t === 'grip') {
    if (m.on && mode === 'idle') {
      const handle = bus.pick(pointer.x, pointer.y, SOURCE);
      if (handle) { bus.press(SOURCE, pointer.x, pointer.y, handle); mode = 'grip'; bus.point(SOURCE, null); } else mode = 'orbit';
    } else if (!m.on) { end(); bus.point(SOURCE, pointer); }
  } else if (m.t === 'tilt') {
    tilt = { x: clamp(m.x, 45), y: clamp(m.y, 45) };
  }
}

const clamp = (v, max = 400) => (Number.isFinite(+v) ? Math.max(-max, Math.min(max, +v)) : 0);

/** Called every frame: a held tilt keeps pushing, like leaning on the tool. */
export function tick() {
  if (mode !== 'grip' || (!tilt.x && !tilt.y)) return;
  const dz = (v) => (Math.abs(v) < 4 ? 0 : v - Math.sign(v) * 4); // a small dead zone
  const dx = dz(tilt.x) * TILT, dy = dz(tilt.y) * TILT;
  if (dx || dy) bus.move(SOURCE, dx, dy);
}

export function send(msg) { if (conn?.open) try { conn.send(msg); } catch (e) { /* closing */ } }
