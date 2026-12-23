'use strict';
// Native messaging host: Firefox starts it (through marea-host.bat) and it passes messages to the running SurfBar.
// It has no abilities of its own. argv[2] is the session file SurfBar writes on each start: { pipe, token }.
const fs = require('fs');
const net = require('net');
const { encodeNative, nativeReader, lineReader } = require('./wire');

let sock = null, online = false;
const toFirefox = (m) => { try { process.stdout.write(encodeNative(m)); } catch { /* too big or closed */ } };
function dial() {
  let s; try { s = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); } catch { setTimeout(dial, 4000); return; }
  sock = net.connect(s.pipe);
  sock.on('connect', () => sock.write(JSON.stringify({ token: s.token }) + '\n'));
  sock.on('data', lineReader((m) => { if (m && m.type === 'online') online = true; toFirefox(m); }, () => sock.destroy()));
  sock.on('error', () => {});
  sock.on('close', () => { if (online) toFirefox({ type: 'offline' }); online = false; sock = null; setTimeout(dial, 4000); });
}
process.stdin.on('data', nativeReader((m) => { if (online && sock) sock.write(JSON.stringify(m) + '\n'); }, () => process.exit(1)));
process.stdin.on('end', () => process.exit(0));
process.stdout.on('error', () => process.exit(0));
dial();
