'use strict';
const fs = require('fs');
const dacs = require('./dacs.json');
const settings = require('./settings');
const { sudo } = require('./services');
const DEV = !!process.env.AURORALYTE_DEV;

function cards() {
  try {
    return fs.readFileSync('/proc/asound/cards', 'utf8').split('\n')
      .map(l => l.match(/^\s*(\d+)\s+\[(\S+)\s*\]:\s+(.*)$/)).filter(Boolean)
      .map(m => ({ index: Number(m[1]), id: m[2], name: m[3].trim() }));
  } catch (_) { return []; }
}
async function apply(id) {
  const d = dacs.find(x => x.id === id);
  if (!d) throw new Error('Unknown output');
  if (!DEV) await sudo('/opt/auroralyte/scripts/apply-dac.sh', d.overlay);
  settings.update({ output: { id } });
  return { needsReboot: true };
}
module.exports = { dacs, cards, apply };
