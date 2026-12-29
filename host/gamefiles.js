// Mods' changes to the game's own settings files (DATA\**\*.BML), to how much the levels hide (loot.js) and to the survivor challenges (challenges.js).
// A mod never writes a file: it names values, and DryDock puts every active mod's values into the original file. So a mod that is turned off
// leaves nothing behind, two mods can change the same file, and the originals are always kept.
//
// An address is a path of elements: AlienConfig/AreaSweep/max_menaces. [3] picks the fourth element of a name, [name=scrap] one by an attribute
// or by the text of a child, and @range at the end an attribute. A value is text, or "*1.5" for one and a half times the original
// ("*1.5w": as a whole number). In a behaviour tree, "Node[2]@skip" with "success" or "failure" replaces a step with that result.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const bml = require('./bml');
const loot = require('./loot');
const challenges = require('./challenges');
const replaceFile = require('./replace');

const LOOT = 'LOOT', CHALLENGES = challenges.FILE, IN_LEVELS = [LOOT, CHALLENGES]; // the last two are not files: their values go into the levels
const sha = (b) => createHash('sha1').update(b).digest('hex');
const readJson = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return or; } };
const replace = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); replaceFile(file, data); };

// ---------- addresses
function parse(address) {
  const [, where, attr] = /^([^@]+)(?:@([\w:.-]+))?$/.exec(address) ?? [];
  if (!where || address.length > 1000) throw new Error(`"${address}" is not an address`);
  const steps = where.match(/(?:[^/[]|\[[^\]]*\])+/g).map((s) => {
    const [, name, , key, value, index] = /^([\w:.?-]+)(\[(?:([\w:.-]+)=([^\]]*)|(\d+))\])?$/.exec(s) ?? [];
    if (!name) throw new Error(`"${address}" is not an address`);
    return { name, key, value, index: index === undefined ? null : Number(index) };
  });
  return { steps, attr };
}
const picks = (e, s) => e.kids.filter((k) => k.name === s.name && (!s.key || k.attrs[s.key] === s.value || k.kids.some((c) => c.name === s.key && c.text === s.value)))[s.index ?? 0];
function find(top, steps, make = false) {
  let e = top;
  for (const s of steps) {
    let next = picks(e, s);
    if (!next && make && !s.key && !s.index) { next = { name: s.name, attrs: {}, text: null, end: e.kids.at(-1)?.end ?? '\r\n', kids: [] }; e.kids.push(next); }
    if (!next) return null;
    e = next;
  }
  return e;
}
const valueAt = (e, attr) => (!e ? null : attr ? e.attrs[attr] ?? null : e.kids.length ? null : e.text ?? '');

// ---------- values: the same kind as the original, so the game can read them
const NUMBER = /^-?\d+(\.\d+)?$/, TRUTH = /^(true|false)$/i;
function resolve(value, original) {
  const v = String(value), times = /^\*(\d+(?:\.\d+)?)(w?)$/.exec(v);
  if (times) {
    if (!NUMBER.test(original ?? '')) throw new Error(`${original} cannot be multiplied`);
    const n = Number(original) * Number(times[1]);
    return String(times[2] ? Math.round(n) : Number(n.toFixed(3)));
  }
  if (NUMBER.test(original ?? '') && !NUMBER.test(v)) throw new Error(`"${v}" is not a number`);
  if (TRUTH.test(original ?? '')) { if (!TRUTH.test(v)) throw new Error(`"${v}" is not true or false`); return /^[tf]/.test(original) ? v.toLowerCase() : v[0].toUpperCase() + v.slice(1).toLowerCase(); }
  if (v.length > 200 || /[^\x20-\x7e]/.test(v)) throw new Error('only plain letters, up to 200');
  return v;
}

