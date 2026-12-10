'use strict';
// Dot-matrix clock: 5x7 glyphs drawn as an LED panel (unlit dots stay faintly visible, lit dots glow).
(function (root) {
  const Z = '00000';
  const G = {
    '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    ':': ['0', '0', '1', '0', '1', '0', '0'],
    ' ': [Z, Z, Z, Z, Z, Z, Z],
    'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001']
  };
  const ROWS = 7;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

  // "12:34", " 9:05 PM", ... -> { cols, cells: [{x, y, colon}] } with one blank column between glyphs
  function layout(text) {
    const cells = []; let x = 0;
    for (const ch of text) {
      const g = G[ch] || G[' '];
      const w = g[0].length;
      for (let y = 0; y < ROWS; y++) for (let i = 0; i < w; i++) if (g[y][i] === '1') cells.push({ x: x + i, y, colon: ch === ':' });
      x += w + 1;
    }
    return { cols: x - 1, cells };
  }

  // 24-hour: "07:45"; 12-hour: " 7:45 AM" (the hour is padded so the digits do not jump around)
  function clockText(d, { hour24 = true, showSeconds = false } = {}) {
    const mm = String(d.getMinutes()).padStart(2, '0'), ss = String(d.getSeconds()).padStart(2, '0');
    let h = d.getHours(), suffix = '';
    if (!hour24) { suffix = h >= 12 ? ' PM' : ' AM'; h = h % 12 || 12; }
    const hh = hour24 ? String(h).padStart(2, '0') : String(h).padStart(2, ' ');
    return `${hh}:${mm}${showSeconds ? ':' + ss : ''}${suffix}`;
  }

  // Draw into a canvas. cell = size of one dot cell in layout pixels, k = backing-store scale (stage scale x device pixel ratio)
  function render(canvas, text, { cell = 16, maxWidth = Infinity, color = '#ffb347', color2 = null, shape = 'round', colonOn = true, k = 1 } = {}) {
    const L = layout(text);
    const c = Math.max(3, Math.min(cell, maxWidth / L.cols));
    const w = Math.ceil(L.cols * c), h = Math.ceil(ROWS * c);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, w, h);
    const lit = new Set(L.cells.filter(p => colonOn || !p.colon).map(p => p.x + ',' + p.y));
    const r = c * 0.36, tint = x => color2 ? mix(color, color2, L.cols > 1 ? x / (L.cols - 1) : 0) : color;
    const dot = (x, y) => {
      const cx = (x + 0.5) * c, cy = (y + 0.5) * c;
      if (shape === 'square') ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      else { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); }
    };
    ctx.globalAlpha = 0.09; ctx.shadowBlur = 0;                                      // the unlit panel
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < L.cols; x++) if (!lit.has(x + ',' + y)) { ctx.fillStyle = tint(x); dot(x, y); }
    ctx.globalAlpha = 1; ctx.shadowBlur = c * 0.7;                                   // the lit dots glow
    for (const key of lit) { const [x, y] = key.split(',').map(Number); ctx.fillStyle = ctx.shadowColor = tint(x); dot(x, y); }
    ctx.shadowBlur = 0;
    return { cols: L.cols, cell: c, width: w, height: h };
  }
  const api = { layout, clockText, render, ROWS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DotMatrix = api;
})(typeof window !== 'undefined' ? window : globalThis);
