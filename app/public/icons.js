'use strict';
// Animated weather icons (inline SVG + CSS keyframes in style.css). Types match lib/weather.js iconFor().
window.WxIcons = (() => {
  const cloud = (cls = '') => `<path class="wx-cloud ${cls}" d="M20 46a10 10 0 0 1 1.5-19.9A14 14 0 0 1 49 29a8.5 8.5 0 0 1-.5 17Z"/>`;
  const sun = (cx = 32, cy = 32, r = 9) => {
    let rays = '';
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, x1 = cx + Math.cos(a) * (r + 5), y1 = cy + Math.sin(a) * (r + 5), x2 = cx + Math.cos(a) * (r + 10), y2 = cy + Math.sin(a) * (r + 10); rays += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`; }
    return `<g class="wx-rays" style="transform-origin:${cx}px ${cy}px">${rays}</g><circle class="wx-sun" cx="${cx}" cy="${cy}" r="${r}"/>`;
  };
  const moon = `<path class="wx-moon" d="M40 14a18 18 0 1 0 12 30A15 15 0 0 1 40 14Z"/><circle class="wx-star s1" cx="50" cy="16" r="1.8"/><circle class="wx-star s2" cx="56" cy="30" r="1.4"/>`;
  const rain = [0, 1, 2].map(i => `<line class="wx-drop d${i}" x1="${24 + i * 9}" y1="46" x2="${22 + i * 9}" y2="54"/>`).join('');
  const snow = [0, 1, 2].map(i => `<circle class="wx-flake f${i}" cx="${24 + i * 9}" cy="50" r="2"/>`).join('');
  const bolt = `<polygon class="wx-bolt" points="34,40 27,52 33,52 30,61 41,47 35,47 38,40"/>`;
  const fog = [0, 1, 2].map(i => `<line class="wx-fogline g${i}" x1="14" y1="${44 + i * 6}" x2="50" y2="${44 + i * 6}"/>`).join('');
  const svg = body => `<svg class="wx" viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
  const types = {
    'clear-day': () => svg(sun()),
    'clear-night': () => svg(moon),
    'partly-day': () => svg(sun(24, 24, 8) + cloud('drift')),
    'partly-night': () => svg(moon + cloud('drift')),
    cloudy: () => svg(cloud('drift')),
    fog: () => svg(cloud() + fog),
    rain: () => svg(cloud() + rain),
    snow: () => svg(cloud() + snow),
    thunder: () => svg(cloud() + bolt)
  };
  return { html: t => (types[t] || types.cloudy)() };
})();
