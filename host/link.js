// The pipe to the plugin in the game. Message format: see plugin/src/link.cpp.
'use strict';
const net = require('node:net');
const { EventEmitter } = require('node:events');

const TYPE = { JSON: 2, RECT: 4, SHARED: 5 };
const MAX_MESSAGE = 1 << 20; // the game only ever sends small JSON

function encode(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32LE(type, 0);
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

// Turns a stream of bytes back into messages.
class Decoder {
  constructor() { this.rest = Buffer.alloc(0); }
  push(chunk) {
    this.rest = this.rest.length ? Buffer.concat([this.rest, chunk]) : chunk;
    const out = [];
    while (this.rest.length >= 8) {
      const length = this.rest.readUInt32LE(4);
      if (length > MAX_MESSAGE) throw new Error(`message too large: ${length}`);
      if (this.rest.length < 8 + length) break;
      out.push({ type: this.rest.readUInt32LE(0), body: this.rest.subarray(8, 8 + length) });
      this.rest = this.rest.subarray(8 + length);
    }
    return out;
  }
}

// Emits 'connected', 'disconnected' and 'message' (a parsed JSON object). Keeps trying to connect.
class Link extends EventEmitter {
  constructor(pipe) { super(); this.pipe = pipe; this.socket = null; this.connected = false; this.ready = true; }
  start() {
    const socket = net.connect(this.pipe);
    const decoder = new Decoder();
    socket.on('connect', () => { this.socket = socket; this.connected = true; this.ready = true; this.emit('connected'); });
    socket.on('data', (chunk) => {
      try {
        for (const m of decoder.push(chunk)) if (m.type === TYPE.JSON) this.emit('message', JSON.parse(m.body.toString('utf8')));
      } catch (e) { this.emit('problem', e); socket.destroy(); }
    });
    socket.on('drain', () => { this.ready = true; this.emit('ready'); });
    socket.on('error', () => {}); // no game yet: 'close' follows
    socket.on('close', () => {
      const was = this.connected;
      this.connected = false; this.socket = null;
      if (was) this.emit('disconnected');
      if (!this.stopped) this.timer = setTimeout(() => this.start(), 1000);
    });
  }
  stop() { this.stopped = true; clearTimeout(this.timer); this.socket?.destroy(); }
  send(type, body) { if (this.connected) this.ready = this.socket.write(encode(type, body)); }
  json(object) { this.send(TYPE.JSON, Buffer.from(JSON.stringify(object), 'utf8')); }
}

module.exports = { Link, Decoder, encode, TYPE };
