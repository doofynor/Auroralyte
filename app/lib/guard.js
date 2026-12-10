'use strict';
// Request guards for the LAN-only API: safe headers, same-origin check for writes, small rate limit.
function headers(_req, res, next) {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
  next();
}
// A web page on another site can make the browser send requests to this device (e.g. /api/reboot).
// Browsers always attach an Origin header to such writes, so reject any whose Origin is not this host.
function sameOrigin(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const origin = req.get('origin');
  if (origin) {
    let host;
    try { host = new URL(origin).host; } catch (_) { return res.status(403).json({ error: 'Bad origin' }); }
    if (host !== req.get('host')) return res.status(403).json({ error: 'Cross-site request blocked' });
  }
  next();
}
function rateLimit({ burst = 120, perSec = 60 } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const now = Date.now(), key = req.ip;
    const b = buckets.get(key) || { t: burst, at: now };
    b.t = Math.min(burst, b.t + (now - b.at) / 1000 * perSec); b.at = now;
    if (b.t < 1) return res.status(429).json({ error: 'Too many requests' });
    b.t -= 1; buckets.set(key, b);
    if (buckets.size > 200) for (const [k, v] of buckets) if (now - v.at > 60000) buckets.delete(k);
    next();
  };
}
module.exports = { headers, sameOrigin, rateLimit };
