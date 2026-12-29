// The host's side of gamefiles.js: finds the game, writes a moment after the last change, and knows whether the game has to be started again.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { createHash } = require('node:crypto');

const isGame = (d) => fs.existsSync(path.join(d, 'AI.exe')) && fs.existsSync(path.join(d, 'DATA'));
function findGame(from) { // the player's DryDock lies inside the game's folder
  for (let d = from; ; d = path.dirname(d)) { if (isGame(d)) return d; if (path.dirname(d) === d) return null; }
}

class Files {
  // active(): the ids of the mods that are on. connected(): since when the game runs, or 0. onChange(): the status changed.
  constructor({ game, store, active, connected, onChange, log }) {
    Object.assign(this, { game, active, connected, onChange, log });
    this.counts = {}; this.problems = []; this.written = 0; this.calls = new Map(); this.next = 1; this.timer = null;
    if (!game) return;
    this.worker = new Worker(path.join(__dirname, 'gamefiles-worker.js'), { workerData: { game, store: path.join(store, createHash('sha1').update(game.toLowerCase()).digest('hex').slice(0, 8)) } });
    this.worker.on('message', ({ n, value, error }) => { const c = this.calls.get(n); this.calls.delete(n); if (error === undefined) c.resolve(value); else c.reject(new Error(error)); });
    this.worker.on('error', (e) => { log(`Game files: ${e.stack}`); this.worker = null; for (const c of this.calls.values()) c.reject(e); this.calls.clear(); });
    this.worker.unref();
  }
  ask(what, ...args) {
    if (!this.worker) return Promise.reject(new Error("DryDock does not know where the game is. It has to be in the game's folder."));
    return new Promise((resolve, reject) => { const n = this.next++; this.calls.set(n, { resolve, reject }); this.worker.postMessage({ n, what, args }); });
  }

  // What a page or mod may do, always as itself.
  async run(id, what, args) {
    if (what === 'status') return this.status(id);
    if (!['get', 'tree', 'loot', 'set', 'reset'].includes(what)) throw new Error(`there is no files.${what}`);
    if (what === 'reset') await this.ask('forget', id);
    else if (what !== 'set') return this.ask(what, id, ...args);
    else await this.ask('set', id, ...args);
    this.counts[id] = await this.ask('count', id);
    this.soon();
    this.onChange();
    return this.status(id);
  }
  // waiting: a change is not in the game's files yet. restart: it is, but the running game read them before that.
  status(id) {
    const since = this.connected();
    return { found: !!this.worker, changes: this.counts[id] ?? 0, waiting: !!this.timer || this.problems.some((p) => p.busy), restart: since > 0 && this.written > since, problems: this.problems.filter((p) => !p.busy && (!p.mod || p.mod === id)).map((p) => `${p.file}: ${p.message}`) };
  }
  changed() { return this.active().some((id) => this.counts[id] > 0); } // does any mod that is on change the game?
  soon(ms = 400) { clearTimeout(this.timer); this.timer = setTimeout(() => { this.timer = null; this.apply(); }, ms); }
  async apply() {
    if (!this.worker) return;
    try {
      const ids = this.active(); for (const id of ids) this.counts[id] = await this.ask('count', id);
      const { written, problems } = await this.ask('apply', ids);
      if (written.length) { this.written = Date.now(); this.log(`Game files: wrote ${written.length > 6 ? `${written.length} files` : written.join(', ')}`); }
      for (const p of problems) this.log(`Game files: ${p.file}: ${p.message}`);
      this.problems = problems;
      if (problems.some((p) => p.busy)) this.soon(10_000); // the game has it open
    } catch (e) { this.log(`Game files: ${e.message}`); }
    this.onChange();
  }
}

module.exports = { Files, findGame };
