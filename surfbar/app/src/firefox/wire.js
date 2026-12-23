'use strict';
// Message framing shared by the bridge and the native host.
// Firefox <-> host: 4-byte little-endian length + JSON. Host <-> SurfBar: one JSON per line.
const MAX_IN = 4 * 1024 * 1024; // from Firefox
const MAX_OUT = 1024 * 1024; // Firefox refuses more than 1 MB from a host

function encodeNative(obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  if (body.length > MAX_OUT) throw new Error('mensaje demasiado grande');
  const head = Buffer.alloc(4); head.writeUInt32LE(body.length, 0);
  return Buffer.concat([head, body]);
}
// feed(chunk) calls onMessage once per complete message; a bad length calls onError and stops reading.
function nativeReader(onMessage, onError) {
  let buf = Buffer.alloc(0), dead = false;
  return (chunk) => {
    if (dead) return;
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 4) {
      const n = buf.readUInt32LE(0);
      if (n > MAX_IN) { dead = true; onError(new Error('mensaje demasiado grande')); return; }
      if (buf.length < 4 + n) return;
      const text = buf.toString('utf8', 4, 4 + n); buf = buf.subarray(4 + n);
      let msg; try { msg = JSON.parse(text); } catch { continue; }
      onMessage(msg);
    }
  };
}
function lineReader(onMessage, onError) {
  const { StringDecoder } = require('string_decoder');
  const dec = new StringDecoder('utf8'); let buf = '', dead = false;
  return (chunk) => {
    if (dead) return;
    buf += dec.write(chunk);
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let msg; try { msg = JSON.parse(line); } catch { continue; }
      onMessage(msg);
    }
    if (buf.length > MAX_IN) { dead = true; onError(new Error('mensaje demasiado grande')); }
  };
}
module.exports = { encodeNative, nativeReader, lineReader, MAX_IN, MAX_OUT };
