'use strict';
// Reads what ALSA is actually playing (rate, format) so the screen can show whether the path is direct or through the meter tap.
const fs = require('fs');
const path = require('path');
const ROOT = process.env.AURORALYTE_PROC_ASOUND || '/proc/asound';

function parseHw(text) {
  if (!text || /^closed/.test(text.trim())) return null;
  const get = k => { const m = text.match(new RegExp('^' + k + ':\\s*(.+)$', 'm')); return m ? m[1].trim() : ''; };
  const rate = parseInt(get('rate'), 10);
  return { format: get('format'), rate: Number.isFinite(rate) ? rate : 0, channels: parseInt(get('channels'), 10) || 0 };
}
function scan(root = ROOT) {
  const out = [];
  let dirs = [];
  try { dirs = fs.readdirSync(root).filter(d => /^card\d+$/.test(d)); } catch (_) { return out; }
  for (const d of dirs) {
    let id = d;
    try { id = fs.readFileSync(path.join(root, d, 'id'), 'utf8').trim(); } catch (_) { /* keep */ }
    let pcms = [];
    try { pcms = fs.readdirSync(path.join(root, d)).filter(x => /^pcm\d+p$/.test(x)); } catch (_) { continue; }
    for (const p of pcms) {
      let subs = [];
      try { subs = fs.readdirSync(path.join(root, d, p)).filter(x => /^sub\d+$/.test(x)); } catch (_) { continue; }
      for (const sdir of subs) {
        try {
          const hw = parseHw(fs.readFileSync(path.join(root, d, p, sdir, 'hw_params'), 'utf8'));
          if (hw) out.push({ card: id, ...hw });
        } catch (_) { /* closed or unreadable */ }
      }
    }
  }
  return out;
}
const khz = r => (r / 1000).toFixed(r % 1000 ? 1 : 0).replace(/\.0$/, '') + ' kHz';
function describe(active) {
  const loop = active.find(a => a.card === 'Loopback');
  const dac = active.find(a => a.card !== 'Loopback' && !/^vc4hdmi/.test(a.card)) || active.find(a => a.card !== 'Loopback');
  const s = dac || loop;
  if (!s) return { mode: '', label: '' };
  const m = s.format.match(/^DSD_U(8|16|32)_/);
  let detail;
  if (m) detail = 'DSD' + Math.round(s.rate * Number(m[1]) / 44100) + ' native';
  else if (s.rate >= 1411200 && s.rate % 44100 === 0) detail = 'DSD' + Math.round(s.rate * 16 / 44100) + ' (DoP) ' + khz(s.rate);
  else detail = khz(s.rate) + ' · ' + s.format.replace('_LE', '');
  if (loop && dac) return { mode: 'tap', label: 'METERED · ' + detail + ' · via tap', rate: s.rate, format: s.format };
  if (loop) return { mode: 'tap', label: 'METERED · ' + detail + ' · tap has no DAC', rate: s.rate, format: s.format };
  return { mode: 'direct', label: 'DIRECT · ' + detail, rate: s.rate, format: s.format };
}
function current() { return describe(scan()); }
module.exports = { parseHw, scan, describe, current };
