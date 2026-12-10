'use strict';
const EventEmitter = require('events');
class State extends EventEmitter {
  constructor() {
    super();
    this.data = {
      source: 'roon', connected: false, zone: '', status: 'stopped',
      title: '', artist: '', album: '', art: '',
      length: 0, position: 0, positionAt: Date.now(),
      stream: '', message: 'Starting…'
    };
  }
  set(patch) { Object.assign(this.data, patch); this.emit('change', this.data); }
}
module.exports = new State();
