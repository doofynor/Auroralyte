'use strict';
const fs = require('fs');
const dacs = require('./dacs.json');
const settings = require('./settings');
const { sudo, isActive } = require('./services');
const CARDS_FILE = process.env.AURORALYTE_CARDS_FILE || '/proc/asound/cards';
const DEV = !!process.env.AURORALYTE_DEV;

function cards() {
  try {
    return fs.readFileSync(CARDS_FILE, 'utf8').split('\n')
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
// The sound cards that can be a DAC (not the meter loopback, not HDMI)
const eligible = () => cards().filter(c => c.id !== 'Loopback' && !/^vc4hdmi/.test(c.id));
let lastTarget = null;
// The meter loopback exists only while the meters are on: this loads or removes it (and the tap) to match the settings.
async function applyMeters() {
  const s = settings.get();
  let card = s.output.tapCard;
  if (s.meters.enabled && !card) {
    const e = eligible();
    if (e.length === 1) { settings.update({ output: { tapCard: e[0].id } }); return; }   // that update triggers another apply
  }
  const target = s.meters.enabled && card ? card : 'none';
  if (target === lastTarget) return target;
  lastTarget = target;
  if (!DEV) await sudo('/opt/auroralyte/scripts/set-tap.sh', target);
  return target;
}
// At start-up: leave a correctly running tap alone, make sure nothing is left over when the meters are off
async function reconcileMeters() {
  if (DEV) return;
  const s = settings.get(), want = s.meters.enabled && s.output.tapCard;
  const active = await isActive('auroralyte-tap.service'), loaded = fs.existsSync('/sys/module/snd_aloop');
  if (want && active) { lastTarget = s.output.tapCard; return; }
  if (!want && !active && !loaded) { lastTarget = 'none'; return; }
  await applyMeters();
}
async function setTap(card) {
  const c = String(card || '');
  if (c && !/^[\w-]+$/.test(c)) throw new Error('Bad card id');
  settings.update({ output: { tapCard: c } });   // the settings listener applies it
}
async function setAirplay(card, volume) {
  const c = String(card || ''), v = volume === 'phone' ? 'phone' : 'fixed';
  if (c && !/^[\w-]+$/.test(c)) throw new Error('Bad card id');
  if (!DEV) await sudo('/opt/auroralyte/scripts/set-airplay.sh', c || 'none', v);
  settings.update({ output: { airplayCard: c, airplayVolume: v } });
}
module.exports = { dacs, cards, eligible, apply, setTap, setAirplay, applyMeters, reconcileMeters };
