'use strict';
// AirPlay 2 receiver (Shairport Sync) integration: reads its metadata pipe and shows what is playing.
// Playback control happens on the sending device (iPhone, Mac); this only displays.
const fs = require('fs');
const state = require('./state');

const PIPE = process.env.AURORALYTE_AIRPLAY_PIPE || '/run/auroralyte-airplay/metadata';
const RATE = 44100;

const hex2ascii = h => Buffer.from(h, 'hex').toString('latin1');

// Incremental parser for Shairport Sync's metadata stream:
// <item><type>636f7265</type><code>6d696e6d</code><length>5</length>\n<data encoding="base64">...</data></item>
class MetadataParser {
  constructor(onItem) { this.buf = ''; this.onItem = onItem; }
  push(chunk) {
    this.buf += chunk;
    for (;;) {
      const end = this.buf.indexOf('</item>');
      if (end < 0) break;
      const start = this.buf.lastIndexOf('<item>', end);
      const raw = start >= 0 ? this.buf.slice(start, end) : '';
      this.buf = this.buf.slice(end + 7);
      const type = (raw.match(/<type>([0-9a-fA-F]{8})<\/type>/) || [])[1];
      const code = (raw.match(/<code>([0-9a-fA-F]{8})<\/code>/) || [])[1];
      if (!type || !code) continue;
      const b64 = (raw.match(/<data encoding="base64">([\s\S]*?)<\/data>/) || [])[1];
      this.onItem({ type: hex2ascii(type), code: hex2ascii(code), data: b64 ? Buffer.from(b64.replace(/\s+/g, ''), 'base64') : Buffer.alloc(0) });
    }
    if (this.buf.length > 8 * 1024 * 1024) this.buf = '';   // never grow without bound (cover art is the largest item)
  }
}

class AirPlay {
  constructor() {
    this.active = false; this.playing = false; this.client = '';
    this.meta = { title: '', artist: '', album: '' };
    this.art = null; this.artId = 0; this.range = null;
  }
  item({ type, code, data }) {
    const text = () => data.toString('utf8');
    if (type === 'core') {
      if (code === 'minm') this.meta.title = text();
      else if (code === 'asar') this.meta.artist = text();
      else if (code === 'asal') this.meta.album = text();
    } else if (type === 'ssnc') {
      if (code === 'pbeg') { this.active = true; this.playing = true; this.meta = { title: '', artist: '', album: '' }; this.art = null; this.range = null; }
      else if (code === 'prsm') { this.active = true; this.playing = true; }
      else if (code === 'pfls') { this.playing = false; }
      else if (code === 'pend') { this.active = false; this.playing = false; this.range = null; }
      else if (code === 'snam') this.client = text();
      else if (code === 'PICT' && data.length > 8) {
        const png = data[0] === 0x89 && data[1] === 0x50;
        this.art = { type: png ? 'image/png' : 'image/jpeg', body: data }; this.artId++;
      } else if (code === 'prgr') {
        const [s, c, e] = text().split('/').map(Number);
        if ([s, c, e].every(Number.isFinite) && e > s) this.range = { length: (e - s) / RATE, position: Math.max(0, (c - s) / RATE) };
      }
      else if (code !== 'mdst' && code !== 'mden') return;
    } else return;
    this.publish();
  }
  publish() {
    state.airplayActive = this.active;
    if (!this.active) { state.set({ stream: '' }); try { require('./roon').republish(); } catch (_) { /* roon not loaded (demo) */ } return; }
    state.set({
      source: 'airplay', connected: true, zone: this.client || 'AirPlay', status: this.playing ? 'playing' : 'paused',
      title: this.meta.title, artist: this.meta.artist, album: this.meta.album,
      art: this.art ? '/api/art?k=ap-' + this.artId : '',
      length: this.range ? this.range.length : 0, position: this.range ? this.range.position : 0, positionAt: Date.now(),
      message: '', stream: 'AIRPLAY · 44.1 kHz · controls on your device'
    });
  }
  getArt() { return this.art ? Promise.resolve(this.art) : Promise.reject(new Error('No artwork')); }
}
const ap = new AirPlay();

// Keep a reader attached to the pipe, re-attaching if Shairport Sync restarts (the pipe is recreated).
function start() {
  const parser = new MetadataParser(it => ap.item(it));
  let fd = null, ino = 0, stream = null;
  const detach = () => { if (stream) { stream.destroy(); stream = null; } fd = null; };
  setInterval(() => {
    let st; try { st = fs.statSync(PIPE); } catch (_) { if (fd !== null) { detach(); if (ap.active) { ap.active = false; ap.publish(); } } return; }
    if (fd !== null && st.ino === ino) return;
    detach();
    try {
      // 'r+' keeps our own writer end open, so the pipe never reports end-of-file and opening never blocks
      fd = fs.openSync(PIPE, 'r+'); ino = st.ino;
      stream = fs.createReadStream(null, { fd, encoding: 'latin1', autoClose: false });
      stream.on('data', c => parser.push(c));
      stream.on('error', () => detach());
    } catch (e) { fd = null; }
  }, 5000);
}
module.exports = { start, MetadataParser, instance: ap, getArt: () => ap.getArt() };
