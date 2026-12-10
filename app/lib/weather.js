'use strict';
// Weather from Open-Meteo (free, no key). Fetched by the server and cached, so the screen needs no internet access itself.
const settings = require('./settings');
const DEMO = !!process.env.AURORALYTE_DEMO;
let cache = { key: '', at: 0, data: null };

// WMO weather code -> icon type
function iconFor(code, isDay = 1) {
  if (code === 0) return isDay ? 'clear-day' : 'clear-night';
  if (code === 1 || code === 2) return isDay ? 'partly-day' : 'partly-night';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 51 && code <= 57) || (code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'thunder';
  return 'cloudy';
}
function normalize(j, name) {
  const d = j.daily; const days = [];
  for (let i = 0; i < Math.min(3, d.time.length); i++) {
    days.push({ date: d.time[i], icon: iconFor(d.weather_code[i], 1), max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]) });
  }
  return { name, updated: Date.now(), current: { temp: Math.round(j.current.temperature_2m), icon: iconFor(j.current.weather_code, j.current.is_day) }, days };
}
async function geocode(q) {
  if (DEMO) return [{ name: 'Sandefjord, Vestfold, Norway', lat: 59.13, lon: 10.22 }];
  const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=' + encodeURIComponent(q));
  const j = await r.json();
  return (j.results || []).map(x => ({ name: [x.name, x.admin1, x.country].filter(Boolean).join(', '), lat: x.latitude, lon: x.longitude }));
}
async function get() {
  const w = settings.get().weather;
  if (!w.enabled || !w.name) return null;
  if (DEMO) return normalize({ current: { temperature_2m: 6.4, weather_code: 2, is_day: 1 }, daily: { time: ['2026-11-28', '2026-11-29', '2026-11-30'], weather_code: [2, 61, 71], temperature_2m_max: [7, 5, 1], temperature_2m_min: [2, 3, -2] } }, w.name);
  const key = [w.lat, w.lon, w.units].join('|');
  if (cache.key === key && Date.now() - cache.at < 15 * 60 * 1000) return cache.data;
  const unit = w.units === 'imperial' ? '&temperature_unit=fahrenheit' : '';
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=3&timezone=auto${unit}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('Weather service error ' + r.status);
  const data = normalize(await r.json(), w.name);
  cache = { key, at: Date.now(), data };
  return data;
}
module.exports = { iconFor, normalize, geocode, get };
