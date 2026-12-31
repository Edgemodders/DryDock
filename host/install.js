// Puts a newer DryDock in the game's folder, once the game and DryDock are closed. update.js starts it, from the new version's own unpacked files, so
// nothing it replaces is in use by itself. Either all of the new version is in place afterwards, or the old one is, as it was.
// This file and update.js are only in the download from GitHub: Nexus Mods does not allow files that update themselves.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
process.noAsar = true;

const HOME = 'scripts/DryDock', HOST = `${HOME}/host`, LIST = `${HOME}/files.json`; // LIST: the files of a version and their sha256
const NEEDS = ['scripts/DryDock.asi', `${HOST}/DryDock.exe`];
const SHARED = ['winmm.dll', 'scripts/global.ini']; // the guide has some players keep another loader, or leave the .ini out
const BUSY = ['EPERM', 'EACCES', 'EBUSY'], nap = new Int32Array(new SharedArrayBuffer(4)), sleep = (ms) => Atomics.wait(nap, 0, 0, ms);
const sum = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function makeList(root, version) { // for tools/release/package.mjs
  const files = {};
  for (const e of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    const file = path.join(e.parentPath, e.name), name = path.relative(root, file).replaceAll('\\', '/');
    if (e.isFile() && name !== LIST) files[name] = sum(file);
  }
  fs.writeFileSync(path.join(root, LIST), JSON.stringify({ version, files }, null, 1));
}
function readList(root) { try { const l = JSON.parse(fs.readFileSync(path.join(root, LIST), 'utf8')); return l.version && l.files ? l : null; } catch { return null; } }

function check(root, version) { // is this a whole DryDock?
  const list = readList(root);
  if (!list || list.version !== version || NEEDS.some((f) => !list.files[f])) throw new Error('the download is not the DryDock it should be');
  for (const [name, is] of Object.entries(list.files)) {
    const file = path.join(root, name);
    if (path.relative(root, file).startsWith('..') || !fs.existsSync(file) || sum(file) !== is) throw new Error(`${name} did not arrive whole`);
  }
  return list;
}

const inUse = (file) => { try { fs.closeSync(fs.openSync(file, 'r+')); return false; } catch (e) { return e.code !== 'ENOENT'; } }; // Windows lets nobody write to a program that runs
function move(from, to) { // a virus scanner may hold a file for a moment
  fs.mkdirSync(path.dirname(to), { recursive: true });
  for (let left = 50; ; left--) try { fs.renameSync(from, to); return; } catch (e) { if (!left || !BUSY.includes(e.code)) throw e; sleep(100); }
}

// game: the folder with AI.exe. from: the unpacked new version. wait: how long the game and DryDock may take to close, in seconds.
function install({ game, from, version, wait = 120, log = () => {} }) {
  const list = check(from, version), old = readList(game), area = path.join(game, HOME, 'update'), fresh = path.join(area, 'new'), kept = path.join(area, 'old');
  try {
    // First a copy on the game's own disk, so that the swap itself is only renaming.
    fs.rmSync(area, { recursive: true, force: true });
    for (const name of [...Object.keys(list.files), LIST]) { fs.mkdirSync(path.dirname(path.join(fresh, name)), { recursive: true }); fs.copyFileSync(path.join(from, name), path.join(fresh, name)); }
    check(fresh, version);
    const units = [HOST, ...Object.keys(list.files).filter((f) => !f.startsWith(`${HOST}/`)), LIST].filter((f) => {
      if (!SHARED.includes(f)) return true;
      const there = path.join(game, f), ours = fs.existsSync(there) && old?.files[f] === sum(there);
      if (!ours) log(`${f} is not DryDock's own, or was taken out: left as it is`);
      return ours;
    });
    for (const end = Date.now() + wait * 1000; NEEDS.some((f) => inUse(path.join(game, f))); sleep(250)) if (Date.now() > end) throw Object.assign(new Error('the game or DryDock was still running'), { code: 'RUNNING' });
    const done = [];
    try {
      for (const f of units) {
        const there = path.join(game, f), had = fs.existsSync(there);
        if (had) move(there, path.join(kept, f));
        done.push({ f, had });
        move(path.join(fresh, f), there);
      }
    } catch (e) {
      log(`${e.message}: putting the old version back`);
      for (const { f, had } of done.reverse()) {
        const there = path.join(game, f);
        if (fs.existsSync(there)) move(there, path.join(area, 'undone', f));
        if (had) move(path.join(kept, f), there);
      }
      throw e;
    }
  } catch (e) {
    if (!fs.existsSync(kept) || !fs.readdirSync(kept, { recursive: true, withFileTypes: true }).some((x) => x.isFile())) fs.rmSync(area, { recursive: true, force: true }); // never the only copy of something
    throw e;
  }
  try { fs.rmSync(area, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (e) { log(`The old version is still in ${area}: ${e.message}`); }
}

module.exports = { install, makeList, readList, check, HOST, LIST };

if (require.main === module) {
  const { result, logFile, restart, ...what } = JSON.parse(process.argv[2]);
  const log = (text) => { try { fs.appendFileSync(logFile, `${new Date().toISOString()}  ${text}\n`); } catch { /* nobody to tell */ } };
  let problem = null;
  log(`Putting in ${what.version}`);
  try { install({ ...what, log }); log('Done'); } catch (e) { problem = { code: e.code ?? '', text: e.message }; log(`Not done: ${e.stack}`); }
  fs.writeFileSync(result, JSON.stringify({ version: what.version, problem }));
  if (restart) { const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; const folder = path.join(what.game, HOST); spawn(path.join(folder, 'DryDock.exe'), ['--updated'], { cwd: folder, env, detached: true, stdio: 'ignore' }).unref(); }
}
