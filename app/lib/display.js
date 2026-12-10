'use strict';
// Screen resolution control through wlr-randr talking to the Cage compositor.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const settings = require('./settings');
const DEV = !!process.env.AURORALYTE_DEV;
const ENV_FILE = path.join(settings.DATA_DIR, 'display.env');

const STANDARD = ['800x480', '1024x600', '1280x720', '1280x800', '1366x768', '1600x900', '1920x1080', '1920x1200', '2560x1440', '3840x2160'];

function wl(args) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, XDG_RUNTIME_DIR: '/run/user/' + (process.getuid ? process.getuid() : 1000), WAYLAND_DISPLAY: 'wayland-0' };
    execFile('wlr-randr', args, { env, timeout: 8000 }, (e, out, err) => e ? reject(new Error((err || e.message).trim())) : resolve(out));
  });
}
function parse(text) {
  const outputs = []; let cur = null; let inModes = false;
  text.split('\n').forEach(line => {
    if (/^\S/.test(line)) { cur = { name: line.split(/\s+/)[0], modes: [] }; outputs.push(cur); inModes = false; return; }
    if (!cur) return;
    if (/^\s+Modes:/.test(line)) { inModes = true; return; }
    if (/^\s+\S+:/.test(line) && !/^\s+\d+x\d+/.test(line)) { inModes = false; return; }
    const m = inModes && line.match(/^\s+(\d+)x(\d+) px,\s*([\d.]+) Hz(.*)$/);
    if (m) cur.modes.push({ w: +m[1], h: +m[2], hz: Math.round(parseFloat(m[3]) * 100) / 100, current: /current/.test(m[4]), preferred: /preferred/.test(m[4]) });
  });
  return outputs;
}
async function info() {
  const saved = settings.get().display;
  if (DEV) return { standard: STANDARD, outputs: [{ name: 'DEMO-1', modes: [{ w: 1280, h: 720, hz: 60, current: true, preferred: false }, { w: 1920, h: 1080, hz: 60, current: false, preferred: true }] }], saved };
  try { return { standard: STANDARD, outputs: parse(await wl([])), saved }; }
  catch (e) { return { standard: STANDARD, outputs: [], saved, error: e.message }; }
}
async function apply(mode, output) {
  if (!/^(auto|\d{3,5}x\d{3,5}(@\d{2,3}(\.\d+)?Hz)?)$/.test(mode)) throw new Error('Bad resolution');
  if (output && !/^[\w.-]+$/.test(output)) throw new Error('Bad output name');
  if (!DEV) {
    const outs = parse(await wl([]));
    const o = output || (outs[0] && outs[0].name);
    if (!o) throw new Error('No display found');
    if (mode === 'auto') await wl(['--output', o, '--preferred']);
    else {
      try { await wl(['--output', o, '--mode', mode]); }
      catch (_) { await wl(['--output', o, '--custom-mode', mode]); }
    }
  }
  settings.update({ display: { mode, output: output || '' } });
  fs.writeFileSync(ENV_FILE, `MODE=${mode}\nOUTPUT=${output || ''}\n`);
}
module.exports = { parse, info, apply, STANDARD };
