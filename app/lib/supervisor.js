'use strict';
// Self-healing: tells systemd's watchdog the app is alive, and restarts the touchscreen browser if it stops reporting.
const http = require('http');
const { execFile } = require('child_process');
const services = require('./services');
const DEV = !!process.env.AURORALYTE_DEV;

const STARTED = Date.now();
let lastBeat = Date.now(), restarts = [];

const beat = () => { lastBeat = Date.now(); };

function notify(msg) { execFile('systemd-notify', [msg], () => {}); }

function healthy(port) {
  return new Promise(resolve => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/state', timeout: 4000 }, r => { r.resume(); resolve(r.statusCode === 200); });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}
// Decide whether to restart the browser. Pure function so it can be tested.
function shouldRestartKiosk({ now, lastBeat, started, restarts }) {
  if (now - started < 180000) return false;                 // give the screen time to start after boot
  if (now - lastBeat < 90000) return false;                 // heard from it recently
  return restarts.filter(t => now - t < 3600000).length < 5; // never flap more than 5 times an hour
}

function start(port) {
  // systemd watchdog (WatchdogSec= in the unit): if this process hangs, pings stop and systemd restarts it
  if (process.env.NOTIFY_SOCKET) {
    setInterval(async () => { if (await healthy(port)) notify('WATCHDOG=1'); }, 10000);
    notify('READY=1');
  }
  if (DEV) return;
  setInterval(async () => {
    const now = Date.now();
    if (!shouldRestartKiosk({ now, lastBeat, started: STARTED, restarts })) return;
    if (!(await services.isActive('auroralyte-kiosk.service'))) return;
    console.error('touchscreen browser stopped reporting; restarting it');
    restarts.push(now); lastBeat = now;
    services.sudo('systemctl', 'restart', 'auroralyte-kiosk.service').catch(e => console.error('kiosk restart failed:', e.message));
  }, 20000);
}
module.exports = { start, beat, shouldRestartKiosk };