class GameFiles {
  // game: the folder with AI.exe. store: where the originals and the mods' changes are kept.
  constructor(game, store) {
    this.data = path.join(game, 'DATA'); this.store = store;
    this.changesFile = path.join(store, 'changes.json'); this.stateFile = path.join(store, 'state.json');
    this.changes = readJson(this.changesFile, {}); // mod -> file -> address -> value
    this.state = readJson(this.stateFile, {}); // file -> { ours, original } (hashes), and for a level { patches: [[place, original, ours]] }
    this.bases = new Map(); // file -> { hash, tree }: what is read again and again
  }
  save() { replace(this.changesFile, JSON.stringify(this.changes, null, 1)); }
  saveState() { replace(this.stateFile, JSON.stringify(this.state)); }

  key(file) {
    const f = String(file).replaceAll('\\', '/').toUpperCase();
    if (!IN_LEVELS.includes(f) && (!/^[\w ./-]+\.BML$/.test(f) || f.split('/').includes('..') || !fs.existsSync(path.join(this.data, f)))) throw new Error(`the game has no settings file "${file}"`);
    return f;
  }
  disk(f) { return path.join(this.data, f); }
  kept(f) { return path.join(this.store, 'originals', f); }

  // The file as it is without DryDock. When another tool (OpenCAGE, Vortex, Steam) has changed it since, its version is the new original.
  original(f) {
    const now = fs.readFileSync(this.disk(f)), hash = sha(now), s = this.state[f];
    if (s && hash === s.ours && fs.existsSync(this.kept(f))) return { bytes: fs.readFileSync(this.kept(f)), now: hash };
    return { bytes: now, now: hash };
  }
  base(f) {
    const { bytes } = this.original(f), hash = sha(bytes), had = this.bases.get(f);
    if (had?.hash === hash) return had.tree;
    const tree = bml.read(bytes);
    this.bases.set(f, { hash, tree });
    return tree;
  }
  // A value that a file leaves out comes from the file its Template_Name names, in the same folder.
  lookup(f, { steps, attr }) {
    for (let at = f, n = 0; n < 6; n++) {
      const top = this.base(at), v = valueAt(find(top, steps), attr);
      if (v !== null) return { value: v, own: n === 0 };
      const template = top.kids[0]?.kids.find((k) => k.name === 'Template_Name')?.text;
      const next = template && `${path.posix.dirname(at)}/${template}.BML`.toUpperCase();
      if (!next || !fs.existsSync(this.disk(next))) break;
      at = next;
    }
    return { value: null, own: false };
  }

