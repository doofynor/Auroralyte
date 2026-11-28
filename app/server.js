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
const { FONTS } = require('./lib/fonts');

const DEMO = !!process.env.AURORALYTE_DEMO;
const PORT = Number(process.env.PORT || 8080);
const BG_DIR = path.join(settings.DATA_DIR, 'backgrounds');
const demo = DEMO ? require('./lib/demo') : null;
const roon = DEMO ? null : require('./lib/roon');

const app = express();
app.use(express.json({ limit: '50kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/fonts', express.static(path.join(__dirname, 'node_modules', '@fontsource')));
app.use('/backgrounds', express.static(BG_DIR));

const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => res.status(500).json({ error: e.message }));
const adapter = () => DEMO ? demo : roon;

// ---- state / settings
app.get('/api/state', (_req, res) => res.json(state.data));
app.get('/api/settings', (_req, res) => res.json(settings.get()));
app.post('/api/settings', (req, res) => res.json(settings.update(req.body || {})));

app.get('/api/meta', wrap(async (_req, res) => res.json({
  fonts: Object.keys(FONTS).map(name => ({ name, pkg: FONTS[name] })),
  meterStyles: [{ id: 'needle', name: 'Analog needles' }, { id: 'leds', name: 'LED bars' }, { id: 'columns', name: 'LED columns' }],
  dacs: outputs.dacs, cards: outputs.cards(), sources: await services.status(), demo: DEMO,
  backgrounds: fs.readdirSync(BG_DIR).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).sort()
})));

// ---- transport
app.post('/api/control', wrap(async (req, res) => {
  const { cmd, value } = req.body || {};
  await adapter().control(cmd, Number(value));
  res.json({ ok: true });
}));

app.get('/api/art', wrap(async (req, res) => {
  const key = String(req.query.k || '');
  const a = DEMO ? demo.art(key) : await roon.getArt(key);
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
app.post('/api/reboot', wrap(async (_req, res) => { res.json({ ok: true }); setTimeout(() => services.reboot().catch(() => {}), 500); }));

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
const wss = new WebSocketServer({ server, path: '/ws' });
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = msg => wss.clients.forEach(ws => send(ws, msg));
wss.on('connection', ws => { send(ws, { type: 'settings', data: settings.get() }); send(ws, { type: 'state', data: state.data }); });
state.on('change', d => broadcast({ type: 'state', data: d }));

let lastSource = settings.get().source;
settings.on('change', d => {
  broadcast({ type: 'settings', data: d });
  if (!DEMO) levels.sync(lv => broadcast({ type: 'levels', ...lv }));
  lastSource = d.source;
});

// ---- start
if (DEMO) {
  demo.start();
  const t0 = Date.now();
  setInterval(() => broadcast({ type: 'levels', ...demo.levelAt((Date.now() - t0) / 1000) }), 33);
} else {
  roon.start();
  levels.sync(lv => broadcast({ type: 'levels', ...lv }));
  services.activate(settings.get().source).catch(e => console.error('activate failed:', e.message));
}
server.listen(PORT, () => console.log(`Auroralyte app on :${PORT}${DEMO ? ' (demo)' : ''}`));
