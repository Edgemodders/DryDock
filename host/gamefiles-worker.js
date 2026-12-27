// gamefiles.js on a thread of its own: reading every level takes a moment, and the windows must not wait for it.
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const { GameFiles } = require('./gamefiles');
const files = new GameFiles(workerData.game, workerData.store);
parentPort.on('message', ({ n, what, args }) => {
  try { parentPort.postMessage({ n, value: files[what](...args) }); } catch (e) { parentPort.postMessage({ n, error: e.message }); }
});
