'use strict';
// SSH on/off and the device password, through narrowly scoped sudo scripts.
const { spawn } = require('child_process');
const DEV = !!process.env.AURORALYTE_DEV;
let demoSsh = true;

function run(script, args, stdin) {
  return new Promise((resolve, reject) => {
    const p = spawn('sudo', ['-n', '/opt/auroralyte/scripts/' + script, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', c => c === 0 ? resolve(out.trim()) : reject(new Error((err || out || 'failed').trim().split('\n').pop())));
    p.stdin.end(stdin === undefined ? '' : stdin + '\n');
  });
}
let demoSplash = 'on';
module.exports = {
  splashStatus: async () => DEV ? demoSplash : await run('splash-control.sh', ['status']),
  splashSet: async on => { if (DEV) { demoSplash = on ? 'on' : 'off'; return; } await run('splash-control.sh', [on ? 'on' : 'off']); },
  sshStatus: async () => DEV ? demoSsh : (await run('ssh-control.sh', ['status'])) === 'on',
  sshSet: async on => { if (DEV) { demoSsh = !!on; return; } await run('ssh-control.sh', [on ? 'on' : 'off']); },
  setPassword: async pw => {
    if (typeof pw !== 'string' || pw.length < 8 || pw.length > 64 || /[\r\n\u0000-\u001f]/.test(pw)) throw new Error('The password must be 8 to 64 characters.');
    if (pw.toLowerCase() === 'auroralyte' || pw.toLowerCase() === 'password') throw new Error('Choose a password that is not the default.');
    if (!DEV) await run('set-password.sh', [], pw);
  }
};