  // ---------- for mods
  // wanted: { file: [addresses] }. Answers { file: { address: { original, own, mine } } }: mine is this mod's change.
  get(mod, wanted) {
    const out = {};
    for (const [file, addresses] of Object.entries(wanted)) {
      const f = this.key(file), mine = this.changes[mod]?.[f] ?? {};
      if (f === LOOT) throw new Error('ask files.loot() for that');
      if (f === CHALLENGES) { const all = this.challenges(mine); out[file] = Object.fromEntries(addresses.map((a) => [a, { original: null, own: true, ...all[a], ...(mine[a] !== undefined && { mine: mine[a] }) }])); continue; }
      out[file] = Object.fromEntries(addresses.map((a) => {
        if (a.endsWith('@skip')) return [a, { original: find(this.base(f), parse(a).steps) ? 'normal' : null, own: true, ...(mine[a] && { mine: mine[a], now: mine[a] }) }];
        const { value, own } = this.lookup(f, parse(a)); return [a, { original: value, own, ...(mine[a] !== undefined && { mine: mine[a], now: resolve(mine[a], value) }) }];
      }));
    }
    return out;
  }
  tree(mod, file, address) {
    const f = this.key(file), e = find(this.base(f), parse(address).steps);
    if (!e) throw new Error(`nothing at ${address}`);
    const plain = ({ name, attrs, text, kids }) => ({ name, attrs, ...(text?.trim() && { text }), kids: kids.map(plain) });
    return { tree: plain(e), mine: Object.fromEntries(Object.entries(this.changes[mod]?.[f] ?? {}).filter(([a]) => a.startsWith(address))) };
  }
  // Every address of the challenges, with what these values make of it. Reading the maps takes a moment, so they are kept until one changes.
  challenges(values) {
    const out = Object.fromEntries(Object.entries(challenges.GENERAL).map(([a, original]) => [a, { original, ...(values[a] !== undefined && { now: values[a].replace('*', '') }) }]));
    for (const l of this.levels()) {
      const map = challenges.mapOf(l.name); if (!map) continue;
      const { mtimeMs, size } = fs.statSync(l.file), stamp = `${mtimeMs} ${size}`; this.maps ??= new Map();
      if (this.maps.get(map)?.stamp !== stamp) this.maps.set(map, { stamp, found: challenges.read(l.read(), map) });
      const { found } = this.maps.get(map); if (found) Object.assign(out, challenges.describe(map, found, values));
    }
    return out;
  }
  loot(mod) { return { items: loot.survey(this.levels()), mine: { ...this.changes[mod]?.[LOOT] } }; }
  // changes: { file: { address: value, or null for the original } }. All or nothing.
  set(mod, changes) {
    const next = structuredClone(this.changes[mod] ?? {});
    for (const [file, values] of Object.entries(changes)) {
      const f = this.key(file), mine = next[f] ??= {};
      for (const [a, v] of Object.entries(values)) {
        if (v === null) { delete mine[a]; continue; }
        if (f === LOOT) { if (!/^\w+\.(count|amount)$/.test(a) || !(v >= 0 && v <= 20)) throw new Error(`"${a}" cannot be ${v}`); mine[a] = Number(v); continue; }
        if (f === CHALLENGES) { mine[a] = challenges.check(a, v); continue; }
        const at = parse(a);
        if (at.attr === 'skip') { if (!find(this.base(f), at.steps)?.attrs.Class || at.steps.at(-2)?.name !== 'Connector' || !['success', 'failure'].includes(v)) throw new Error('only a step of a behaviour tree can be skipped'); mine[a] = v; continue; }
        const { value } = this.lookup(f, at);
        if (value === null) throw new Error(`the game has no value at ${a}`);
        resolve(v, value); // throws when it does not fit
        mine[a] = String(v);
      }
      if (!Object.keys(mine).length) delete next[f];
    }
    if (Object.keys(next).length) this.changes[mod] = next; else delete this.changes[mod];
    this.save();
  }
  forget(mod) { delete this.changes[mod]; this.save(); }
  count(mod) { return Object.values(this.changes[mod] ?? {}).reduce((n, f) => n + Object.keys(f).length, 0); }

