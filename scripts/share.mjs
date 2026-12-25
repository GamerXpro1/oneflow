// Temporary public HTTPS link for a local 1Flow server (localhost.run SSH tunnel, no account, no install).
// Usage: npm run share [port]     (default: PORT or 3000 on 127.0.0.1)
// Keep this window open: the link works only while this script and the server run. The address changes each time.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.argv[2]) > 0 ? Number(process.argv[2]) : (Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 3000);
const LOCAL = `http://127.0.0.1:${PORT}`;

try {
  const r = await fetch(LOCAL + '/api/health');
  if (!r.ok) throw new Error('HTTP ' + r.status);
} catch {
  console.error(`1Flow does not answer on ${LOCAL}. Start it first with "npm start" in another window.`);
  process.exit(1);
}

console.log('Opening a public HTTPS link (localhost.run)...');
// Choice of ssh binary: on Windows, the system OpenSSH client keeps working when output is piped.
function sshBinary() {
  if (process.platform === 'win32') {
    const sys = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'OpenSSH', 'ssh.exe');
    if (fs.existsSync(sys)) return sys;
  }
  return 'ssh';
}

const child = spawn(sshBinary(), [
  '-T',
  '-o', 'StrictHostKeyChecking=accept-new',
  '-o', 'ServerAliveInterval=20',
  '-o', 'ExitOnForwardFailure=yes',
  '-R', `80:127.0.0.1:${PORT}`,
  'nokey@localhost.run',
], { stdio: ['ignore', 'pipe', 'pipe'] });

let shown = false;
let acc = '';
const onData = (chunk) => {
  if (shown) return;
  // ssh prints a full-screen status panel, so keep all output and strip escape codes before searching.
  acc += chunk.toString();
  const clean = acc.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
  const m = /(?:https:\/\/)?([a-z0-9-]+\.(?:app\.)?lhr\.life)/i.exec(clean);
  if (m) {
    shown = true;
    console.log('\nPublic link (temporary): https://' + m[1]);
    console.log('Works only while this window and "npm start" stay open. The link changes on each start.');
    console.log('Free tunnel: may be slow or throttled. For a fast link, deploy on Render or a VPS.\n');
  }
};
child.stdout.on('data', onData);
child.stderr.on('data', onData);
child.on('error', (err) => {
  console.error(`Could not start ssh (${err.message}). Install OpenSSH, then rerun "npm run share".`);
  process.exit(1);
});
child.on('exit', (code) => { console.log(`Tunnel closed (code ${code}).`); process.exit(code || 0); });
process.on('SIGINT', () => { child.kill(); process.exit(0); });
process.on('SIGTERM', () => { child.kill(); process.exit(0); });
