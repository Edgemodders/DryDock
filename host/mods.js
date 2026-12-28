// Node mods: each runs in its own process (mod-runner.js), so a mod that crashes or hangs takes nothing with it.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const KEEP = 600; // log lines, all mods together
const FAST = 100; // more lines than this in one second are left out
const QUIET = 12_000; // a mod that does not answer for this long hangs
const STEADY = 30_000; // a mod that ran this long before it crashed is started again

class Mods {
  // fork: starts a process, as Electron's utilityProcess.fork does. onChange(): a status changed. onLog(line). onMessage(id, message): what a mod asks for.
  constructor({ fork, logFile, dataRoot, onChange, onLog, onMessage, pingEvery = 3000, quiet = QUIET }) {
    Object.assign(this, { fork, logFile, dataRoot, onChange, onLog, onMessage, quiet });
    this.mods = new Map(); // id -> { app, proc, status, error, since, heard }
    this.lines = [];
    this.next = 1;
    this.game = null;
    try { fs.mkdirSync(path.dirname(logFile), { recursive: true }); fs.writeFileSync(logFile, ''); } catch { /* the log window still has it */ }
    this.timer = setInterval(() => this.ping(), pingEvery);
    this.timer.unref?.();
  }

  // status: off, running, ended (it exited by itself), crashed, stuck
  status(id) { const m = this.mods.get(id); return m ? { status: m.status, error: m.error } : { status: 'off', error: null }; }

  start(app) {
    const old = this.mods.get(app.id);
    if (old?.proc) { old.again = app; this.kill(old); return; } // starts once the old one is really gone
    clearTimeout(old?.timer);
    const m = { app, proc: null, status: 'running', error: null, since: Date.now(), heard: Date.now(), second: 0, printed: 0 };
    this.mods.set(app.id, m);
    const data = path.join(this.dataRoot, app.id);
    fs.mkdirSync(data, { recursive: true });
    const args = JSON.stringify({ id: app.id, main: path.join(app.dir, app.main), folder: app.dir, data });
    try { m.proc = this.fork(path.join(__dirname, 'mod-runner.js'), [args], { serviceName: `DryDock mod ${app.id}`, stdio: 'pipe', cwd: app.dir }); }
    catch (e) { this.fail(m, e.message); return; }
    m.proc.on('message', (msg) => this.hear(m, msg));
    m.proc.on('exit', (code) => this.gone(m, code));
    for (const s of ['stdout', 'stderr']) m.proc[s]?.on('data', (d) => { for (const line of String(d).split(/\r?\n/)) if (line.trim()) this.log(app.id, s === 'stderr' ? 'warning' : 'info', line, m); });
    m.proc.postMessage({ t: 'game', game: this.game });
    this.log(app.id, 'info', 'Started');
    this.onChange();
  }
  stop(id) {
    const m = this.mods.get(id);
    if (!m) return;
    clearTimeout(m.timer);
    m.again = null; m.stopping = true;
    if (m.proc) this.kill(m); else { this.mods.delete(id); this.onChange(); }
  }
  kill(m) { m.stopping = true; m.proc.kill(); }

  hear(m, msg) {
    if (this.mods.get(m.app.id) !== m) return; // from an earlier start
    m.heard = Date.now();
    if (m.status === 'stuck') { m.status = 'running'; m.error = null; this.log(m.app.id, 'info', 'It answers again'); this.onChange(); }
    if (msg?.t === 'log') this.log(m.app.id, msg.level, msg.text, m);
    else if (msg?.t === 'crash') m.error = String(msg.error);
    else if (msg?.t !== 'pong') this.onMessage(m.app.id, msg);
  }
  gone(m, code) {
    const id = m.app.id;
    m.proc = null;
    if (this.mods.get(id) !== m) return;
    if (m.stopping) {
      this.mods.delete(id);
      this.log(id, 'info', 'Stopped');
      if (m.again) { this.start(m.again); for (const message of m.late ?? []) this.send(id, message); } else this.onChange();
    } else if (code === 0 && !m.error) { m.status = 'ended'; this.log(id, 'info', 'It ended by itself'); this.onChange(); }
    else {
      const steady = Date.now() - m.since > STEADY;
      this.fail(m, m.error ?? `Its process ended (code ${code})`);
      if (steady) m.timer = setTimeout(() => this.start(m.app), 2000);
    }
  }
  fail(m, error) { m.status = 'crashed'; m.error = error; this.log(m.app.id, 'error', `Crashed: ${error}`); this.onChange(); }

  ping() {
    const now = Date.now();
    for (const m of this.mods.values()) {
      if (!m.proc) continue;
      if (m.status === 'running' && now - m.heard > this.quiet) { m.status = 'stuck'; m.error = 'It does not answer. A loop that never ends?'; this.log(m.app.id, 'error', m.error); this.onChange(); }
      m.proc.postMessage({ t: 'ping' });
    }
  }
  send(id, message) {
    const m = this.mods.get(id);
    if (!m?.proc) return false;
    if (m.stopping && m.again) (m.late ??= []).push(message); else m.proc.postMessage(message); // it is restarting: for the new one
    return true;
  }
  setGame(game) { this.game = game; for (const m of this.mods.values()) m.proc?.postMessage({ t: 'game', game }); }

  log(id, level, text, from) {
    const now = Date.now();
    if (from) { // what the mod itself prints
      const second = Math.floor(now / 1000);
      if (from.second !== second) { from.second = second; from.printed = 0; }
      if (++from.printed > FAST) { if (from.printed === FAST + 1) this.log(id, 'warning', `More than ${FAST} lines in a second: the rest is left out`); return; }
    }
    const line = { n: this.next++, time: now, id, level: ['error', 'warning'].includes(level) ? level : 'info', text: String(text).slice(0, 4000) };
    this.lines.push(line);
    if (this.lines.length > KEEP) this.lines.splice(0, this.lines.length - KEEP);
    try { fs.appendFileSync(this.logFile, `${new Date(now).toTimeString().slice(0, 8)}  [${id}] ${line.level === 'info' ? '' : `${line.level}: `}${line.text}\n`); } catch { /* same */ }
    this.onLog(line);
  }
  stopAll() { clearInterval(this.timer); for (const m of this.mods.values()) { clearTimeout(m.timer); m.stopping = true; m.again = null; m.proc?.kill(); } }
}

module.exports = { Mods };
