'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kiosk = new URLSearchParams(location.search).has('kiosk') || ['127.0.0.1', 'localhost'].includes(location.hostname);   // the Pi's own screen
  document.body.classList.add(kiosk ? 'kiosk' : 'web');
  let S = null, ST = null, META = null, ws = null, scaleNow = 1;
  const lev = { l: 0, r: 0, pl: 0, pr: 0, at: 0 };
  const disp = { l: 0, r: 0, hl: 0, hr: 0, tl: 0, tr: 0 };

  const api = (path, method = 'GET', body) =>
    fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; });
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const get = (o, p) => p.split('.').reduce((a, k) => a && a[k], o);
  const nest = (p, v) => p.split('.').reverse().reduce((a, k) => ({ [k]: a }), v);

  // ---------- stage: scale the design to any resolution (touchscreen) or use the responsive layout (browser)
  function layoutStage() {
    const vw = window.innerWidth, vh = window.innerHeight, st = $('#stage');
    let s = 1;
    if (kiosk) {
      s = Math.min(vw, vh) / 480 * ((S && S.display && S.display.uiScale) || 1);
      st.style.width = (vw / s) + 'px'; st.style.height = (vh / s) + 'px'; st.style.transform = `scale(${s})`;
    }
    scaleNow = s;
    const W = vw / s, H = vh / s;
    document.body.classList.toggle('narrow', kiosk ? W < H : W < 700);
    document.documentElement.style.setProperty('--sw', W + 'px');
    sizeCanvas();
  }
  window.addEventListener('resize', layoutStage);

  // ---------- boot overlay: stay up until settings and state arrived (and at least 1.5 s)
  const bootAt = Date.now(); let gotS = false, gotST = false, bootGone = false;
  function maybeHideBoot() {
    if (bootGone || !gotS || !gotST) return;
    bootGone = true;
    setTimeout(() => { $('#boot').classList.add('gone'); setTimeout(() => $('#boot').remove(), 900); }, Math.max(0, 1500 - (Date.now() - bootAt)));
  }

  // ---------- websocket
  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'settings') { S = m.data; applySettings(); gotS = true; maybeHideBoot(); }
      else if (m.type === 'state') { ST = m.data; applyState(); gotST = true; maybeHideBoot(); }
      else if (m.type === 'levels') { lev.l = m.l; lev.r = m.r; lev.pl = m.pl; lev.pr = m.pr; lev.at = performance.now(); }
    };
    ws.onclose = () => setTimeout(connect, 1500);
    ws.onopen = () => beat();
  }
  function beat() { if (kiosk && ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'hb', kiosk: true })); }
  setInterval(beat, 10000);

  // ---------- theme
  const loadedFonts = new Set();
  function loadFont(name) {
    const f = META && META.fonts.find(x => x.name === name);
    if (!f || loadedFonts.has(f.pkg)) return;
    loadedFonts.add(f.pkg);
    (f.weights || [400, 700]).forEach(w => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `/fonts/${f.pkg}/${w}.css`; document.head.appendChild(l); });
  }
  function applySettings() {
    const t = S.theme, sc = S.screensaver, root = document.documentElement.style;
    root.setProperty('--accent', t.accent); root.setProperty('--accent2', t.accent2); root.setProperty('--text', t.text);
    root.setProperty('--bg1', t.bg1); root.setProperty('--bg2', t.bg2);
    root.setProperty('--dim', t.dim); root.setProperty('--blur', t.blur + 'px');
    root.setProperty('--font', `'${t.font}', system-ui, sans-serif`);
    root.setProperty('--w', t.weight); root.setProperty('--wh', Math.min(900, t.weight + 300));
    $('#weightVal').textContent = 'Weight: ' + ({ 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold' }[t.weight] || t.weight) + ' (titles and the clock are 300 heavier)';
    root.setProperty('--cs', sc.clockScale); root.setProperty('--ds', sc.dateScale); root.setProperty('--es', sc.extraScale);
    root.setProperty('--sclock', sc.clockColor); root.setProperty('--sclock2', sc.clockColor2); root.setProperty('--ts', sc.topSpace); root.setProperty('--stext', sc.textColor);
    loadFont(t.font);
    applyBackground();
    document.body.dataset.meters = S.meters.view;
    document.body.classList.toggle('wx-still', !S.weather.animate);
    document.body.classList.toggle('nometers', !S.meters.enabled);
    placeCanvas(); layoutStage(); bindControls(); resetIdle();
    $('#sensVal').textContent = 'Sensitivity: ' + (S.meters.sensitivity > 0 ? '+' : '') + S.meters.sensitivity + ' dB (raises or lowers both meters)';
    if (saverOn) { renderSaver(); loadWeather(true).then(renderSaver); }
  }
  function applyBackground() {
    const bg = $('#bg'), t = S.theme;
    bg.className = ''; bg.style.background = '';
    $('#bgdim').classList.remove('on');
    if (t.bgMode === 'solid') bg.style.background = t.bg1;
    else if (t.bgMode === 'image' && t.bgImage) { bg.style.background = `url(/backgrounds/${encodeURIComponent(t.bgImage)}) center/cover`; $('#bgdim').classList.add('on'); }
    else if (t.bgMode === 'art' && ST && ST.art) { bg.className = 'art'; bg.style.background = `url(${ST.art}) center/cover`; $('#bgdim').classList.add('on'); }
    else bg.style.background = `linear-gradient(160deg, ${t.bg1}, ${t.bg2})`;
  }

  // ---------- state
  let lastArt = null, lastStatus = null;
  function applyState() {
    $('#title').textContent = ST.title || '';
    $('#artist').textContent = ST.artist || '';
    $('#album').textContent = ST.album || '';
    $('#message').textContent = ST.title ? '' : (ST.message || '');
    $('#sourceline').textContent = ST.source === 'airplay' ? 'AirPlay' + (ST.zone && ST.zone !== 'AirPlay' ? ' · ' + ST.zone : '') : ST.connected ? ('Roon' + (ST.zone ? ' · ' + ST.zone : '')) : 'Roon';
    document.body.classList.toggle('ap-on', ST.source === 'airplay');
    $('#streamline').textContent = ST.stream || '';
    document.body.classList.toggle('playing', ST.status === 'playing');
    if (ST.art !== lastArt) {
      lastArt = ST.art;
      const img = $('#artimg');
      if (ST.art) { img.classList.remove('on'); img.onload = () => img.classList.add('on'); img.src = ST.art; } else { img.classList.remove('on'); img.removeAttribute('src'); }
      if (S && S.theme.bgMode === 'art') applyBackground();
    }
    renderSetup();
    if (ST.status !== lastStatus) {
      lastStatus = ST.status;
      if (S && ST.status === 'playing' && !S.screensaver.whilePlaying && saverOn) hideSaver();
      resetIdle();
    }
  }

  // ---------- meters
  const canvas = $('#meters');
  function placeCanvas() {
    const target = S.meters.view === 'art' ? $('#artbox') : $('#metersInline');
    if (canvas.parentElement !== target) target.appendChild(canvas);
    sizeCanvas();
  }
  function sizeCanvas() {
    const p = canvas.parentElement; if (!p) return;
    const k = scaleNow * (window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(p.offsetWidth * k)); canvas.height = Math.max(1, Math.round(p.offsetHeight * k));
  }
  function note(ctx, w, h, text) {
    ctx.fillStyle = S.theme.text; ctx.globalAlpha = .7; ctx.font = '15px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const words = text.split(' '); let line = '', y = h / 2 - 14; const lines = [];
    words.forEach(wd => { if (ctx.measureText(line + wd).width > w - 30) { lines.push(line); line = ''; } line += wd + ' '; });
    lines.push(line); lines.forEach((l, i) => ctx.fillText(l.trim(), w / 2, y + i * 22)); ctx.globalAlpha = 1;
  }
  let lastT = performance.now(), lastProg = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (S && S.meters.enabled) {
      const live = now - lev.at < 1200, g = S.meters.sensitivity / 50;
      const adj = v => Math.min(1, Math.max(0, v + (v > 0 ? g : 0)));
      const tl = live ? adj(lev.l) : 0, tr = live ? adj(lev.r) : 0;
      const k = (cur, tgt) => cur + (tgt - cur) * (1 - Math.exp(-dt / (tgt > cur ? 0.06 : 0.28)));
      disp.l = k(disp.l, tl); disp.r = k(disp.r, tr);
      const hold = (h, p, key) => { if (p >= h) { disp[key] = now; return p; } return now - disp[key] > 800 ? Math.max(p, h - dt * 0.5) : h; };
      disp.hl = hold(disp.hl, live ? adj(lev.pl) : 0, 'tl'); disp.hr = hold(disp.hr, live ? adj(lev.pr) : 0, 'tr');
      const ctx = canvas.getContext('2d'), kk = scaleNow * (window.devicePixelRatio || 1);
      ctx.setTransform(kk, 0, 0, kk, 0, 0);
      const w = canvas.width / kk, h = canvas.height / kk;
      ctx.clearRect(0, 0, w, h);
      const playing = ST && ST.status === 'playing', stale = now - lev.at > 4000;
      if (playing && stale) {
        note(ctx, w, h, ST.stream && ST.stream.startsWith('DIRECT')
          ? 'Direct (bit-perfect) path: no signal to measure. For meters set the Roon output to Loopback.'
          : 'No signal from the audio tap yet.');
      } else (Meters.styles[S.meters.style] || Meters.styles.needle)(ctx, w, h, disp, S.theme);
    }
    if (now - lastProg > 250) { lastProg = now; progress(); }
    const animating = S && S.meters.enabled && !saverOn && !document.hidden && (disp.l > 0.002 || disp.r > 0.002 || (ST && ST.status === 'playing'));
    if (animating) requestAnimationFrame(frame); else setTimeout(() => requestAnimationFrame(frame), 250);
  }
  function progress() {
    if (!ST) return;
    let pos = ST.position + (ST.status === 'playing' ? (Date.now() - ST.positionAt) / 1000 : 0);
    if (ST.length) pos = Math.min(pos, ST.length);
    $('#barfill').style.width = ST.length ? (100 * pos / ST.length) + '%' : '0%';
    $('#tpos').textContent = fmt(pos); $('#tlen').textContent = ST.length ? fmt(ST.length) : '';
  }

  // ---------- first-time setup card: address, QR code and the pairing steps while Roon isn't connected
  let info = null, lastQr = '';
  async function loadInfo() { try { info = await api('/api/info'); } catch (_) { return; } renderSetup(); renderAbout(); }
  function renderSetup() {
    const show = !!(ST && !ST.connected && ST.source === 'roon') && !saverOn;
    document.body.classList.toggle('setup-on', show); $('#setup').hidden = !show;
    if (!show || !info) return;
    const ip = info.ips[0], port = info.port ? (info.port === 80 ? '' : ':' + info.port) : '';
    if (!ip) { $('#setupNet').textContent = 'No network connection yet. Plug in an Ethernet cable, or tap the gear › Network to join Wi-Fi.'; $('#setupQr').innerHTML = ''; $('#setupUrl').textContent = 'the settings page'; lastQr = ''; return; }
    const url = `http://${ip.address}${port}`;
    $('#setupNet').textContent = `This Pi is at ${ip.address} (${info.hostname}.local).`;
    $('#setupUrl').textContent = url;
    if (url !== lastQr && window.qrcode) { lastQr = url; const q = window.qrcode(0, 'M'); q.addData(url); q.make(); $('#setupQr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
  }
  function renderAbout() {
    if (!info) return;
    $('#aboutInfo').textContent = `Auroralyte ${info.version} · ${info.hostname}.local · ` + (info.ips.length ? info.ips.map(i => `${i.address} (${i.name})`).join(', ') : 'no network address') + ' · Weather data by Open-Meteo.com';
  }
  setInterval(loadInfo, 15000);

  // ---------- transport
  const ctl = (cmd, value) => api('/api/control', 'POST', { cmd, value }).catch(() => {});
  $('#play').onclick = () => ctl('playpause');
  $('#next').onclick = () => ctl('next');
  $('#prev').onclick = () => ctl('previous');
  $('#bar').addEventListener('pointerdown', e => {
    if (!ST || !ST.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    ctl('seek', ST.length * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  });

  // Capital letter on the day and month (Norwegian, Swedish, Danish and German write them in lower case by default)
  const cap = (str, loc) => str ? str.charAt(0).toLocaleUpperCase(loc) + str.slice(1) : str;
  function fmtDate(d, loc) {
    try {
      return new Intl.DateTimeFormat(loc, { weekday: 'long', day: 'numeric', month: 'long' }).formatToParts(d)
        .map(p => (p.type === 'weekday' || p.type === 'month') ? cap(p.value, loc) : p.value).join('');
    } catch (_) { return d.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' }); }
  }

  // ---------- weather + screensaver (only the touchscreen starts the screensaver and dims the backlight)
  let wxData = null, wxAt = 0, wxHtml = '';
  async function loadWeather(force) {
    if (!S || !S.weather.enabled || !S.weather.name) { wxData = null; return; }
    if (!force && wxData && Date.now() - wxAt < 10 * 60000) return;
    try { const r = await api('/api/weather'); wxData = r.weather || null; wxAt = Date.now(); } catch (_) { /* keep old */ }
  }
  function weatherHtml() {
    if (!S || !S.weather.enabled || !wxData) return '';
    const u = S.weather.units === 'imperial' ? '°F' : '°C', loc = S.screensaver.locale;
    let h = `<div class="wx-now">${WxIcons.html(wxData.current.icon)}<span>${wxData.current.temp}${u}</span><span class="wx-where">${esc(wxData.name.split(',')[0])}</span></div>`;
    if (S.weather.forecast) {
      h += '<div class="wx-days">' + wxData.days.map(d => {
        const dn = cap(new Date(d.date + 'T12:00:00').toLocaleDateString(loc, { weekday: 'short' }), loc);
        return `<div class="wx-day"><div>${esc(dn)}</div>${WxIcons.html(d.icon)}<div><span class="hi">${d.max}°</span><span class="lo">${d.min}°</span></div></div>`;
      }).join('') + '</div>';
    }
    return h;   // the Open-Meteo credit is shown in Settings > Weather and About
  }
  function renderSaver() {
    if (!S) return;
    const sc = S.screensaver, d = new Date();
    const dot = sc.clockStyle === 'dotmatrix';
    $('#clock').hidden = dot; $('#dotclock').hidden = !dot;
    if (dot) {
      const sw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sw')) || 800;
      DotMatrix.render($('#dotclock'), DotMatrix.clockText(d, { hour24: sc.hour24, showSeconds: sc.showSeconds }),
        { cell: 16 * sc.clockScale, maxWidth: sw * 0.92, color: sc.clockColor, color2: sc.clockColor2, shape: sc.dotShape, colonOn: d.getSeconds() % 2 === 0, k: scaleNow * (window.devicePixelRatio || 1) });
    } else {
      $('#clock').textContent = d.toLocaleTimeString(sc.locale, { hour: '2-digit', minute: '2-digit', second: sc.showSeconds ? '2-digit' : undefined, hour12: !sc.hour24 });
    }
    $('#date').textContent = sc.showDate ? fmtDate(d, sc.locale) : '';
    $('#strack').textContent = sc.showTrack && ST && ST.title && ST.status === 'playing' ? ST.title + ' – ' + ST.artist : '';
    const h = weatherHtml();
    if (h !== wxHtml) { wxHtml = h; $('#weather').innerHTML = h; }   // only touch the DOM when it changed, so icon animations keep running
  }
  let idleTimer = null, saverOn = false, driftTimer = null, tickTimer = null, previewing = false, previewTimer = null;
  function resetIdle() {
    if (!kiosk || !S) return;
    clearTimeout(idleTimer);
    const playing = ST && ST.status === 'playing';
    if (S.screensaver.enabled && (!playing || S.screensaver.whilePlaying)) idleTimer = setTimeout(() => showSaver(false), S.screensaver.timeoutMin * 60000);
  }
  function showSaver(preview) {
    if (!S) return;
    saverOn = true; $('#saver').hidden = false; renderSaver();
    loadWeather().then(renderSaver);
    const loop = () => { renderSaver(); tickTimer = setTimeout(loop, (S.screensaver.showSeconds || S.screensaver.clockStyle === 'dotmatrix') ? 1000 : 5000); };
    clearTimeout(tickTimer); tickTimer = setTimeout(loop, 1000);
    if (kiosk && !preview) api('/api/backlight', 'POST', { value: S.screensaver.dim }).catch(() => {});
    clearInterval(driftTimer);
    driftTimer = setInterval(() => { $('#saverInner').style.transform = `translate(${Math.round(Math.random() * 60 - 30)}px, ${Math.round(Math.random() * 40 - 20)}px)`; }, 60000);
    if (preview) { previewing = true; clearTimeout(previewTimer); previewTimer = setTimeout(hideSaver, 20000); }
  }
  function hideSaver() {
    if (!saverOn) return;
    saverOn = false; $('#saver').hidden = true; clearInterval(driftTimer); clearTimeout(tickTimer); clearTimeout(previewTimer);
    if (kiosk) api('/api/backlight', 'POST', { value: 1 }).catch(() => {});
    if (previewing) { previewing = false; $('#settings').hidden = false; }
    resetIdle();
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => document.addEventListener(ev, e => {
    if (saverOn) { hideSaver(); e.preventDefault(); e.stopPropagation(); return; }
    resetIdle();
  }, true));
  $('#previewSaver').onclick = () => { $('#settings').hidden = true; setTimeout(() => showSaver(true), 50); };

  // ---------- on-screen keyboard (touchscreen only)
  const OSK = (() => {
    if (!kiosk) return;
    const el = $('#osk'); let target = null, shift = false, sym = false;
    const R = { lower: ['qwertyuiopå', 'asdfghjkløæ'], sym: ['1234567890', '@#%&*-+=()', '!"\':;/?_'] };
    const btn = (k, label, cls = '') => `<button data-k="${esc(k)}" class="${cls}">${esc(label)}</button>`;
    const row = html => `<div class="kr">${html}</div>`;
    function build() {
      if (target && target.dataset.osk === 'num') {
        el.innerHTML = ['123', '456', '789'].map(r => row([...r].map(c => btn(c, c)).join(''))).join('') +
          row(btn('.', '.') + btn('0', '0') + btn('bs', '⌫') + btn('done', 'Done', 'wide done'));
        return;
      }
      const up = s => shift ? s.toUpperCase() : s;
      let h;
      if (sym) {
        h = R.sym.slice(0, 2).map(r => row([...r].map(c => btn(c, c)).join(''))).join('') +
          row([...R.sym[2]].map(c => btn(c, c)).join('') + btn('bs', '⌫', 'wide')) +
          row(btn('sym', 'ABC', 'wide') + btn(' ', 'space', 'space') + btn(',', ',') + btn('.', '.') + btn('done', 'Done', 'wide done'));
      } else {
        h = R.lower.map(r => row([...up(r)].map(c => btn(c, c)).join(''))).join('') +
          row(btn('shift', shift ? '⇧' : '⇧', 'wide') + [...up('zxcvbnm')].map(c => btn(c, c)).join('') + btn('bs', '⌫', 'wide')) +
          row(btn('sym', '?123', 'wide') + btn(' ', 'space', 'space') + btn('.', '.') + btn('-', '-') + btn('done', 'Done', 'wide done'));
      }
      el.innerHTML = h;
    }
    function put(ch) {
      if (!target) return;
      const s = target.selectionStart == null ? target.value.length : target.selectionStart, e = target.selectionEnd == null ? s : target.selectionEnd;
      target.setRangeText(ch, s, e, 'end'); target.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function back() {
      if (!target) return;
      const s = target.selectionStart == null ? target.value.length : target.selectionStart, e = target.selectionEnd == null ? s : target.selectionEnd;
      if (s !== e) target.setRangeText('', s, e, 'end'); else if (s > 0) target.setRangeText('', s - 1, s, 'end');
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function hide() { el.hidden = true; document.body.classList.remove('osk-open'); target = null; }
    function done() { if (target) { target.dispatchEvent(new Event('change', { bubbles: true })); target.blur(); } hide(); }
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const b = e.target.closest('button'); if (!b) return;
      const k = b.dataset.k;
      if (k === 'shift') { shift = !shift; build(); }
      else if (k === 'sym') { sym = !sym; build(); }
      else if (k === 'bs') back();
      else if (k === 'done') done();
      else { put(k); if (shift) { shift = false; build(); } }
    }, true);
    document.addEventListener('focusin', e => {
      const t = e.target;
      if (t.matches && t.matches('[data-osk]')) {
        target = t; shift = false; sym = false; build(); el.hidden = false; document.body.classList.add('osk-open');
        setTimeout(() => t.scrollIntoView({ block: 'center' }), 60);
      }
    });
    document.addEventListener('focusout', () => setTimeout(() => { const a = document.activeElement; if (!a || !a.matches || !a.matches('[data-osk]')) hide(); }, 120));
    $$('input[data-osk="num"]').forEach(i => { if (i.type === 'number') { i.type = 'text'; i.inputMode = 'numeric'; } });
  })();

  // ---------- settings panel
  const panel = $('#settings');
  $('#gear').onclick = async () => { panel.hidden = false; await refreshMeta(); fillZones(); };
  $('#closeSettings').onclick = () => { panel.hidden = true; };
  $('#rebootNow').onclick = () => api('/api/reboot', 'POST');
  $('#selfUrl').textContent = location.host.replace(/^127\.0\.0\.1|^localhost/, 'auroralyte.local');
  $$('#tabs button').forEach(b => b.onclick = () => {
    $$('#tabs button').forEach(x => x.classList.toggle('on', x === b));
    $$('.tab').forEach(t => { t.hidden = t.dataset.tab !== b.dataset.tab; });
    if (b.dataset.tab === 'display') loadDisplay();
    if (b.dataset.tab === 'network') { loadNet(); loadIp(); }
    if (b.dataset.tab === 'system') { loadAdmin(); loadInfo(); }
    if (b.dataset.tab === 'meters') refreshMeta();
  });

  let bannerTimer = null, keepAction = () => hideBanner();
  function banner(text, { keep, reboot, onKeep } = {}) {
    $('#banner').hidden = false; $('#bannerText').textContent = text;
    $('#bannerKeep').hidden = !keep; $('#rebootNow').hidden = !reboot;
    keepAction = onKeep || (() => hideBanner());
  }
  function hideBanner() { $('#banner').hidden = true; clearInterval(bannerTimer); }

  async function refreshMeta() {
    META = await api('/api/meta');
    $('#presetSel').innerHTML = Object.entries(Themes).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('') + '<option value="custom">Custom</option>';
    $('#fontSel').innerHTML = META.fonts.map(f => `<option>${esc(f.name)}</option>`).join('');
    $('#meterSel').innerHTML = META.meterStyles.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
    $('#bgSel').innerHTML = '<option value="">None</option>' + META.backgrounds.map(b => `<option>${esc(b)}</option>`).join('');
    $('#outSel').innerHTML = META.dacs.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
    $('#tapSel').innerHTML = '<option value="">Choose your DAC…</option>' +
      META.cards.filter(c => c.id !== 'Loopback').map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('');
    $('#apSel').innerHTML = '<option value="">Off</option>' + META.cards.filter(c => c.id !== 'Loopback').map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('');
    $('#sourceSeg').innerHTML = Object.entries(META.sources).map(([id, s]) =>
      `<button data-src="${id}" ${s.comingSoon ? 'disabled' : ''}>${esc(s.label)}${s.comingSoon ? ' (soon)' : ''}</button>`).join('');
    $$('#sourceSeg button').forEach(b => b.onclick = () => api('/api/source', 'POST', { source: b.dataset.src }));
    syncControls();
  }
  async function fillZones() {
    const zones = await api('/api/roon/zones'), sel = $('#zoneSel');
    sel.innerHTML = '<option value="">Automatic</option>' + zones.map(z => `<option>${esc(z)}</option>`).join('');
    syncControls();
  }
  function syncControls() {
    if (!S) return;
    $$('[data-s]').forEach(el => {
      const v = get(S, el.dataset.s);
      if (el.type === 'checkbox') el.checked = !!v; else if (document.activeElement !== el) el.value = v;
    });
    $$('#sourceSeg button').forEach(b => b.classList.toggle('on', b.dataset.src === S.source));
    $('#wxName').textContent = S.weather.name || 'not set';
    if (document.activeElement !== $('#presetSel')) $('#presetSel').value = S.theme.preset;
    if (META) {
      $('#outSel').value = S.output.id; $('#tapSel').value = S.output.tapCard;
      $('#apSel').value = S.output.airplayCard; $('#apVol').value = S.output.airplayVolume;
      const ap = META.airplay || {}; $('#apSel').disabled = $('#apVol').disabled = !ap.installed;
      $('#apHint').textContent = !ap.installed ? 'AirPlay 2 is not installed in this image.' : !S.output.airplayCard ? 'Choose your DAC below to switch AirPlay on. This Pi will then appear as “Auroralyte” on your iPhone and Mac.' : ap.running ? 'AirPlay is on and visible as “Auroralyte”.' : 'AirPlay is set up but not running yet.';
      const d = META.dacs.find(x => x.id === S.output.id);
      const cards = META.cards.map(c => c.name).join(', ');
      $('#outHint').textContent = (d && d.note ? d.note + ' ' : '') + (cards ? 'Detected audio devices: ' + cards + '.' : '');
      $('#tapHint').textContent = !S.meters.enabled ? 'Meters are off. The loopback is switched off and hidden from Roon, and Roon plays straight to your DAC.'
        : !S.output.tapCard ? 'Choose your DAC above to start the meters.'
        : META.tap.active ? 'Meters are on. In Roon, set this player to the first “Loopback PCM” output (the one ending in 0,0). It is forwarded to ' + S.output.tapCard + '. Roon lists both ends of the loopback; ignore the second one.'
        : 'Starting the loopback…';
    }
  }
  const COLOR_PATHS = new Set(['theme.accent', 'theme.accent2', 'theme.text', 'theme.bg1', 'theme.bg2', 'screensaver.clockColor', 'screensaver.clockColor2', 'screensaver.textColor']);
  let bound = false;
  function bindControls() {
    syncControls();
    if (bound) return; bound = true;
    $$('[data-s]').forEach(el => {
      const send = () => {
        const numeric = el.type === 'range' || el.type === 'number' || el.dataset.osk === 'num';
        const v = el.type === 'checkbox' ? el.checked : numeric ? Number(el.value) : el.value;
        if (numeric && !Number.isFinite(v)) return;
        const patch = nest(el.dataset.s, v);
        if (COLOR_PATHS.has(el.dataset.s)) patch.theme = { ...(patch.theme || {}), preset: 'custom' };   // hand-picked colour = custom theme
        api('/api/settings', 'POST', patch).then(() => { if (el.dataset.s === 'meters.enabled') setTimeout(refreshMeta, 3500); }).catch(() => {});
      };
      if (el.type === 'range' || el.type === 'color') { let t; el.addEventListener('input', () => { clearTimeout(t); t = setTimeout(send, 150); }); }
      else el.addEventListener('change', send);
    });
    $('#outSel').onchange = async e => {
      const r = await api('/api/output', 'POST', { id: e.target.value }).catch(() => ({}));
      if (r.needsReboot) banner('Restart to use the new DAC.', { reboot: true });
    };
    const apSave = async () => { await api('/api/airplay', 'POST', { card: $('#apSel').value, volume: $('#apVol').value }).catch(() => {}); setTimeout(refreshMeta, 2500); };
    $('#apSel').onchange = apSave; $('#apVol').onchange = apSave;
    $('#tapSel').onchange = async e => { await api('/api/tap', 'POST', { card: e.target.value }).catch(() => {}); setTimeout(refreshMeta, 1500); };
    $('#bgFile').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const r = await fetch('/api/backgrounds?name=' + encodeURIComponent(f.name), { method: 'POST', body: f }).then(x => x.json());
      if (r.name) { await refreshMeta(); api('/api/settings', 'POST', { theme: { bgImage: r.name, bgMode: 'image' } }); }
    };
    // weather location search
    const search = async () => {
      const q = $('#wxQuery').value.trim(); if (q.length < 2) return;
      const res = await api('/api/geocode?q=' + encodeURIComponent(q)).catch(() => []);
      $('#wxResults').innerHTML = res.length ? res.map((x, i) => `<button data-i="${i}">${esc(x.name)}</button>`).join('') : '<p class="hint">No places found, or no internet.</p>';
      $$('#wxResults button').forEach(b => b.onclick = async () => {
        const x = res[Number(b.dataset.i)];
        await api('/api/settings', 'POST', { weather: { name: x.name, lat: x.lat, lon: x.lon, enabled: true } });
        $('#wxResults').innerHTML = ''; $('#wxQuery').value = ''; wxAt = 0;
      });
    };
    $('#presetSel').onchange = e => {
      const p = Themes[e.target.value]; if (!p) return;
      api('/api/settings', 'POST', { theme: { ...p.theme, bgMode: 'gradient', preset: e.target.value }, screensaver: p.saver }).catch(() => {});
    };
    $('#wxSearch').onclick = search;
    $('#wxQuery').addEventListener('change', search);
    // display
    $('#resSel').onchange = e => { if (e.target.value === 'custom') $('#customRow').hidden = false; else { $('#customRow').hidden = true; applyMode(e.target.value); } };
    $('#customApply').onclick = () => {
      const w = parseInt($('#cw').value, 10), h = parseInt($('#ch').value, 10), hz = parseFloat($('#chz').value);
      if (!(w >= 320 && w <= 7680 && h >= 200 && h <= 4320)) { $('#dispHint').textContent = 'Enter a width and height, for example 1280 and 720.'; return; }
      applyMode(`${w}x${h}` + (hz >= 24 && hz <= 240 ? `@${hz}Hz` : ''));
    };
    $('#bannerKeep').onclick = () => keepAction();
    // network
    $('#wifiScan').onclick = scanWifi;
    $('#ccSel').onchange = e => api('/api/wifi/country', 'POST', { code: e.target.value }).catch(() => {});
    $('#wifiGo').onclick = connectWifi;
  }

  async function loadDisplay() {
    const d = await api('/api/display').catch(() => null); if (!d) return;
    const cur = d.saved.mode, out = d.outputs[0];
    const seen = new Set(), det = [];
    (out ? out.modes : []).forEach(m => { const v = `${m.w}x${m.h}@${m.hz}Hz`; if (!seen.has(v)) { seen.add(v); det.push(`<option value="${v}">${m.w} × ${m.h} @ ${m.hz} Hz${m.preferred ? ' (preferred)' : ''}</option>`); } });
    const known = new Set([...seen, ...d.standard, 'auto']);
    $('#resSel').innerHTML = '<option value="auto">Automatic (display’s preferred)</option>' +
      (det.length ? `<optgroup label="Reported by the display">${det.join('')}</optgroup>` : '') +
      `<optgroup label="Standard">${d.standard.map(s => `<option value="${s}">${s.replace('x', ' × ')}</option>`).join('')}</optgroup>` +
      (known.has(cur) ? '' : `<option value="${esc(cur)}">Saved: ${esc(cur)}</option>`) + '<option value="custom">Custom…</option>';
    $('#resSel').value = cur; $('#customRow').hidden = true;
    $('#dispHint').textContent = d.error ? 'Resolution control isn’t available here: ' + d.error : (out ? 'Display: ' + out.name : '');
  }
  async function applyMode(mode) {
    const prev = S.display.mode, prevOut = S.display.output;
    try { await api('/api/display', 'POST', { mode }); } catch (e) { $('#dispHint').textContent = 'Couldn’t set that mode: ' + e.message; loadDisplay(); return; }
    let left = 15; banner(`Keep this resolution? Reverting in ${left} s`, { keep: true });
    clearInterval(bannerTimer);
    bannerTimer = setInterval(async () => {
      left--; $('#bannerText').textContent = `Keep this resolution? Reverting in ${left} s`;
      if (left <= 0) { clearInterval(bannerTimer); hideBanner(); await api('/api/display', 'POST', { mode: prev, output: prevOut }).catch(() => {}); loadDisplay(); }
    }, 1000);
  }

  async function loadNet() {
    $('#netStatus').textContent = 'Checking…';
    try {
      const s = await api('/api/wifi/status');
      const cOk = s.country && s.country !== '00';
      if (cOk && [...$('#ccSel').options].some(o => o.value === s.country)) $('#ccSel').value = s.country;
      $('#netStatus').textContent = (s.wifi && s.wifi.connection ? 'Connected to ' + s.wifi.connection : s.wifi ? 'Wi-Fi: ' + s.wifi.state : 'No Wi-Fi adapter found') + (s.ip ? ' · IP ' + s.ip : '')
        + (!cOk ? ' · Wi-Fi country not set: choose yours below, then Scan' : '') + (s.blocked ? ' · Wi-Fi is switched off' : '');
    } catch (e) { $('#netStatus').textContent = 'Network status unavailable: ' + e.message; }
  }
  let chosen = null;
  async function scanWifi() {
    $('#wifiList').innerHTML = '<p class="hint">Scanning…</p>';
    try {
      const nets = await api('/api/wifi/scan?country=' + encodeURIComponent($('#ccSel').value));
      $('#wifiList').innerHTML = nets.map((n, i) => `<button data-i="${i}" class="${n.connected ? 'on' : ''}"><span>${esc(n.ssid)}${n.connected ? ' ✓' : ''}</span><span>${n.secure ? '🔒 ' : ''}${n.signal}%</span></button>`).join('') || '<p class="hint">No networks found.</p>';
      $$('#wifiList button').forEach(b => b.onclick = () => {
        chosen = nets[Number(b.dataset.i)];
        if (chosen.secure) { $('#wifiPw').hidden = false; $('#wifiPwName').textContent = chosen.ssid; $('#wifiPsk').value = ''; $('#wifiPsk').focus(); }
        else { $('#wifiPw').hidden = true; connectWifi(); }
      });
    } catch (e) { $('#wifiList').innerHTML = `<p class="hint">Scan failed: ${esc(e.message)}</p>`; }
  }
  async function connectWifi() {
    if (!chosen) return;
    $('#netStatus').textContent = 'Connecting to ' + chosen.ssid + '…';
    try { await api('/api/wifi/connect', 'POST', { ssid: chosen.ssid, psk: chosen.secure ? $('#wifiPsk').value : '' }); $('#wifiPw').hidden = true; }
    catch (e) { $('#netStatus').textContent = 'Couldn’t connect: ' + e.message; return; }
    loadNet();
  }

  // ---------- IP address
  let ipConns = [];
  function ipFill() {
    const c = ipConns.find(x => x.name === $('#ipConn').value) || ipConns[0]; if (!c) return;
    $('#ipMode').value = c.method;
    $('#ipAddr').value = c.method === 'manual' ? c.cfg.address : c.current.address;
    $('#ipPrefix').value = c.method === 'manual' ? c.cfg.prefix : c.current.prefix;
    $('#ipGw').value = c.method === 'manual' ? c.cfg.gateway : c.current.gateway;
    $('#ipDns').value = c.method === 'manual' ? c.cfg.dns : (c.current.dns || '').replace(/\s+/g, ',');
    $('#ipManual').hidden = c.method !== 'manual';
    $('#ipCurrent').textContent = `Now: ${c.current.address || 'no address'}${c.current.address ? '/' + c.current.prefix : ''} · gateway ${c.current.gateway || '-'} · ${c.method === 'manual' ? 'static' : 'automatic'}`;
  }
  async function loadIp() {
    try {
      const r = await api('/api/net/ip'); ipConns = r.connections;
      $('#ipConn').innerHTML = ipConns.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (${c.type === 'wifi' ? 'Wi-Fi' : 'cable'})</option>`).join('') || '<option value="">No active connection</option>';
      ipFill(); $('#ipMsg').textContent = '';
      if (r.pending > 0) pendingBanner(r.pending);
    } catch (e) { $('#ipMsg').textContent = 'Network info unavailable: ' + e.message; }
  }
  function pendingBanner(secs) {
    let left = secs;
    banner(`Keep this IP address? Reverting to automatic in ${left} s`, { keep: true, onKeep: async () => { await api('/api/net/ip/confirm', 'POST').catch(() => {}); hideBanner(); loadIp(); } });
    clearInterval(bannerTimer);
    bannerTimer = setInterval(() => { left--; $('#bannerText').textContent = `Keep this IP address? Reverting to automatic in ${left} s`; if (left <= 0) { hideBanner(); setTimeout(loadIp, 4000); } }, 1000);
  }
  $('#ipConn').onchange = ipFill;
  $('#ipMode').onchange = () => { $('#ipManual').hidden = $('#ipMode').value !== 'manual'; };
  $('#ipApply').onclick = async () => {
    const connection = $('#ipConn').value; if (!connection) return;
    const body = { connection, mode: $('#ipMode').value, address: $('#ipAddr').value.trim(), prefix: $('#ipPrefix').value.trim(), gateway: $('#ipGw').value.trim(), dns: $('#ipDns').value.trim() };
    try {
      const r = await api('/api/net/ip', 'POST', body);
      $('#ipMsg').textContent = body.mode === 'manual' ? 'Applying…' : 'Switched to automatic.';
      if (r.revertIn) pendingBanner(r.revertIn);
      setTimeout(loadIp, 4000);
    } catch (e) { $('#ipMsg').textContent = e.message; }
  };

  // ---------- system buttons (tap twice to confirm)
  function confirmButton(btn, label, action) {
    let armed = null;
    btn.onclick = () => {
      if (armed) { clearTimeout(armed); armed = null; btn.textContent = label; btn.classList.remove('warn'); action(); return; }
      btn.textContent = 'Tap again to confirm'; btn.classList.add('warn');
      armed = setTimeout(() => { armed = null; btn.textContent = label; btn.classList.remove('warn'); }, 5000);
    };
  }
  confirmButton($('#btnReboot'), 'Restart', () => { $('#sysMsg').textContent = 'Restarting… this page will reconnect when the Pi is back.'; api('/api/reboot', 'POST').catch(() => {}); });
  confirmButton($('#btnPoweroff'), 'Shut down', () => { $('#sysMsg').textContent = 'Shutting down. Unplug and replug the power to start it again.'; api('/api/poweroff', 'POST').catch(() => {}); });

  // ---------- SSH and password
  async function loadAdmin() {
    try {
      const a = await api('/api/admin'); $('#sshToggle').checked = a.ssh;
      loadUpdate();
      $('#splashToggle').checked = a.splash === 'on'; $('#splashToggle').disabled = a.splash === 'missing';
      $('#splashHint').textContent = a.splash === 'missing' ? 'This image was built without the boot logo.' : 'Takes effect the next time the Pi starts. Turn it off to see the normal start-up messages (useful if the Pi ever fails to start).';
    } catch (_) { /* ignore */ }
  }
  $('#splashToggle').onchange = async e => {
    const want = e.target.checked;
    try { await api('/api/admin/splash', 'POST', { enabled: want }); $('#sysMsg').textContent = want ? 'Boot logo on. It shows from the next start.' : 'Boot logo off. Normal start-up messages show from the next start.'; }
    catch (err) { e.target.checked = !want; $('#sysMsg').textContent = 'Couldn’t change the boot logo: ' + err.message; }
  };
  $('#sshToggle').onchange = async e => {
    const want = e.target.checked;
    try { await api('/api/admin/ssh', 'POST', { enabled: want }); $('#sysMsg').textContent = want ? 'SSH is on.' : 'SSH is off. Turn it on here again whenever you need it.'; }
    catch (err) { e.target.checked = !want; $('#sysMsg').textContent = 'Couldn’t change SSH: ' + err.message; }
  };
  $('#pwApply').onclick = async () => {
    const a = $('#pw1').value, b = $('#pw2').value;
    if (a !== b) { $('#pwMsg').textContent = 'The two passwords don’t match.'; return; }
    try { await api('/api/admin/password', 'POST', { password: a }); $('#pw1').value = ''; $('#pw2').value = ''; $('#pwMsg').textContent = 'Password changed.'; }
    catch (err) { $('#pwMsg').textContent = err.message; }
  };

  // ---------- software update
  let updTimer = null;
  async function loadUpdate() { try { renderUpdate(await api('/api/update')); } catch (_) { /* the app may be restarting */ } }
  function renderUpdate(u) {
    const busy = ['checking', 'downloading', 'verifying', 'installing'].includes(u.phase);
    document.body.classList.toggle('update-available', !!u.available && !busy);
    $('#updStatus').textContent = `Installed ${u.current}` + (u.latest ? ` · latest ${u.latest}` : '') + (u.lastCheck ? ' · checked ' + new Date(u.lastCheck).toLocaleString() : '') + (u.hasToken ? ' · access token saved' : '');
    $('#updMsg').textContent = (u.message || '') + (u.phase === 'downloading' && u.progress ? ' ' + u.progress + '%' : '') + (u.available && u.notes ? ' · ' + u.notes.split('\n')[0].slice(0, 120) : '');
    $('#updInstall').hidden = !u.available || busy; $('#updCheck').disabled = busy;
    $('#updLast').textContent = u.result ? 'Last update: ' + u.result.message + ' (' + new Date(u.result.at * 1000).toLocaleString() + ')' : '';
    clearTimeout(updTimer); if (busy) updTimer = setTimeout(loadUpdate, 1500);
  }
  $('#updCheck').onclick = async () => { $('#updMsg').textContent = 'Checking…'; try { renderUpdate(await api('/api/update/check', 'POST')); } catch (e) { $('#updMsg').textContent = e.message; } };
  confirmButton($('#updInstall'), 'Install update', async () => {
    try { renderUpdate(await api('/api/update/install', 'POST')); setTimeout(loadUpdate, 4000); } catch (e) { $('#updMsg').textContent = e.message; }
  });
  $('#updTokenSave').onclick = async () => { try { await api('/api/update/token', 'POST', { token: $('#updToken').value.trim() }); $('#updToken').value = ''; loadUpdate(); $('#updMsg').textContent = 'Access token saved.'; } catch (e) { $('#updMsg').textContent = e.message; } };
  $('#updTokenClear').onclick = async () => { try { await api('/api/update/token', 'POST', { token: '' }); loadUpdate(); $('#updMsg').textContent = 'Access token removed.'; } catch (e) { $('#updMsg').textContent = e.message; } };
  setTimeout(loadUpdate, 8000); setInterval(loadUpdate, 15 * 60 * 1000);   // keeps the "update available" dot on the gear current

  // ---------- boot
  (async () => { META = await api('/api/meta').catch(() => null); connect(); layoutStage(); loadInfo(); requestAnimationFrame(frame); })();
})();
