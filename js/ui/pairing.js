// Phone pairing dialog: a QR code for the phone page with this Studio's room, the room
// code to type by hand, and the link's state.
import * as host from '../input/phone-host.js';
import { svg } from './qr.js';

const TEXT = {
  off: 'Not open.', opening: 'Opening a room…', waiting: 'Waiting for the phone. Scan the code with its camera.',
  connected: 'Phone connected. Its pad moves a pointer here; hold Grip to work the part.',
  'no-server': 'Could not reach the PeerJS server that introduces the phone. Check the internet connection.',
  error: 'The phone link failed. Close this and try again.',
};

export function createPairing(el, viewport) {
  el.innerHTML = `<div class="dialog" role="dialog" aria-labelledby="pair-h"><h2 id="pair-h">Use your phone as a tool</h2>
    <div class="pair"><div class="qr" data-f="qr"></div><div>
      <ol><li>Open the phone's camera and point it at the code.</li><li>Tap <b>Start</b> on the phone.</li><li>Drag on the pad to aim. Hold <b>Grip</b> and drag, or tilt, to push.</li></ol>
      <p class="muted">Room <b data-f="room"></b><br><span data-f="link"></span></p>
      <p data-f="status" class="status"></p><p data-f="warn" class="warn"></p></div></div>
    <div class="actions"><button data-f="end">Disconnect</button><button data-f="close" class="primary">Done</button></div></div>`;
  const f = (n) => el.querySelector(`[data-f="${n}"]`);
  const hide = () => el.classList.remove('show');
  f('close').addEventListener('click', hide);
  f('end').addEventListener('click', () => { host.close(); hide(); });
  el.addEventListener('click', (e) => { if (e.target === el) hide(); });
  host.onStatus((s) => { f('status').textContent = TEXT[s] || s; f('status').className = 'status ' + s; f('end').disabled = s === 'off'; });

  return {
    open() {
      const room = host.open(() => viewport);
      const url = new URL('phone.html', location.href);
      url.search = `?room=${room}`; url.hash = '';
      f('qr').innerHTML = svg(url.href, 4);
      f('room').textContent = room;
      f('link').textContent = url.href;
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
      f('warn').textContent = local ? 'This Studio runs on localhost, which a phone cannot open. Use the GitHub Pages link of this site to pair a phone.'
        : location.protocol !== 'https:' ? 'This page is not on HTTPS, so the phone cannot use tilt, and an iPhone may refuse the link.' : '';
      el.classList.add('show');
    },
  };
}
