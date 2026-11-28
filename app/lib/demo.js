'use strict';
// Demo source for developing the UI without Roon (AURORALYTE_DEMO=1).
const state = require('./state');
const tracks = [
  { title: 'Blue in Green', artist: 'Miles Davis', album: 'Kind of Blue', length: 337, hue: 210 },
  { title: 'Teardrop', artist: 'Massive Attack', album: 'Mezzanine', length: 330, hue: 20 },
  { title: 'Hurt', artist: 'Johnny Cash', album: 'American IV', length: 218, hue: 35 }
];
let i = 0, playing = true, pos = 0, last = Date.now();

function publish() {
  const t = tracks[i];
  state.set({ source: 'roon', connected: true, zone: 'Demo zone', status: playing ? 'playing' : 'paused',
    title: t.title, artist: t.artist, album: t.album, art: '/api/art?k=demo-' + i,
    length: t.length, position: pos, positionAt: Date.now(), message: '' });
}
function start() {
  publish();
  setInterval(() => {
    const now = Date.now(); const dt = (now - last) / 1000; last = now;
    if (playing) { pos += dt; if (pos >= tracks[i].length) { i = (i + 1) % tracks.length; pos = 0; publish(); } }
  }, 250);
  setInterval(publish, 5000);
}
function control(cmd, value) {
  if (cmd === 'playpause') playing = !playing;
  else if (cmd === 'play') playing = true;
  else if (cmd === 'pause') playing = false;
  else if (cmd === 'next') { i = (i + 1) % tracks.length; pos = 0; }
  else if (cmd === 'previous') { i = (i + tracks.length - 1) % tracks.length; pos = 0; }
  else if (cmd === 'seek') pos = value;
  publish();
  return Promise.resolve();
}
function art(key) {
  const n = Number(String(key).replace('demo-', '')) || 0; const h = tracks[n % tracks.length].hue;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},55%,38%)"/><stop offset="1" stop-color="hsl(${(h + 50) % 360},60%,16%)"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="200" cy="200" r="120" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="3"/><circle cx="200" cy="200" r="60" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="3"/></svg>`;
  return { type: 'image/svg+xml', body: Buffer.from(svg) };
}
// Fake audio levels, same shape as the real tap: values 0..1
function levelAt(t) {
  const beat = Math.pow(Math.max(0, Math.sin(t * 6.2)), 3);
  const sw = 0.5 + 0.5 * Math.sin(t * 0.7);
  const l = Math.min(1, 0.35 + 0.4 * beat + 0.2 * sw + 0.08 * Math.random());
  const r = Math.min(1, 0.33 + 0.38 * Math.pow(Math.max(0, Math.sin(t * 6.2 + 0.6)), 3) + 0.22 * (1 - sw) + 0.08 * Math.random());
  return { l: playing ? l : 0, r: playing ? r : 0, pl: playing ? Math.min(1, l + 0.12) : 0, pr: playing ? Math.min(1, r + 0.12) : 0 };
}
module.exports = { start, control, art, levelAt };
