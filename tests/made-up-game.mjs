// A made-up game at the other end of the pipe, for tests that need no graphics card: it reports a level, keeps the pictures, and can click and type.
import net from 'node:net';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Ends a test: the host first, and all of it. Node once hung on GitHub's build machine when it left with connections to the host's pages still open.
export async function leave(host, bad) {
  const gone = new Promise((r) => { host.once('exit', r); }); if (host.exitCode === null && host.signalCode === null) { host.kill(); await Promise.race([gone, wait(5000)]); }
  await wait(300); console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
}
export function madeUpGame(pipe, out) {
  const json = (o) => { const b = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(8); h.writeUInt32LE(2, 0); h.writeUInt32LE(b.length, 4); return Buffer.concat([h, b]); };
  const windows = new Map(), pictures = new Map(); let socket;
  const it = {
    windows, pictures, raised: new Set(), health: 62, scores: 0, saves: { problem: '', wanted: false, held: false, kept: 0, last: '' }, orders: [], xray: { problem: '', on: false, none: false, charge: 0, batteries: 2, aliens: 0, listens: '', heardKey: 0, heardPad: 0 }, alien: { problem: '', on: false, left: 0, feet: 1, rustle: false, safe: false, rise: true, notice: 0, androids: false, hunts: false, stun: 0, ready: true, stunned: 0, stuns: 0, where: 0, high: 0, jump: 0, steps: 0, rustles: 0, again: 0, attacks: 0, itself: false, downs: 0, stays: 0, missed: 0, snatch: false, spare: false, grab: 0, bring: false, said: '' }, send: (o) => { if (!socket.destroyed) socket.write(json(o)); }, close() { server.close(); socket?.destroy(); },
    sized: (width, height) => [...windows.values()].find((w) => w.width === width && w.height === height),
    save(name, w) { const p = w && pictures.get(w.window); if (!p) return; mkdirSync(path.join(out, 'pictures'), { recursive: true }); writeFileSync(path.join(out, 'pictures', `${name}-${p.w}x${p.h}.bgra`), p.px); },
    async click(w, x, y) { for (const [kind, value] of [['move', 0], ['down', 1], ['up', 1]]) { it.send({ event: 'mouse', window: w.window, kind, x, y, sx: 0, sy: 0, button: kind === 'move' ? -1 : 0, value, mods: 0 }); await wait(60); } },
    async twice(w, x, y) { for (const [kind, value] of [['move', 0], ['down', 1], ['up', 1], ['down', 2], ['up', 2]]) it.send({ event: 'mouse', window: w.window, kind, x, y, sx: x, sy: y, button: kind === 'move' ? -1 : 0, value, mods: 0 }); await wait(400); },
    async type(w, text) { for (const c of text) it.send({ event: 'key', window: w.window, kind: 'char', code: c.charCodeAt(0), mods: 0 }); await wait(150); },
    async key(w, code) { it.send({ event: 'key', window: w.window, kind: 'down', code, mods: 0 }); if (code === 13) it.send({ event: 'key', window: w.window, kind: 'char', code, mods: 0 }); it.send({ event: 'key', window: w.window, kind: 'up', code, mods: 0 }); await wait(100); },
  };
  const server = net.createServer((s) => {
    socket = s; let rest = Buffer.alloc(0); s.on('error', () => {});
    for (const o of [{ event: 'hello', version: 'x', pid: 1 }, { event: 'screen', width: 1920, height: 1080, backBufferWidth: 1920, backBufferHeight: 1080 }, { event: 'shown', input: true, all: true }]) it.send(o);
    setInterval(() => it.send({ event: 'game', game: { release: 'Steam', state: 'playing', level: 'X', time: 1, speed: 1, player: { x: 0, y: 0, z: 0, health: it.health, healthMax: 100, light: 1 }, others: 0 } }), 250).unref();
    s.on('data', (d) => {
      rest = Buffer.concat([rest, d]);
      while (rest.length >= 8 && rest.length >= 8 + rest.readUInt32LE(4)) {
        const type = rest.readUInt32LE(0), body = rest.subarray(8, 8 + rest.readUInt32LE(4)); rest = rest.subarray(8 + body.length);
        if (type === 2) { const m = JSON.parse(body); if (m.cmd === 'window.open') { windows.set(m.window, m); if (m.raise) it.raised.add(m.window); } if (m.cmd === 'window.close') windows.delete(m.window);
          if (m.cmd === 'host') { it.send({ event: 'saves', saves: it.saves }); it.send({ event: 'alien', alien: it.alien }); it.send({ event: 'xray', xray: it.xray }); }
          if (m.cmd === 'xray') { it.orders.push(m); if (m.do === 'listen') it.xray.listens = m.for; if (m.do === 'stop') it.xray.listens = ''; it.send({ event: 'xray', xray: it.xray }); }
          if (m.cmd === 'alien') { const { cmd, do: order, ...o } = m; it.orders.push(m); if (order === 'crawl') Object.assign(it.alien, { on: true, left: o.seconds ?? 0 }); if (order === 'jump') it.alien.jump = 1; if (order === 'stand' || order === 'away') Object.assign(it.alien, { on: false, left: 0 }); if (order === 'set') Object.assign(it.alien, o); if (order === 'fight') Object.assign(it.alien, { hunts: o.androids, stun: o.stun }); it.send({ event: 'alien', alien: it.alien }); }
          if (m.cmd === 'scores') it.scores++;
          if (m.cmd === 'saves') { Object.assign(it.saves, { wanted: m.hold, held: m.hold }); it.send({ event: 'saves', saves: it.saves }); } }
        if (type === 4) pictures.set(body.readUInt32LE(0), { w: body.readUInt32LE(4), h: body.readUInt32LE(8), px: Buffer.from(body.subarray(28)) });
      }
    });
  }).listen(pipe);
  return it;
}
