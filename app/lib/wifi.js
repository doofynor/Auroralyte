'use strict';
const { spawn } = require('child_process');
const DEV = !!process.env.AURORALYTE_DEV;
const SCRIPT = '/opt/auroralyte/scripts/wifi.sh';

function run(args, stdin) {
  return new Promise((resolve, reject) => {
    const p = spawn('sudo', ['-n', SCRIPT, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', code => code === 0 ? resolve(out) : reject(new Error((err || out || 'failed').trim().split('\n').pop())));
    p.stdin.end(stdin === undefined ? '' : stdin + '\n');
  });
}
// nmcli -t output: fields separated by ':' with literal colons escaped as '\:'
function splitT(line) {
  const parts = []; let cur = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && i + 1 < line.length) { cur += line[i + 1]; i++; }
    else if (line[i] === ':') { parts.push(cur); cur = ''; }
    else cur += line[i];
  }
  parts.push(cur);
  return parts;
}
function parseScan(text) {
  const seen = new Map();
  text.split('\n').filter(Boolean).forEach(l => {
    const [inUse, ssid, signal, security] = splitT(l);
    if (!ssid) return;
    const n = { ssid, signal: Number(signal) || 0, secure: !!security && security !== '--', connected: inUse === '*' };
    const o = seen.get(ssid);
    if (!o || n.signal > o.signal || n.connected) seen.set(ssid, { ...n, connected: !!(n.connected || (o && o.connected)) });
  });
  return [...seen.values()].sort((a, b) => Number(b.connected) - Number(a.connected) || b.signal - a.signal);
}
function parseStatus(text) {
  let wifi = null, ip = '', country = '', blocked = false;
  text.split('\n').filter(Boolean).forEach(l => {
    if (l.startsWith('IP:')) { ip = l.slice(3); return; }
    if (l.startsWith('COUNTRY:')) { country = l.slice(8); return; }
    if (l.startsWith('BLOCKED:')) { blocked = l.slice(8) === 'yes'; return; }
    const [dev, type, state, conn] = splitT(l);
    if (type === 'wifi') wifi = { device: dev, state, connection: conn === '--' ? '' : conn };
  });
  return { wifi, ip, country, blocked };
}
const DEMO_NETS = [{ ssid: 'Home-5G', signal: 82, secure: true, connected: true }, { ssid: 'Neighbour', signal: 55, secure: true, connected: false }, { ssid: 'Guest', signal: 40, secure: false, connected: false }];
// ---- static IP
function parseKV(text) {
  const o = {};
  text.split('\n').filter(Boolean).forEach(l => {
    const i = l.indexOf(':'); if (i < 0) return;
    const k = l.slice(0, i).replace(/\[\d+\]$/, ''), v = l.slice(i + 1).replace(/\\:/g, ':').trim();
    if (v && v !== '--') o[k] = o[k] ? o[k] + ',' + v : v;
  });
  return o;
}
const firstAddr = v => (v || '').split(/[,\s]+/)[0] || '';
function parseIpInfo(name, type, device, text) {
  const kv = parseKV(text), cfg = firstAddr(kv['ipv4.addresses']), cur = firstAddr(kv['IP4.ADDRESS']);
  const split = a => { const m = a.match(/^([\d.]+)\/(\d+)$/); return m ? { address: m[1], prefix: Number(m[2]) } : { address: '', prefix: 24 }; };
  return {
    name, type: /wireless/.test(type) ? 'wifi' : 'ethernet', device, method: kv['ipv4.method'] === 'manual' ? 'manual' : 'auto',
    cfg: { ...split(cfg), gateway: kv['ipv4.gateway'] || '', dns: (kv['ipv4.dns'] || '').replace(/\s+/g, ',') },
    current: { ...split(cur), gateway: kv['IP4.GATEWAY'] || '', dns: kv['IP4.DNS'] || '' }
  };
}
let demoIp = { name: 'Wired connection 1', type: 'ethernet', device: 'eth0', method: 'auto', cfg: { address: '', prefix: 24, gateway: '', dns: '' }, current: { address: '192.168.1.50', prefix: 24, gateway: '192.168.1.1', dns: '192.168.1.1' } };
async function ipInfo() {
  if (DEV) return [demoIp];
  const conns = (await run(['conns'])).split('\n').filter(Boolean).map(splitT).filter(c => /ethernet|wireless/.test(c[1])).slice(0, 3);
  const out = [];
  for (const [name, type, device] of conns) out.push(parseIpInfo(name, type, device, await run(['ip-show', name, device])));
  return out;
}
const ip4 = s => { const m = String(s).match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/); return m && m.slice(1).every(x => Number(x) <= 255) ? m.slice(1).reduce((a, x) => a * 256 + Number(x), 0) : null; };
function validateStatic({ address, prefix, gateway, dns }) {
  const a = ip4(address), g = ip4(gateway), p = Number(prefix);
  if (a === null) throw new Error('The IP address is not valid.');
  if (!Number.isInteger(p) || p < 1 || p > 32) throw new Error('The prefix must be between 1 and 32 (24 means 255.255.255.0).');
  if (g === null) throw new Error('The gateway is not valid.');
  const mask = p === 32 ? 0xffffffff : (0xffffffff << (32 - p)) >>> 0;
  if (((a & mask) >>> 0) !== ((g & mask) >>> 0)) throw new Error('The gateway is outside this network. Check the address, prefix and gateway.');
  const list = String(dns || '').split(/[,\s]+/).filter(Boolean);
  if (list.length > 3 || list.some(d => ip4(d) === null)) throw new Error('DNS servers must be valid IPv4 addresses, separated by commas.');
  return { addr: `${address}/${p}`, gateway, dns: list.join(',') };
}
const ipSet = (name, v) => { if (DEV) { demoIp = { ...demoIp, name, method: 'manual', cfg: { address: v.addr.split('/')[0], prefix: Number(v.addr.split('/')[1]), gateway: v.gateway, dns: v.dns }, current: { address: v.addr.split('/')[0], prefix: Number(v.addr.split('/')[1]), gateway: v.gateway, dns: v.dns } }; return Promise.resolve(); } return run(['ip-set', name, v.addr, v.gateway, v.dns]); };
const ipAuto = name => { if (DEV) { demoIp = { ...demoIp, method: 'auto', cfg: { address: '', prefix: 24, gateway: '', dns: '' } }; return Promise.resolve(); } return run(['ip-auto', name]); };

module.exports = {
  parseKV, parseIpInfo, validateStatic, ipInfo, ipSet, ipAuto,
  splitT, parseScan, parseStatus,
  status: async () => DEV ? { wifi: { device: 'wlan0', state: 'connected', connection: 'Home-5G' }, ip: '192.168.1.50', country: 'NO', blocked: false } : parseStatus(await run(['status'])),
  scan: async cc => DEV ? DEMO_NETS : parseScan(await run(['scan', /^[A-Z]{2}$/.test(cc || '') ? cc : ''])),
  connect: (ssid, psk) => DEV ? Promise.resolve() : run(['connect', ssid], psk || ''),
  forget: ssid => DEV ? Promise.resolve() : run(['forget', ssid]),
  country: cc => DEV ? Promise.resolve() : run(['country', cc])
};
