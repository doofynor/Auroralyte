'use strict';
// Over-the-air updates from GitHub Releases. Checks for a newer "auroralyte-update-X.Y.Z.tar.gz", downloads it,
// verifies its SHA-256 checksum, then hands it to ota-apply.sh, which backs up, applies and rolls back on failure.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const settings = require('./settings');

const VERSION = require('../package.json').version;
const DEV = !!process.env.AURORALYTE_DEV;
const TEST_API = process.env.AURORALYTE_GITHUB_API;                       // tests only
const API = TEST_API || 'https://api.github.com';
const TOKEN_FILE = process.env.AURORALYTE_UPDATE_TOKEN || '/etc/auroralyte/update-token';
const RESULT_FILE = process.env.AURORALYTE_OTA_STATUS || '/var/lib/auroralyte/ota-status.json';
const TMP = process.env.AURORALYTE_OTA_TMP || '/var/tmp';
const MAX_BYTES = 300 * 1024 * 1024;
const ASSET_RE = /^auroralyte-update-(\d+\.\d+\.\d+)\.tar\.gz$/;
const HOST_OK = /(^|\.)(github\.com|githubusercontent\.com)$/;

const st = { phase: 'idle', message: '', current: VERSION, latest: null, available: false, notes: '', lastCheck: 0, progress: 0 };
let found = null;      // { version, asset, sha }

const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const readToken = () => { try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (_) { return ''; } };
const safeUrl = u => { try { const x = new URL(u); return TEST_API ? true : (x.protocol === 'https:' && HOST_OK.test(x.hostname)); } catch (_) { return false; } };

async function gh(url, accept = 'application/vnd.github+json') {
  if (!safeUrl(url)) throw new Error('Refusing to use an unexpected address.');
  const headers = { 'User-Agent': 'auroralyte-updater', Accept: accept };
  const t = readToken(); if (t) headers.Authorization = 'Bearer ' + t;
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(30000), redirect: 'follow' });
  if (r.status === 404) throw new Error(t ? 'Repository or release not found (check the name and the access token).' : 'Repository not found. If it is private, add an access token below.');
  if (r.status === 401) throw new Error('The access token was refused.');
  if (r.status === 403 || r.status === 429) throw new Error('GitHub is limiting requests right now. Try again in a while.');
  if (!r.ok) throw new Error('GitHub answered ' + r.status);
  return r;
}

async function check() {
  const repo = settings.get().update.repo;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Enter the repository as owner/name.');
  st.phase = 'checking'; st.message = 'Checking…';
  try {
    const releases = await (await gh(`${API}/repos/${repo}/releases?per_page=15`)).json();
    let best = null;
    for (const rel of releases) {
      if (rel.draft) continue;
      for (const a of rel.assets || []) {
        const m = a.name.match(ASSET_RE); if (!m) continue;
        const sha = (rel.assets || []).find(x => x.name === a.name + '.sha256');
        if (sha && (!best || cmp(m[1], best.version) > 0)) best = { version: m[1], asset: a, sha, notes: String(rel.body || '').slice(0, 600) };
      }
    }
    st.lastCheck = Date.now(); st.current = VERSION;
    if (!best) { found = null; st.latest = null; st.available = false; st.notes = ''; st.message = 'No update packages found in that repository.'; }
    else {
      found = best; st.latest = best.version; st.available = cmp(best.version, VERSION) > 0; st.notes = best.notes;
      st.message = st.available ? `Version ${best.version} is available.` : 'You have the latest version.';
    }
  } catch (e) { st.message = e.message; throw e; } finally { st.phase = 'idle'; }
  return status();
}

function sha256File(file) {
  return new Promise((resolve, reject) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject); });
}

async function install() {
  if (!found || !st.available) throw new Error('No update is available.');
  if (['downloading', 'verifying', 'installing'].includes(st.phase)) throw new Error('An update is already in progress.');
  const target = path.join(TMP, 'auroralyte-update.tar.gz'), part = target + '.part';
  try {
    st.phase = 'downloading'; st.progress = 0; st.message = `Downloading ${found.version}…`;
    const priv = !!readToken();
    const res = await gh(priv ? found.asset.url : found.asset.browser_download_url, priv ? 'application/octet-stream' : '*/*');
    const total = Number(found.asset.size) || 0;
    if (total > MAX_BYTES) throw new Error('The update file is unexpectedly large.');
    const out = fs.createWriteStream(part); let got = 0;
    for await (const chunk of res.body) {
      got += chunk.length; if (got > MAX_BYTES) throw new Error('The update file is unexpectedly large.');
      if (!out.write(chunk)) await new Promise(r => out.once('drain', r));
      st.progress = total ? Math.round(100 * got / total) : 0;
    }
    await new Promise((r, j) => out.end(e => e ? j(e) : r()));
    st.phase = 'verifying'; st.message = 'Verifying the download…';
    const wantLine = await (await gh(priv ? found.sha.url : found.sha.browser_download_url, priv ? 'application/octet-stream' : '*/*')).text();
    const want = (wantLine.match(/\b[a-f0-9]{64}\b/i) || [''])[0].toLowerCase();
    const have = await sha256File(part);
    if (!want || want !== have) { fs.rmSync(part, { force: true }); throw new Error('The download did not match its checksum, so it was discarded.'); }
    fs.renameSync(part, target);
    st.phase = 'installing'; st.message = 'Installing. The screen will restart in a moment…';
    if (DEV) { st.phase = 'idle'; st.message = 'Downloaded and verified (test mode: not installed).'; return status(); }
    await new Promise((resolve, reject) => execFile('sudo', ['-n', '/usr/bin/systemd-run', '--unit=auroralyte-ota', '--collect', '/opt/auroralyte/scripts/ota-apply.sh', target],
      (e, _o, err) => e ? reject(new Error((err || e.message).trim().split('\n').pop())) : resolve()));
  } catch (e) { st.phase = 'idle'; st.message = e.message; fs.rmSync(part, { force: true }); throw e; }
  return status();
}

function lastResult() { try { return JSON.parse(fs.readFileSync(RESULT_FILE, 'utf8')); } catch (_) { return null; } }
function status() { return { ...st, repo: settings.get().update.repo, hasToken: !!readToken(), result: lastResult() }; }

function setToken(token) {
  if (token && !/^[A-Za-z0-9_\-]{20,255}$/.test(token)) return Promise.reject(new Error('That does not look like a GitHub access token.'));
  if (DEV) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const p = require('child_process').spawn('sudo', ['-n', '/opt/auroralyte/scripts/set-update-token.sh', token ? 'set' : 'clear'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let err = ''; p.stderr.on('data', d => { err += d; });
    p.on('close', c => c === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || 'failed')));
    p.stdin.end(token ? token + '\n' : '');
  });
}

function start() {
  const tick = () => { const u = settings.get().update; if (u.autoCheck && u.repo) check().catch(() => {}); };
  setTimeout(tick, 90 * 1000);
  setInterval(tick, 24 * 3600 * 1000);
}
module.exports = { check, install, status, setToken, start, cmp };
