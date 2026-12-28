// Runs one mod. Started by mods.js, one process for each mod. The mod's `import ... from 'drydock'` gets drydock.mjs.
'use strict';
const { registerHooks } = require('node:module');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { format } = require('node:util');
const { spawnSync } = require('node:child_process');
const { Worker } = require('node:worker_threads');

const { id, main, folder, data } = JSON.parse(process.argv.at(-1));
const port = process.parentPort;
// A mod must not outlive DryDock. One that hangs would not notice that DryDock is gone, so a thread of its own looks.
new Worker(`const { host, own } = require('node:worker_threads').workerData;
  setInterval(() => { try { process.kill(host, 0); } catch { process.kill(own, 'SIGKILL'); } }, 2000);`, { eval: true, workerData: { host: process.ppid, own: process.pid } }).unref();
const send = (m) => port.postMessage(m);
for (const [name, level] of [['log', 'info'], ['info', 'info'], ['debug', 'info'], ['warn', 'warning'], ['error', 'error']]) console[name] = (...a) => send({ t: 'log', level, text: format(...a) });

function crash(e) {
  // The message and where in the mod's own files it happened
  const inside = pathToFileURL(folder).href;
  const at = String(e?.stack ?? '').split('\n').filter((l) => /^\s+at |^file:/.test(l) && l.includes(inside)).slice(0, 4).map((l) => l.trim().replace(`${inside}/`, ''));
  if (e instanceof SyntaxError && !at.length) { // Node only tells the line when it prints the error itself
    const said = spawnSync(process.execPath, ['--check', main], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 5000 }).stderr ?? '';
    const line = said.split(/\r?\n/); if (/:\d+$/.test(line[0])) at.push(`at ${path.basename(main)}${/:\d+$/.exec(line[0])[0]}`, String(line[1]).trim());
  }
  send({ t: 'crash', error: [e?.message ? `${e.name ?? 'Error'}: ${e.message}` : String(e), ...at].join('\n  ') });
  setTimeout(() => process.exit(1), 50); // lets the message out
}
process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);

const listeners = new Set(), early = []; // early: what came before 'drydock' was loaded
port.on('message', ({ data: m }) => { if (m.t === 'ping') send({ t: 'pong' }); else if (!listeners.size) early.push(m); else for (const fn of listeners) fn(m); });
globalThis[Symbol.for('drydock.mod')] = { id, folder, data, send, listen: (fn) => { listeners.add(fn); for (const m of early.splice(0)) fn(m); } };

const sdk = pathToFileURL(path.join(__dirname, 'drydock.mjs')).href;
registerHooks({ resolve: (name, context, next) => (name === 'drydock' ? { url: sdk, format: 'module', shortCircuit: true } : next(name, context)) });
import(sdk).then(() => import(pathToFileURL(main).href)).catch(crash);
