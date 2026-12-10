'use strict';
// Trims the bundled @fontsource packages to what the screen needs: Latin and Latin-Extended (covers Norwegian,
// Swedish, Danish, German, ...), upright styles, weights 300-800. Keeps the image small and the build fast.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'node_modules', '@fontsource');
let removed = 0, kept = 0;
if (!fs.existsSync(root)) { console.log('no fonts installed'); process.exit(0); }
for (const pkg of fs.readdirSync(root)) {
  const dir = path.join(root, pkg);
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    if (f.endsWith('.css')) {
      const m = f.match(/^(\d{3})(-italic)?\.css$/);
      const keep = f === 'index.css' || (m && !m[2] && Number(m[1]) >= 300 && Number(m[1]) <= 800);
      if (keep) kept++; else { fs.rmSync(full); removed++; }
    }
  }
  const files = path.join(dir, 'files');
  if (fs.existsSync(files)) for (const f of fs.readdirSync(files)) {
    const ok = f.endsWith('.woff2') && !/italic/.test(f) && /-(latin|latin-ext)-\d{3}-normal\.woff2$/.test(f) && Number(f.match(/-(\d{3})-normal/)[1]) >= 300 && Number(f.match(/-(\d{3})-normal/)[1]) <= 800;
    if (ok) kept++; else { fs.rmSync(path.join(files, f)); removed++; }
  }
}
console.log(`fonts pruned: kept ${kept} files, removed ${removed}`);
