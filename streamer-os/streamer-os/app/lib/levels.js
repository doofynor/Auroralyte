'use strict';
// Reads the ALSA loopback capture side and emits per-channel RMS and peak (0..1, dB scaled).
// EXPERIMENTAL: whether Roon Bridge can play into the loopback card is what tools/meter-experiment.sh tests.
const { spawn } = require('child_process');
const settings = require('./settings');

let proc = null, timer = null, wanted = false, onLevels = () => {};
const FLOOR_DB = -50;
const toUnit = x => { const db = 20 * Math.log10(Math.max(x, 1e-6)); return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB)); };

function run() {
  if (!wanted || proc) return;
  const dev = settings.get().meters.device;
  proc = spawn('arecord', ['-q', '-D', dev, '-f', 'S16_LE', '-c', '2', '-r', '48000', '-t', 'raw'], { stdio: ['ignore', 'pipe', 'ignore'] });
  let lastEmit = 0, buf = Buffer.alloc(0);
  proc.stdout.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    const frames = Math.floor(buf.length / 4);
    if (frames < 1024) return;
    let sl = 0, sr = 0, pl = 0, pr = 0;
    for (let i = 0; i < frames; i++) {
      const l = buf.readInt16LE(i * 4) / 32768, r = buf.readInt16LE(i * 4 + 2) / 32768;
      sl += l * l; sr += r * r; if (Math.abs(l) > pl) pl = Math.abs(l); if (Math.abs(r) > pr) pr = Math.abs(r);
    }
    buf = buf.subarray(frames * 4);
    const now = Date.now();
    if (now - lastEmit >= 33) {
      lastEmit = now;
      onLevels({ l: toUnit(Math.sqrt(sl / frames)), r: toUnit(Math.sqrt(sr / frames)), pl: toUnit(pl), pr: toUnit(pr) });
    }
  });
  const retry = () => { proc = null; if (wanted) timer = setTimeout(run, 2000); };
  proc.on('exit', retry); proc.on('error', retry);
}
function stop() { wanted = false; clearTimeout(timer); if (proc) { proc.kill(); proc = null; } }
function sync(cb) {
  if (cb) onLevels = cb;
  const m = settings.get().meters;
  if (m.enabled && !wanted) { wanted = true; run(); }
  else if (!m.enabled && wanted) stop();
}
module.exports = { sync };
