'use strict';
// Roon extension: shows what the Roon zone is playing and sends transport commands.
// Authorise "Auroralyte Display" once in Roon > Settings > Extensions.
const RoonApi = require('node-roon-api');
const RoonApiTransport = require('node-roon-api-transport');
const RoonApiImage = require('node-roon-api-image');
const RoonApiStatus = require('node-roon-api-status');
const settings = require('./settings');
const state = require('./state');

let transport = null, image = null, core = null;
let zones = {};
let currentId = null;
const artCache = new Map();

let svc = null;
const roon = new RoonApi({
  extension_id: 'no.auroralyte.display',
  display_name: 'Auroralyte Display',
  display_version: '0.1.0',
  publisher: 'Auroralyte',
  email: 'noreply@example.com',
  core_paired(c) {
    core = c; transport = c.services.RoonApiTransport; image = c.services.RoonApiImage;
    svc.set_status('Connected to ' + c.display_name, false);
    transport.subscribe_zones(onZones);
  },
  core_unpaired() {
    core = null; transport = null; image = null; zones = {}; currentId = null;
    svc.set_status('Waiting for Roon Core', true);
    publish();
  }
});
svc = new RoonApiStatus(roon);   // needs the RoonApi instance

function active() { return settings.get().source === 'roon'; }

function pickZone() {
  const list = Object.values(zones);
  const want = (settings.get().roon.zone || '').trim().toLowerCase();
  let z;
  if (want) {
    z = list.find(x => x.display_name.toLowerCase() === want ||
      (x.outputs || []).some(o => o.display_name.toLowerCase() === want));
  } else {
    // Auto: stay on the current zone unless another zone is playing and ours is not
    const cur = zones[currentId];
    const playing = list.find(x => x.state === 'playing');
    z = (cur && (cur.state === 'playing' || !playing)) ? cur : (playing || list[0]);
  }
  currentId = z ? z.zone_id : null;
  return z || null;
}

function publish() {
  if (!active() || state.airplayActive) return;   // AirPlay is playing: leave the screen to it
  const z = pickZone();
  if (!core) {
    state.set({
      source: 'roon', connected: false, zone: '', status: 'stopped', title: '', artist: '', album: '', art: '',
      message: 'Waiting for Roon Core. In Roon, open Settings › Extensions and enable “Auroralyte Display”.'
    });
    return;
  }
  if (!z) {
    state.set({ source: 'roon', connected: true, zone: '', status: 'stopped', title: '', artist: '', album: '', art: '',
      message: settings.get().roon.zone ? 'Zone “' + settings.get().roon.zone + '” not found in Roon.' : 'No Roon zones yet.' });
    return;
  }
  const np = z.now_playing;
  const lines = np && (np.three_line || np.two_line || np.one_line) || {};
  state.set({
    source: 'roon', connected: true, zone: z.display_name, status: z.state,
    title: lines.line1 || '', artist: lines.line2 || '', album: np && np.three_line ? (np.three_line.line3 || '') : '',
    art: np && np.image_key ? '/api/art?k=' + encodeURIComponent(np.image_key) : '',
    length: (np && np.length) || 0, position: (np && np.seek_position) || 0, positionAt: Date.now(),
    message: z.state === 'stopped' && !np ? 'Nothing playing' : ''
  });
}

function onZones(resp, msg) {
  let seekOnly = false;
  if (resp === 'Subscribed') {
    zones = {};
    (msg.zones || []).forEach(z => { zones[z.zone_id] = z; });
  } else if (resp === 'Changed') {
    seekOnly = !(msg.zones_added || msg.zones_changed || msg.zones_removed);
    (msg.zones_removed || []).forEach(id => { delete zones[id]; });
    (msg.zones_added || []).forEach(z => { zones[z.zone_id] = z; });
    (msg.zones_changed || []).forEach(z => { zones[z.zone_id] = z; });
    (msg.zones_seek_changed || []).forEach(s => {
      const z = zones[s.zone_id];
      if (z && z.now_playing) z.now_playing.seek_position = s.seek_position;
      if (seekOnly && active() && s.zone_id === currentId) state.set({ position: s.seek_position, positionAt: Date.now() });
    });
  }
  if (!seekOnly) publish();
}

function control(cmd, value) {
  const z = zones[currentId];
  if (!transport || !z) return Promise.reject(new Error('No Roon zone'));
  return new Promise((resolve, reject) => {
    const done = err => err ? reject(new Error(String(err))) : resolve();
    if (cmd === 'seek') return transport.seek(z, 'absolute', Math.max(0, Math.round(value)), done);
    const map = { playpause: 'playpause', play: 'play', pause: 'pause', next: 'next', previous: 'previous', stop: 'stop' };
    if (!map[cmd]) return reject(new Error('Unknown command'));
    transport.control(z, map[cmd], done);
  });
}

function getArt(key) {
  if (artCache.has(key)) return Promise.resolve(artCache.get(key));
  if (!image) return Promise.reject(new Error('Not connected'));
  return new Promise((resolve, reject) => {
    image.get_image(key, { scale: 'fit', width: 700, height: 700, format: 'image/jpeg' }, (err, type, body) => {
      if (err) return reject(new Error(String(err)));
      const v = { type, body };
      artCache.set(key, v);
      if (artCache.size > 30) artCache.delete(artCache.keys().next().value);
      resolve(v);
    });
  });
}

function zoneNames() { return Object.values(zones).map(z => z.display_name).sort(); }

function start() {
  roon.init_services({
    required_services: [RoonApiTransport, RoonApiImage],
    provided_services: [svc]
  });
  svc.set_status('Waiting for Roon Core', true);
  roon.start_discovery();
  settings.on('change', publish);
  publish();
}

module.exports = { start, control, getArt, zoneNames, republish: publish };
