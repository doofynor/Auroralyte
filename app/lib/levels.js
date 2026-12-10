'use strict';
// Receives level datagrams ("l r pl pr\n", 0..1) from the patched alsaloop (auroralyte-tap service) on UDP 127.0.0.1:47820.
const dgram = require('dgram');
const PORT = Number(process.env.AURORALYTE_LEVEL_PORT || 47820);
let sock = null;
function start(onLevels) {
  sock = dgram.createSocket('udp4');
  sock.on('message', m => {
    const p = m.toString().trim().split(/\s+/).map(Number);
    if (p.length === 4 && p.every(Number.isFinite)) onLevels({ l: p[0], r: p[1], pl: p[2], pr: p[3] });
  });
  sock.on('error', e => console.error('levels socket:', e.message));
  sock.bind(PORT, '127.0.0.1');
}
module.exports = { start };
