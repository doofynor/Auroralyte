'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const settings = require('./lib/settings');
const state = require('./lib/state');
const services = require('./lib/services');
const outputs = require('./lib/outputs');
const levels = require('./lib/levels');
const stream = require('./lib/stream');
const wifi = require('./lib/wifi');
const display = require('./lib/display');
const weather = require('./lib/weather');
const guard = require('./lib/guard');
const supervisor = require('./lib/supervisor');
const admin = require('./lib/admin');
const airplay = require('./lib/airplay');
const updater = require('./lib/updater');

// Never limp along in an unknown state: log and let systemd restart us within a second or two
process.on('uncaughtException', e => { console.error('uncaught exception:', e); setTimeout(() => process.exit(1), 100); });
process.on('unhandledRejection', e => console.error('unhandled rejection:', e));
const { FONTS, weightsFor } = require('./lib/fonts');

const DEMO = !!process.env.AURORALYTE_DEMO;
const PORT = Number(process.env.PORT || 8080);
const BG_DIR = path.join(settings.DATA_DIR, 'backgrounds');
const demo = DEMO ? require('./lib/demo') : null;
const roon = DEMO ? null : require('./lib/roon');

const os = require('os');
const VERSION = require('./package.json').version;
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', false);
app.use(guard.headers, guard.sameOrigin, guard.rateLimit());
app.use(express.json({ limit: '50kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/qrcode.js', (_req, res) => res.sendFile(path.join(__dirname, 'node_modules', 'qrcode-generator', 'qrcode.js')));
app.use('/fonts', express.static(path.join(__dirname, 'node_modules', '@fontsource')));
app.use('/backgrounds', express.static(BG_DIR));

const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => res.status(500).json({ error: e.message }));
const adapter = () => DEMO ? demo : roon;

// ---- state / settings
app.get('/api/state', (_req, res) => res.json(state.data));
app.get('/api/settings', (_req, res) => res.json(settings.get()));
app.post('/api/settings', (req, res) => res.json(settings.update(req.body || {})));

app.get('/api/meta', wrap(async (_req, res) => res.json({
  fonts: Object.keys(FONTS).map(name => ({ name, pkg: FONTS[name], weights: weightsFor(FONTS[name]) })),
  meterStyles: [{ id: 'needle', name: 'Analog needles' }, { id: 'leds', name: 'LED bars' }, { id: 'columns', name: 'LED columns' }],
  dacs: outputs.dacs, cards: outputs.cards(), sources: await services.status(), demo: DEMO,
  airplay: { installed: DEMO || fs.existsSync('/usr/local/bin/shairport-sync'), card: settings.get().output.airplayCard, volume: settings.get().output.airplayVolume, running: DEMO ? false : await services.isActive('auroralyte-airplay.service') },
  tap: { card: settings.get().output.tapCard, active: DEMO ? true : await services.isActive('auroralyte-tap.service') },
  backgrounds: fs.readdirSync(BG_DIR).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).sort()
})));

// ---- device info (shown on the first-time setup screen)
app.get('/api/info', (_req, res) => {
  const ips = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) ips.push({ name, address: a.address });
  }
  res.json({ hostname: os.hostname(), ips, port: PORT, version: VERSION, uptime: Math.round(os.uptime()) });
});

// ---- transport
app.post('/api/control', wrap(async (req, res) => {
  if (state.data.source === 'airplay') return res.status(409).json({ error: 'Control AirPlay playback from your phone or Mac.' });
  const { cmd, value } = req.body || {};
  await adapter().control(cmd, Number(value));
  res.json({ ok: true });
}));

app.get('/api/art', wrap(async (req, res) => {
  const key = String(req.query.k || '');
  const a = key.startsWith('ap-') ? await airplay.getArt() : DEMO ? demo.art(key) : await roon.getArt(key);
  res.set('Cache-Control', 'public, max-age=86400').type(a.type).send(a.body);
}));

app.get('/api/roon/zones', (_req, res) => res.json(DEMO ? ['Demo zone'] : roon.zoneNames()));

// ---- source / output
app.post('/api/source', wrap(async (req, res) => {
  const s = req.body && req.body.source;
  if (!['roon', 'plex'].includes(s)) return res.status(400).json({ error: 'Unknown source' });
  if (services.SOURCES[s].comingSoon) return res.status(400).json({ error: 'Not available yet' });
  settings.update({ source: s });
  await services.activate(s);
  res.json({ ok: true });
}));
app.post('/api/output', wrap(async (req, res) => res.json(await outputs.apply(String((req.body || {}).id)))));
app.post('/api/poweroff', wrap(async (_req, res) => { res.json({ ok: true }); setTimeout(() => services.poweroff().catch(() => {}), 500); }));
app.post('/api/reboot', wrap(async (_req, res) => { res.json({ ok: true }); setTimeout(() => services.reboot().catch(() => {}), 500); }));