  // ---------- writing
  // Brings the game's files in line with the changes of these mods, in this order: a later one wins. Answers { written, problems }.
  apply(mods) {
    const written = [], problems = [], wanted = {};
    for (const mod of mods) for (const [f, values] of Object.entries(this.changes[mod] ?? {})) for (const [a, v] of Object.entries(values)) (wanted[f] ??= {})[a] = { mod, v };
    for (const f of new Set([...Object.keys(wanted), ...Object.keys(this.state)])) {
      if (IN_LEVELS.includes(f) || this.state[f]?.patches) continue;
      try { if (this.write(f, wanted[f], problems)) written.push(f); } catch (e) { problems.push({ file: f, busy: ['EBUSY', 'EPERM', 'EACCES'].includes(e.code), message: e.message }); }
    }
    const [factors, scores] = IN_LEVELS.map((f) => Object.fromEntries(Object.entries(wanted[f] ?? {}).map(([a, { v }]) => [a, v])));
    if (Object.keys(factors).length || Object.keys(scores).length || Object.values(this.state).some((s) => s.patches)) {
      for (const level of this.levels()) try { if (this.writeLevel(level, factors, scores)) written.push(level.name); } catch (e) { problems.push({ file: level.name, busy: ['EBUSY', 'EPERM', 'EACCES'].includes(e.code), message: e.message }); }
    }
    return { written, problems };
  }
  write(f, values, problems) {
    if (!fs.existsSync(this.disk(f))) { delete this.state[f]; this.saveState(); return false; }
    const { bytes, now } = this.original(f), original = sha(bytes);
    let next = bytes;
    if (values) {
      const top = bml.read(bytes); let done = 0; const skips = [];
      for (const [a, { mod, v }] of Object.entries(values)) {
        const { steps, attr } = parse(a);
        if (attr === 'skip') { const e = find(top, steps); if (e) skips.push([e, v]); else problems.push({ file: f, mod, message: `nothing at ${a} any more` }); continue; }
        const { value } = this.lookup(f, { steps, attr }), e = value === null ? null : find(top, steps, true);
        if (!e) { problems.push({ file: f, mod, message: `nothing at ${a} any more` }); continue; }
        const text = resolve(v, value);
        if (attr) e.attrs[attr] = text; else e.text = text;
        done++;
      }
      for (const [e, v] of skips) { e.attrs = { Class: `LegendPlugin.Nodes.Action${v === 'success' ? 'Success' : 'Fail'}` }; e.kids = []; done++; } // last: addresses below one still had to be found
      if (done) next = bml.write(top);
    }
    const hash = sha(next);
    if (hash === original) { // back to how it was
      if (now !== original) replace(this.disk(f), bytes);
      if (this.state[f]) { delete this.state[f]; this.saveState(); fs.rmSync(this.kept(f), { force: true }); }
      return now !== original;
    }
    if (this.state[f]?.original !== original || !fs.existsSync(this.kept(f))) replace(this.kept(f), bytes);
    if (now !== hash) replace(this.disk(f), next);
    if (this.state[f]?.ours !== hash || this.state[f].original !== original) { this.state[f] = { ours: hash, original }; this.saveState(); }
    return now !== hash;
  }

  // ---------- levels: large files, so only the few numbers that differ are written, and their originals are kept in state.json
  levels() {
    const root = path.join(this.data, 'ENV', 'PRODUCTION'), list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
    return [...list(root), ...list(path.join(root, 'DLC')).map((d) => `DLC/${d}`)].map((name) => ({ name, file: path.join(root, name, 'WORLD', 'COMMANDS.PAK') })).filter((l) => fs.existsSync(l.file))
      .map((l) => ({ ...l, read: () => this.levelOriginal(l) }));
  }
  levelOriginal({ name, file }) {
    const bytes = fs.readFileSync(file), patches = this.state[name]?.patches ?? [];
    if (patches.every(([at, original, ours]) => at + 4 <= bytes.length && [original, ours].includes(bytes.readUInt32LE(at)))) for (const [at, original] of patches) bytes.writeUInt32LE(original, at);
    return bytes; // else another tool replaced the file: as it is
  }
  writeLevel(level, factors, scores) {
    const map = Object.keys(scores).length ? challenges.mapOf(level.name) : null;
    const patches = [...(Object.keys(factors).length ? loot.patches(level.read(), factors) : []), ...(map ? challenges.patches(level.read(), map, scores) : [])];
    if (!patches.length && !this.state[level.name]) return false;
    const now = fs.readFileSync(level.file), next = level.read();
    for (const [at, , ours] of patches) next.writeUInt32LE(ours, at);
    const differs = !next.equals(now);
    if (patches.length) { this.state[level.name] = { patches }; this.saveState(); } // first: if the PC stops here, either number is recognised
    if (differs) {
      if (fs.statSync(level.file).nlink > 1) replace(level.file, next); // a link to a mod manager's own copy, which must stay as it is
      else { const h = fs.openSync(level.file, 'r+'); try { for (let at = 0; at < next.length; at += 4096) { const a = next.subarray(at, at + 4096); if (!a.equals(now.subarray(at, at + 4096))) fs.writeSync(h, a, 0, a.length, at); } } finally { fs.closeSync(h); } }
    }
    if (!patches.length) { delete this.state[level.name]; this.saveState(); }
    return differs;
  }
}

module.exports = { GameFiles, LOOT };
