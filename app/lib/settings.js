'use strict';
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const { FONTS } = require('./fonts');
const { writeAtomic, readSafe } = require('./settings-io');

const DATA_DIR = process.env.AURORALYTE_DATA || '/var/lib/auroralyte';
const FILE = path.join(DATA_DIR, 'settings.json');

const defaults = {
  source: 'roon',
  output: { id: 'usb', tapCard: '', airplayCard: '', airplayVolume: 'fixed' },
  roon: { zone: '' },
  theme: {
    font: 'IBM Plex Sans', weight: 400, preset: 'auroralyte', accent: '#19d3c5', accent2: '#c63bc6', text: '#e6f1fb',
    bgMode: 'gradient', bg1: '#040e20', bg2: '#161a3f', bgImage: '', blur: 40, dim: 0.45
  },
  meters: { enabled: false, style: 'needle', view: 'inline', sensitivity: 0 },
  display: { uiScale: 1, mode: 'auto', output: '' },
  update: { repo: 'doofynor/HiFiStreamer', autoCheck: true },
  weather: { enabled: false, animate: true, units: 'metric', name: '', lat: 0, lon: 0, forecast: true },
  screensaver: {
    enabled: true, timeoutMin: 5, hour24: true, showSeconds: false,
    showDate: true, showTrack: true, dim: 0.25, locale: 'nb-NO',
    clockStyle: 'digital', dotShape: 'round',
    whilePlaying: false, clockScale: 1, dateScale: 1, extraScale: 1, clockColor: '#19d3c5', clockColor2: '#e335d6', textColor: '#cfe0f0', topSpace: 40
  }
};

// Validation spec: a leaf has .check(), a group is a plain object.
const E = (...v) => ({ check: x => v.includes(x) });
const C = () => ({ check: x => typeof x === 'string' && /^#[0-9a-fA-F]{6}$/.test(x) });
const B = () => ({ check: x => typeof x === 'boolean' });
const N = (a, b) => ({ check: x => typeof x === 'number' && isFinite(x) && x >= a && x <= b });
const S = (max, re) => ({ check: x => typeof x === 'string' && x.length <= max && re.test(x) });

const spec = {
  source: E('roon', 'plex'),
  output: { id: S(40, /^[\w-]+$/), tapCard: S(40, /^[\w-]*$/), airplayCard: S(40, /^[\w-]*$/), airplayVolume: E('fixed', 'phone') },
  roon: { zone: S(80, /^[^\u0000-\u001f]*$/) },
  theme: {
    font: E(...Object.keys(FONTS)), weight: N(300, 800), preset: E('auroralyte', 'teal', 'violet', 'pink', 'midnight', 'amber', 'custom'), accent: C(), accent2: C(), text: C(),
    bgMode: E('gradient', 'solid', 'art', 'image'), bg1: C(), bg2: C(),
    bgImage: S(100, /^[\w.-]*$/), blur: N(0, 80), dim: N(0, 0.9)
  },
  meters: { enabled: B(), style: E('needle', 'leds', 'columns'), view: E('inline', 'art'), sensitivity: N(-24, 24) },
  display: {
    uiScale: N(0.5, 2.5),
    mode: S(24, /^(auto|\d{3,5}x\d{3,5}(@\d{2,3}(\.\d+)?Hz)?)$/),
    output: S(40, /^[\w.-]*$/)
  },
  update: { repo: S(100, /^([\w.-]+\/[\w.-]+)?$/), autoCheck: B() },
  weather: { enabled: B(), animate: B(), units: E('metric', 'imperial'), name: S(80, /^[^\u0000-\u001f]*$/), lat: N(-90, 90), lon: N(-180, 180), forecast: B() },
  screensaver: {
    enabled: B(), timeoutMin: N(1, 120), hour24: B(), showSeconds: B(), showDate: B(),
    showTrack: B(), dim: N(0.02, 1), locale: E('nb-NO', 'en-GB', 'en-US', 'sv-SE', 'da-DK', 'de-DE'),
    clockStyle: E('digital', 'dotmatrix'), dotShape: E('round', 'square'),
    whilePlaying: B(), clockScale: N(0.4, 2.5), dateScale: N(0.4, 2.5), extraScale: N(0.4, 2.5), clockColor: C(), clockColor2: C(), textColor: C(), topSpace: N(0, 200)
  }
};

function merge(sp, cur, inp) {
  const out = { ...cur };
  for (const k of Object.keys(sp)) {
    if (!inp || typeof inp !== 'object' || !(k in inp)) continue;
    const s = sp[k];
    if (typeof s.check === 'function') { if (s.check(inp[k])) out[k] = inp[k]; }
    else out[k] = merge(s, cur[k], inp[k]);
  }
  return out;
}

class Settings extends EventEmitter {
  constructor() {
    super();
    fs.mkdirSync(path.join(DATA_DIR, 'backgrounds'), { recursive: true });
    this.data = merge(spec, defaults, readSafe(FILE));
  }
  get() { return this.data; }
  update(patch) {
    this.data = merge(spec, this.data, patch);
    writeAtomic(FILE, JSON.stringify(this.data, null, 2));
    this.emit('change', this.data);
    return this.data;
  }
}
module.exports = new Settings();
module.exports.DATA_DIR = DATA_DIR;