app.post('/api/airplay', wrap(async (req, res) => { const b = req.body || {}; await outputs.setAirplay(b.card, b.volume); res.json({ ok: true }); }));
app.post('/api/tap', wrap(async (req, res) => { await outputs.setTap((req.body || {}).card); res.json({ ok: true }); }));

// ---- network
app.get('/api/wifi/status', wrap(async (_req, res) => res.json(await wifi.status())));
app.get('/api/wifi/scan', wrap(async (req, res) => res.json(await wifi.scan(String(req.query.country || '')))));
app.post('/api/wifi/connect', wrap(async (req, res) => {
  const { ssid, psk } = req.body || {};
  if (typeof ssid !== 'string' || !ssid || ssid.length > 32 || /[\r\n]/.test(ssid)) return res.status(400).json({ error: 'Bad network name' });
  if (psk !== undefined && (typeof psk !== 'string' || psk.length > 63 || /[\r\n]/.test(psk))) return res.status(400).json({ error: 'Bad password' });
  await wifi.connect(ssid, psk);
  res.json({ ok: true });
}));
app.post('/api/wifi/forget', wrap(async (req, res) => { await wifi.forget(String((req.body || {}).ssid || '')); res.json({ ok: true }); }));
app.post('/api/wifi/country', wrap(async (req, res) => { await wifi.country(String((req.body || {}).code || '')); res.json({ ok: true }); }));

let ipPending = null;   // { name, until, timer }: a static IP waiting to be confirmed
const clearPending = () => { if (ipPending) { clearTimeout(ipPending.timer); ipPending = null; } };
app.get('/api/net/ip', wrap(async (_req, res) => res.json({ connections: await wifi.ipInfo(), pending: ipPending ? Math.max(0, Math.round((ipPending.until - Date.now()) / 1000)) : 0 })));
app.post('/api/net/ip', wrap(async (req, res) => {
  const b = req.body || {}, name = String(b.connection || '');
  const known = (await wifi.ipInfo()).find(c => c.name === name);
  if (!known) return res.status(400).json({ error: 'Unknown connection' });
  if (b.mode === 'auto') { clearPending(); await wifi.ipAuto(name); return res.json({ ok: true }); }
  let v; try { v = wifi.validateStatic(b); } catch (e) { return res.status(400).json({ error: e.message }); }
  clearPending();
  // Safety net: unless confirmed within 90 s, go back to automatic (DHCP) so a wrong address cannot lock you out
  ipPending = { name, until: Date.now() + 90000, timer: setTimeout(() => { ipPending = null; wifi.ipAuto(name).catch(() => {}); }, 90000) };
  res.json({ ok: true, revertIn: 90 });
  setTimeout(() => wifi.ipSet(name, v).catch(() => {}), 300);
}));
app.post('/api/net/ip/confirm', (_req, res) => { clearPending(); res.json({ ok: true }); });

// ---- display resolution
app.get('/api/display', wrap(async (_req, res) => res.json(await display.info())));
app.post('/api/display', wrap(async (req, res) => { const b = req.body || {}; await display.apply(String(b.mode || ''), String(b.output || '')); res.json({ ok: true }); }));

// ---- weather
app.get('/api/geocode', wrap(async (req, res) => res.json(await weather.geocode(String(req.query.q || '').slice(0, 80)))));
app.get('/api/weather', (_req, res) => weather.get().then(w => res.json({ weather: w })).catch(e => res.status(502).json({ error: e.message })));

// ---- over-the-air updates
app.get('/api/update', (_req, res) => res.json(updater.status()));
app.post('/api/update/check', wrap(async (_req, res) => { try { res.json(await updater.check()); } catch (e) { res.status(400).json({ error: e.message, ...updater.status() }); } }));
app.post('/api/update/install', wrap(async (_req, res) => { try { res.json(await updater.install()); } catch (e) { res.status(400).json({ error: e.message }); } }));
app.post('/api/update/token', wrap(async (req, res) => { try { await updater.setToken(String((req.body || {}).token || '')); res.json({ ok: true }); } catch (e) { res.status(400).json({ error: e.message }); } }));

