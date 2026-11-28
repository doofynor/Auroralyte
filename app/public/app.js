'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  let S = null, ST = null, META = null, ws = null;
  const lev = { l: 0, r: 0, pl: 0, pr: 0, at: 0 };
  const disp = { l: 0, r: 0, hl: 0, hr: 0, tl: 0, tr: 0 };

  const api = (path, method = 'GET', body) =>
    fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(r => r.json());
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const get = (o, p) => p.split('.').reduce((a, k) => a && a[k], o);
  const nest = (p, v) => p.split('.').reverse().reduce((a, k) => ({ [k]: a }), v);

  // ---------- websocket
  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'settings') { S = m.data; applySettings(); }
      else if (m.type === 'state') { ST = m.data; applyState(); }
      else if (m.type === 'levels') { lev.l = m.l; lev.r = m.r; lev.pl = m.pl; lev.pr = m.pr; lev.at = performance.now(); }
    };
    ws.onclose = () => setTimeout(connect, 1500);
  }

  // ---------- theme
  const loadedFonts = new Set();
  function loadFont(name) {
    const f = META && META.fonts.find(x => x.name === name);
    if (!f || loadedFonts.has(f.pkg)) return;
    loadedFonts.add(f.pkg);
    ['400', '700'].forEach(w => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `/fonts/${f.pkg}/${w}.css`; document.head.appendChild(l); });
  }
  function applySettings() {
    const t = S.theme, root = document.documentElement.style;
    root.setProperty('--accent', t.accent); root.setProperty('--text', t.text);
    root.setProperty('--bg1', t.bg1); root.setProperty('--bg2', t.bg2);
    root.setProperty('--dim', t.dim); root.setProperty('--blur', t.blur + 'px');
    root.setProperty('--font', `'${t.font}', system-ui, sans-serif`);
    loadFont(t.font);
    applyBackground();
    document.body.dataset.meters = S.meters.view;
    document.body.classList.toggle('nometers', !S.meters.enabled);
    placeCanvas();
    bindControls();
    resetIdle();
  }
  function applyBackground() {
    const bg = $('#bg'), t = S.theme;
    bg.className = '';
    bg.style.backgroundImage = '';
    bg.style.backgroundColor = '';
    $('#bgdim').classList.remove('on');
    if (t.bgMode === 'solid') bg.style.background = t.bg1;
    else if (t.bgMode === 'image' && t.bgImage) { bg.style.background = `url(/backgrounds/${encodeURIComponent(t.bgImage)}) center/cover`; $('#bgdim').classList.add('on'); }
    else if (t.bgMode === 'art' && ST && ST.art) { bg.className = 'art'; bg.style.background = `url(${ST.art}) center/cover`; $('#bgdim').classList.add('on'); }
    else bg.style.background = `linear-gradient(160deg, ${t.bg1}, ${t.bg2})`;
  }

  // ---------- state
  let lastArt = null;
  function applyState() {
    $('#title').textContent = ST.title || '';
    $('#artist').textContent = ST.artist || '';
    $('#album').textContent = ST.album || '';
    $('#message').textContent = ST.title ? '' : (ST.message || '');
    $('#sourceline').textContent = ST.connected ? ('Roon' + (ST.zone ? ' · ' + ST.zone : '')) : 'Roon';
    document.body.classList.toggle('playing', ST.status === 'playing');
    if (ST.art !== lastArt) {
      lastArt = ST.art;
      const img = $('#artimg');
      if (ST.art) { img.classList.remove('on'); img.onload = () => img.classList.add('on'); img.src = ST.art; } else { img.classList.remove('on'); img.removeAttribute('src'); }
      if (S && S.theme.bgMode === 'art') applyBackground();
    }
    if (ST.status === 'playing') resetIdle(true);
  }

  // ---------- meters
  const canvas = $('#meters');
  function placeCanvas() {
    const target = S.meters.view === 'art' ? $('#artbox') : $('#metersInline');
    if (canvas.parentElement !== target) target.appendChild(canvas);
    sizeCanvas();
  }
  function sizeCanvas() {
    const r = canvas.parentElement.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
  }
  window.addEventListener('resize', sizeCanvas);

  let lastT = performance.now(), lastProg = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (S && S.meters.enabled) {
      const live = now - lev.at < 1200;
      const tl = live ? lev.l : 0, tr = live ? lev.r : 0;
      const k = (cur, tgt) => cur + (tgt - cur) * (1 - Math.exp(-dt / (tgt > cur ? 0.06 : 0.28)));
      disp.l = k(disp.l, tl); disp.r = k(disp.r, tr);
      const hold = (h, t, p, key) => {
        if (p >= h) { disp[key] = now; return p; }
        return now - disp[key] > 800 ? Math.max(p, h - dt * 0.5) : h;
      };
      disp.hl = hold(disp.hl, 0, live ? lev.pl : 0, 'tl'); disp.hr = hold(disp.hr, 0, live ? lev.pr : 0, 'tr');
      const ctx = canvas.getContext('2d'), dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = canvas.width / dpr, h = canvas.height / dpr;
      ctx.clearRect(0, 0, w, h);
      const fn = Meters.styles[S.meters.style] || Meters.styles.needle;
      fn(ctx, w, h, disp, S.theme);
    }
    if (now - lastProg > 250) { lastProg = now; progress(); }
    requestAnimationFrame(frame);
  }
  function progress() {
    if (!ST) return;
    let pos = ST.position + (ST.status === 'playing' ? (Date.now() - ST.positionAt) / 1000 : 0);
    if (ST.length) pos = Math.min(pos, ST.length);
    $('#barfill').style.width = ST.length ? (100 * pos / ST.length) + '%' : '0%';
    $('#tpos').textContent = fmt(pos); $('#tlen').textContent = ST.length ? fmt(ST.length) : '';
  }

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

  // ---------- screensaver
  let idleTimer = null, saverOn = false, driftTimer = null;
  function resetIdle(fromState) {
    if (!S) return;
    if (saverOn && fromState) return;           // only touch wakes the screen
    clearTimeout(idleTimer);
    if (S.screensaver.enabled) idleTimer = setTimeout(showSaver, S.screensaver.timeoutMin * 60000);
  }
  function showSaver() {
    saverOn = true; $('#saver').hidden = false; tick();
    api('/api/backlight', 'POST', { value: S.screensaver.dim });
    clearInterval(driftTimer);
    driftTimer = setInterval(() => {              // slow drift keeps lit pixels moving
      $('#saverInner').style.transform = `translate(${Math.round(Math.random() * 60 - 30)}px, ${Math.round(Math.random() * 40 - 20)}px)`;
    }, 60000);
  }
  function hideSaver() {
    if (!saverOn) return;
    saverOn = false; $('#saver').hidden = true; clearInterval(driftTimer);
    api('/api/backlight', 'POST', { value: 1 });
  }
  function tick() {
    if (!saverOn || !S) return;
    const sc = S.screensaver, d = new Date();
    $('#clock').textContent = d.toLocaleTimeString(sc.locale, { hour: '2-digit', minute: '2-digit', second: sc.showSeconds ? '2-digit' : undefined, hour12: !sc.hour24 });
    $('#date').textContent = sc.showDate ? d.toLocaleDateString(sc.locale, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
    $('#strack').textContent = sc.showTrack && ST && ST.title && ST.status === 'playing' ? ST.title + ' – ' + ST.artist : '';
    setTimeout(tick, sc.showSeconds ? 1000 : 5000);
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => document.addEventListener(ev, e => {
    if (saverOn) { hideSaver(); e.preventDefault(); e.stopPropagation(); }
    resetIdle();
  }, true));

  // ---------- settings panel
  const panel = $('#settings');
  $('#gear').onclick = async () => { panel.hidden = false; await refreshMeta(); fillZones(); };
  $('#closeSettings').onclick = () => { panel.hidden = true; };
  $('#rebootNow').onclick = () => api('/api/reboot', 'POST');
  $('#selfUrl').textContent = location.host.replace(/^127\.0\.0\.1|^localhost/, 'auroralyte.local');

  async function refreshMeta() {
    META = await api('/api/meta');
    const font = $('#fontSel'); font.innerHTML = META.fonts.map(f => `<option>${f.name}</option>`).join('');
    $('#meterSel').innerHTML = META.meterStyles.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
    $('#bgSel').innerHTML = '<option value="">None</option>' + META.backgrounds.map(b => `<option>${b}</option>`).join('');
    $('#outSel').innerHTML = META.dacs.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
    $('#sourceSeg').innerHTML = Object.entries(META.sources).map(([id, s]) =>
      `<button data-src="${id}" ${s.comingSoon ? 'disabled' : ''}>${s.label}${s.comingSoon ? ' (soon)' : ''}</button>`).join('');
    $$('#sourceSeg button').forEach(b => b.onclick = () => api('/api/source', 'POST', { source: b.dataset.src }));
    syncControls();
  }
  async function fillZones() {
    const zones = await api('/api/roon/zones'), sel = $('#zoneSel');
    sel.innerHTML = '<option value="">Automatic</option>' + zones.map(z => `<option>${z}</option>`).join('');
    syncControls();
  }
  function syncControls() {
    if (!S) return;
    $$('[data-s]').forEach(el => {
      const v = get(S, el.dataset.s);
      if (el.type === 'checkbox') el.checked = !!v; else if (document.activeElement !== el) el.value = v;
    });
    $$('#sourceSeg button').forEach(b => b.classList.toggle('on', b.dataset.src === S.source));
    if (META) {
      $('#outSel').value = S.output.id;
      const d = META.dacs.find(x => x.id === S.output.id);
      const cards = META.cards.map(c => c.name).join(', ');
      $('#outHint').textContent = (d && d.note ? d.note + ' ' : '') + (cards ? 'Detected audio devices: ' + cards + '.' : '');
    }
  }
  let bound = false;
  function bindControls() {
    syncControls();
    if (bound) return; bound = true;
    $$('[data-s]').forEach(el => {
      const send = () => {
        let v = el.type === 'checkbox' ? el.checked : (el.type === 'range' || el.type === 'number') ? Number(el.value) : el.value;
        api('/api/settings', 'POST', nest(el.dataset.s, v));
      };
      el.addEventListener(el.type === 'range' || el.type === 'color' ? 'input' : 'change', send);
    });
    $('#outSel').onchange = async e => {
      const r = await api('/api/output', 'POST', { id: e.target.value });
      if (r.needsReboot) { $('#banner').hidden = false; $('#bannerText').textContent = 'Restart to use the new DAC.'; }
    };
    $('#bgFile').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const r = await fetch('/api/backgrounds?name=' + encodeURIComponent(f.name), { method: 'POST', body: f }).then(x => x.json());
      if (r.name) { await refreshMeta(); api('/api/settings', 'POST', { theme: { bgImage: r.name, bgMode: 'image' } }); }
    };
  }

  // ---------- boot
  (async () => { META = await api('/api/meta').catch(() => null); connect(); requestAnimationFrame(frame); })();
})();
