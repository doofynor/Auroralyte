'use strict';
// Crash-safe JSON storage: write to a temp file, fsync, keep a .bak of the previous version, then rename.
const fs = require('fs');
const path = require('path');
function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { fs.copyFileSync(file, file + '.bak'); } catch (_) { /* first write */ }
  fs.renameSync(tmp, file);
  try { const d = fs.openSync(path.dirname(file), 'r'); fs.fsyncSync(d); fs.closeSync(d); } catch (_) { /* not supported everywhere */ }
}
// Returns the parsed object, falling back to the backup, then to {} when the file is missing or damaged.
function readSafe(file) {
  for (const f of [file, file + '.bak']) {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT' && f === file) { try { fs.renameSync(file, file + '.corrupt'); } catch (_) { /* ignore */ } } }
  }
  return {};
}
module.exports = { writeAtomic, readSafe };