// ---- admin
app.get('/api/admin', wrap(async (_req, res) => res.json({ ssh: await admin.sshStatus(), splash: await admin.splashStatus().catch(() => 'missing') })));
app.post('/api/admin/splash', wrap(async (req, res) => { await admin.splashSet(!!(req.body || {}).enabled); res.json({ ok: true }); }));
app.post('/api/admin/ssh', wrap(async (req, res) => { await admin.sshSet(!!(req.body || {}).enabled); res.json({ ok: true }); }));
app.post('/api/admin/password', wrap(async (req, res) => {
  try { await admin.setPassword((req.body || {}).password); } catch (e) { return res.status(400).json({ error: e.message }); }
  res.json({ ok: true });
}));

// ---- backgrounds
app.post('/api/backgrounds', express.raw({ type: '*/*', limit: '8mb' }), wrap(async (req, res) => {
  const name = String(req.query.name || 'background.jpg').replace(/[^\w.-]/g, '_').slice(-60);
  if (!/\.(jpe?g|png|webp)$/i.test(name)) return res.status(400).json({ error: 'Use .jpg, .png or .webp' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Empty upload' });
  fs.writeFileSync(path.join(BG_DIR, name), req.body);
  res.json({ name });
}));
app.delete('/api/backgrounds/:name', wrap(async (req, res) => {
  const name = req.params.name.replace(/[^\w.-]/g, '_');
  fs.rmSync(path.join(BG_DIR, name), { force: true });
  if (settings.get().theme.bgImage === name) settings.update({ theme: { bgImage: '', bgMode: 'gradient' } });
  res.json({ ok: true });
}));

// ---- backlight (screensaver dimming on the official 7" display)
app.post('/api/backlight', wrap(async (req, res) => {
  const v = Math.min(1, Math.max(0, Number((req.body || {}).value)));
  try {
    const root = '/sys/class/backlight';
    const dev = fs.readdirSync(root)[0];
    const max = Number(fs.readFileSync(path.join(root, dev, 'max_brightness'), 'utf8'));
    fs.writeFileSync(path.join(root, dev, 'brightness'), String(Math.max(1, Math.round(max * v))));
    res.json({ ok: true });
  } catch (_) { res.json({ ok: false }); } // no backlight device (dev machine) is fine
}));

// ---- websocket
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = msg => wss.clients.forEach(ws => send(ws, msg));
wss.on('connection', ws => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', m => { try { const d = JSON.parse(m); if (d && d.type === 'hb' && d.kiosk) supervisor.beat(); } catch (_) { /* ignore */ } });
  ws.on('error', () => {});
  send(ws, { type: 'settings', data: settings.get() }); send(ws, { type: 'state', data: state.data });
});
// drop dead connections (phones that left the Wi-Fi, sleeping laptops)
setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 30000);
state.on('change', d => broadcast({ type: 'state', data: d }));

settings.on('change', d => broadcast({ type: 'settings', data: d }));
// Meters on/off or a different DAC: load or remove the meter loopback to match (so Roon only lists it while it is needed)
let prevMeters = settings.get().meters.enabled, prevTap = settings.get().output.tapCard, tapTimer = null;
settings.on('change', d => {
  if (d.meters.enabled === prevMeters && d.output.tapCard === prevTap) return;
  prevMeters = d.meters.enabled; prevTap = d.output.tapCard;
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => outputs.applyMeters().catch(e => console.error('meters:', e.message)), 600);
});

// ---- start
if (DEMO) {
  demo.start();
  state.set({ stream: 'DIRECT · 96 kHz · S32' });
  const t0 = Date.now();
  setInterval(() => broadcast({ type: 'levels', ...demo.levelAt((Date.now() - t0) / 1000) }), 33);
} else {
  roon.start();
  updater.start();
  outputs.reconcileMeters().catch(e => console.error('meters reconcile:', e.message));
  airplay.start();
  // First-time convenience: with exactly one real sound card (your DAC), set AirPlay up to use it
  setTimeout(() => { try { const c = outputs.cards().filter(x => x.id !== 'Loopback' && !/^vc4hdmi/.test(x.id)); if (!settings.get().output.airplayCard && c.length === 1 && fs.existsSync('/usr/local/bin/shairport-sync')) outputs.setAirplay(c[0].id, 'fixed').catch(e => console.error('airplay auto-setup:', e.message)); } catch (_) { /* ignore */ } }, 15000);
  levels.start(lv => broadcast({ type: 'levels', ...lv }));
  setInterval(() => { if (state.airplayActive) return; const st = stream.current(); if (st.label !== state.data.stream) state.set({ stream: st.label }); }, 1000);
  services.activate(settings.get().source).catch(e => console.error('activate failed:', e.message));
}
server.listen(PORT, () => { console.log(`Auroralyte app on :${PORT}${DEMO ? ' (demo)' : ''}`); if (!DEMO) supervisor.start(PORT); });
process.on('SIGTERM', () => { server.close(); setTimeout(() => process.exit(0), 300); });
