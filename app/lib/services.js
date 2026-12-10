'use strict';
const { execFile } = require('child_process');
const fs = require('fs');
const DEV = !!process.env.AURORALYTE_DEV;

// source id -> systemd unit and install marker
const SOURCES = {
  roon: { unit: 'roonbridge.service', marker: '/opt/RoonBridge/start.sh', label: 'Roon Bridge' },
  plex: { unit: 'caldera-music.service', marker: '/usr/bin/caldera-music', label: 'Plex (Caldera Music)', comingSoon: true }
};

const sudo = (...args) => new Promise((resolve, reject) =>
  execFile('sudo', ['-n', ...args], (err, out, errOut) => err ? reject(new Error(errOut || err.message)) : resolve(out)));

async function activate(source) {
  if (DEV) return;
  for (const [id, s] of Object.entries(SOURCES)) {
    if (id !== source) await sudo('systemctl', 'stop', s.unit).catch(() => {});
  }
  const s = SOURCES[source];
  if (s && fs.existsSync(s.marker)) await sudo('systemctl', 'start', s.unit);
}

const isActive = unit => new Promise(res => execFile('systemctl', ['is-active', unit], (e, out) => res(String(out).trim() === 'active')));

async function status() {
  const out = {};
  for (const [id, s] of Object.entries(SOURCES)) {
    out[id] = { label: s.label, installed: fs.existsSync(s.marker), active: DEV ? false : await isActive(s.unit), comingSoon: !!s.comingSoon };
  }
  return out;
}
const reboot = () => DEV ? Promise.resolve() : sudo('systemctl', 'reboot');
const poweroff = () => DEV ? Promise.resolve() : sudo('systemctl', 'poweroff');
module.exports = { activate, status, reboot, poweroff, sudo, isActive, SOURCES };
