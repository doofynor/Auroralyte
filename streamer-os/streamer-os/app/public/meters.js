'use strict';
// Meter styles. Each draw(ctx, w, h, d, th) gets d = {l, r, hl, hr} in 0..1 and theme colours.
// Add a style: write a draw function, register it in Meters.styles, list it in server.js (meterStyles) and settings.js.
window.Meters = (() => {
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const rgba = (h, a) => { const c = hex(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
  const lum = h => { const c = hex(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; };
  const mix = (a, b, t) => { const x = hex(a), y = hex(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`; };
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  const segColor = (f, th) => f < 0.72 ? th.accent : f < 0.9 ? mix(th.accent, '#ff6a3d', (f - 0.72) / 0.18) : '#ff3b30';

  // ---- Analog needles (face is lit with the accent colour, like a backlit VU meter)
  function dial(ctx, x, y, w, h, v, label, th) {
    const ink = lum(th.accent) > 0.45 ? '#1b130a' : '#fff6e6';
    ctx.save();
    rr(ctx, x, y, w, h, 10); ctx.clip();
    const g = ctx.createRadialGradient(x + w / 2, y + h * 0.95, h * 0.1, x + w / 2, y + h * 0.95, Math.max(w, h) * 0.85);
    g.addColorStop(0, th.accent); g.addColorStop(1, mix(th.accent, '#000000', 0.55));
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    const px = x + w / 2, py = y + h * 1.12, R = Math.min(h * 1.02, w * 0.62);
    const A0 = -0.82, A1 = 0.82;                           // radians from vertical
    const ang = p => A0 + (A1 - A0) * p, base = -Math.PI / 2;
    const pt = (p, r) => [px + r * Math.sin(ang(p)), py - r * Math.cos(ang(p))];
    const p = db => (db + 50) / 50;
    // red zone
    ctx.lineWidth = Math.max(4, h * 0.05); ctx.strokeStyle = '#d6372c';
    ctx.beginPath(); ctx.arc(px, py, R * 0.86, base + ang(p(-6)), base + ang(1)); ctx.stroke();
    ctx.strokeStyle = ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, R * 0.86, base + ang(0.0), base + ang(p(-6))); ctx.stroke();
    // ticks and labels (dBFS)
    ctx.fillStyle = ink; ctx.font = `600 ${Math.round(h * 0.1)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    [-40, -30, -20, -10, -6, -3, 0].forEach(db => {
      const a = pt(p(db), R * 0.86), b = pt(p(db), R * 0.77), t = pt(p(db), R * 0.66);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.fillText(String(db), t[0], t[1]);
    });
    // needle
    const n = pt(Math.min(1, Math.max(0, v)), R * 0.92);
    ctx.strokeStyle = '#120c06'; ctx.lineWidth = 2.4; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 5; ctx.shadowOffsetX = 3;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(n[0], n[1]); ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.font = `700 ${Math.round(h * 0.12)}px system-ui,sans-serif`;
    ctx.fillText(label, x + 12, y + h * 0.86);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2; rr(ctx, x, y, w, h, 10); ctx.stroke();
  }
  function needle(ctx, w, h, d, th) {
    const gap = 12;
    if (w / h > 1.5) {
      const dw = (w - gap) / 2; dial(ctx, 0, 0, dw, h, d.l, 'L', th); dial(ctx, dw + gap, 0, dw, h, d.r, 'R', th);
    } else {
      const dh = (h - gap) / 2; dial(ctx, 0, 0, w, dh, d.l, 'L', th); dial(ctx, 0, dh + gap, w, dh, d.r, 'R', th);
    }
  }

  // ---- LED bars (horizontal)
  function leds(ctx, w, h, d, th) {
    const n = 32, gap = 3, rowGap = Math.min(18, h * 0.12), rh = Math.min(46, (h - rowGap) / 2);
    const top = (h - (rh * 2 + rowGap)) / 2, sw = (w - gap * (n - 1)) / n;
    [['l', 'hl'], ['r', 'hr']].forEach(([k, hk], row) => {
      const y = top + row * (rh + rowGap), lit = Math.round(d[k] * n), hold = Math.min(n - 1, Math.round(d[hk] * n));
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1), on = i < lit || i === hold;
        ctx.fillStyle = on ? segColor(f, th) : 'rgba(255,255,255,.07)';
        rr(ctx, i * (sw + gap), y, sw, rh, 2); ctx.fill();
      }
    });
  }

  // ---- LED columns (vertical)
  function columns(ctx, w, h, d, th) {
    const n = 24, gap = 3, colGap = Math.min(24, w * 0.08), cw = Math.min(110, (w - colGap) / 2);
    const left = (w - (cw * 2 + colGap)) / 2, sh = (h - gap * (n - 1)) / n;
    [['l', 'hl'], ['r', 'hr']].forEach(([k, hk], col) => {
      const x = left + col * (cw + colGap), lit = Math.round(d[k] * n), hold = Math.min(n - 1, Math.round(d[hk] * n));
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1), on = i < lit || i === hold;
        ctx.fillStyle = on ? segColor(f, th) : 'rgba(255,255,255,.07)';
        rr(ctx, x, h - (i + 1) * sh - i * gap, cw, sh, 2); ctx.fill();
      }
    });
  }
  return { styles: { needle, leds, columns } };
})();
