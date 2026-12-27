// What MUTHUR can do: read and write the player's mods, run them, and look at the result. Nothing outside the mods folder is read or written.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, sep } from 'node:path';
import { diff } from './diff.mjs';

const text = (type, description) => ({ type, description });
const PATH = text('string', 'A file in the mods folder, such as my-mod/index.html');
const ID = text('string', "The mod's id");
const tool = (name, description, properties = {}, required = []) => ({ name, description, input_schema: { type: 'object', properties, required, additionalProperties: false } });
export const TOOLS = [
  tool('list_files', 'Lists the files in the mods folder, or in one mod.', { folder: text('string', "A mod's folder. Leave it out for all mods") }),
  tool('read_file', 'Reads a text file.', { path: PATH, from_line: text('integer', 'Start here, counted from 1. Leave it out for the whole file') }, ['path']),
  tool('search_files', 'Finds lines that contain a text, in all mods or in one. Upper and lower case do not matter.', { find: text('string', 'The text to look for'), folder: text('string', "A mod's folder. Leave it out for all mods") }, ['find']),
  tool('write_file', 'Creates a file, or replaces all of its content. The player sees the change first and allows or denies it.', { path: PATH, content: text('string', 'The whole file') }, ['path', 'content']),
  tool('edit_file', 'Replaces one piece of text in a file. The player sees the change first and allows or denies it.',
    { path: PATH, old_text: text('string', 'The exact text to replace. It must be in the file once: include enough of the lines around it'), new_text: text('string', 'What to put there') }, ['path', 'old_text', 'new_text']),
  tool('mods', 'Lists the apps and mods with their state, or changes one: on, off, restart, open or close (its window). Turning a mod on asks the player.',
    { action: { type: 'string', enum: ['list', 'on', 'off', 'restart', 'open', 'close'] }, id: ID }, ['action']),
  tool('log', 'The newest lines that mods printed, with crashes and errors from pages.', { id: text('string', "Only this mod's lines. Leave it out for all mods") }),
  tool('look', "The text in an app's open window, and a picture of the window.", { id: ID }, ['id']),
  tool('game', 'What the game says right now: state, level, player, the nearest Alien.'),
];

// What is wrong with a call's input, or null. The API does not check inputs that it streams.
export function mistake(name, input) {
  const schema = TOOLS.find((t) => t.name === name)?.input_schema;
  if (!schema) return `there is no tool called ${name}`;
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return 'the input must be an object';
  for (const r of schema.required) if (input[r] === undefined) return `"${r}" is missing`;
  for (const [k, v] of Object.entries(input)) {
    const p = schema.properties[k];
    if (!p) return `"${k}" is not an input of ${name}`;
    if (p.type === 'integer' ? !Number.isInteger(v) : typeof v !== p.type) return `"${k}" must be of the type ${p.type}`;
    if (p.enum && !p.enum.includes(v)) return `"${k}" must be one of ${p.enum.join(', ')}`;
  }
  return null;
}

const WRITABLE = ['.html', '.css', '.js', '.mjs', '.cjs', '.json', '.md', '.txt', '.svg'];
const BIG = 400_000, SHOWN = 60_000; // characters
const hash = (s) => createHash('sha256').update(s).digest('hex');
const plain = (s) => s.replaceAll('\r\n', '\n');

// A path inside root. Refuses everything that could lead out of it, links included.
export function inside(root, given = '') {
  const parts = String(given).replaceAll('\\', '/').split('/').filter((p) => p && p !== '.');
  for (const p of parts) {
    if (!/^[\p{L}\p{N}_.][\p{L}\p{N}_ .()+-]*$/u.test(p) || /[. ]$/.test(p) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p)) throw new Error(`"${given}" is not a path in the mods folder. Use paths like my-mod/index.html`);
    if (/^(node_modules|\.git)$/i.test(p)) throw new Error(`${p} is off limits`);
  }
  const full = join(root, ...parts);
  let there = full;
  while (!existsSync(there)) there = dirname(there);
  const real = realpathSync(there), home = realpathSync(root);
  if (real !== home && !real.startsWith(home + sep)) throw new Error(`"${given}" leads out of the mods folder`);
  return full;
}

// ask: DryDock (host/desk.js). reading(): what the game says. confirm(card): resolves with false, true or 'all'. changed(change): a file was written.
export class Toolbox {
  constructor({ root, ask, reading, confirm, changed }) { Object.assign(this, { root, ask, reading, confirm, changed }); this.trust = false; this.wrote = 0; mkdirSync(root, { recursive: true }); }

  // Runs one call. Resolves with a list of { type: 'text', text } and { type: 'image', data }.
  async run(name, input) {
    const wrong = mistake(name, input);
    if (wrong) throw new Error(wrong);
    const out = await this[name](input);
    return Array.isArray(out) ? out : [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 1) }];
  }

  files(folder) { // [path, full path] of every file, without what is off limits
    const out = [];
    const walk = (dir, name) => {
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (out.length >= 500 || d.isSymbolicLink() || ['node_modules', '.git'].includes(d.name.toLowerCase())) continue;
        const path = name ? `${name}/${d.name}` : d.name;
        if (d.isDirectory()) walk(join(dir, d.name), path); else out.push([path, join(dir, d.name)]);
      }
    };
    const start = inside(this.root, folder);
    if (!existsSync(start) || !lstatSync(start).isDirectory()) throw new Error(`there is no folder "${folder}"`);
    walk(start, folder ? String(folder).replaceAll('\\', '/').replace(/\/+$/, '') : '');
    return out;
  }
  readText(path) {
    const file = inside(this.root, path);
    if (!existsSync(file)) return null;
    if (!statSync(file).isFile()) throw new Error(`${path} is a folder`);
    if (statSync(file).size > BIG) throw new Error(`${path} is too big`);
    const raw = readFileSync(file, 'utf8');
    if (raw.includes('\0')) throw new Error(`${path} is not a text file`);
    return raw;
  }

  list_files({ folder }) { const all = this.files(folder); return all.length ? all.map(([p, f]) => `${p}  ${statSync(f).size} bytes`).join('\n') : 'No files yet.'; }
  read_file({ path, from_line = 1 }) {
    const raw = this.readText(path);
    if (raw === null) throw new Error(`there is no file "${path}"`);
    const all = plain(raw).split('\n').slice(Math.max(0, from_line - 1)).join('\n');
    if (all.length <= SHOWN) return all || '(empty)';
    const part = all.slice(0, all.lastIndexOf('\n', SHOWN) + 1 || SHOWN);
    return `${part}\n[Cut here. Read on with from_line ${Math.max(1, from_line) + part.split('\n').length - 1}]`;
  }
  search_files({ find, folder }) {
    if (!find) throw new Error('"find" is empty');
    const hits = [];
    for (const [path, file] of this.files(folder)) {
      if (!WRITABLE.includes(extname(path).toLowerCase()) || statSync(file).size > BIG) continue;
      plain(readFileSync(file, 'utf8')).split('\n').forEach((line, i) => { if (hits.length < 100 && line.toLowerCase().includes(find.toLowerCase())) hits.push(`${path}:${i + 1}: ${line.trim().slice(0, 200)}`); });
    }
    return hits.join('\n') || 'Nothing found.';
  }

  write_file({ path, content }) { return this.change(path, () => plain(content)); }
  edit_file({ path, old_text, new_text }) {
    return this.change(path, (before) => {
      if (before === null) throw new Error(`there is no file "${path}"`);
      const old = plain(old_text), count = old ? before.split(old).length - 1 : 0;
      if (count !== 1) throw new Error(count ? `old_text is in the file ${count} times. Include more of the lines around it` : 'old_text is not in the file. Read it again');
      return before.replace(old, () => plain(new_text));
    });
  }
  async change(path, make) {
    const file = inside(this.root, path), name = file.slice(this.root.length + 1).replaceAll('\\', '/');
    if (!name.includes('/')) throw new Error("put it in the mod's own folder, such as my-mod/index.html");
    if (!WRITABLE.includes(extname(name).toLowerCase())) throw new Error(`only these kinds of files can be written: ${WRITABLE.join(' ')}`);
    const raw = this.readText(path), before = raw === null ? null : plain(raw), after = make(before);
    if (after.length > BIG) throw new Error('that is too big for one file');
    if (after === before) return 'The file already says exactly that.';
    if (!this.trust) {
      const yes = await this.confirm({ kind: 'change', file: name, created: before === null, ...diff(before ?? '', after) });
      if (!yes) return 'The player did not allow this change. Do not try it another way. Ask what they want instead.';
      if (yes === 'all') this.trust = true;
      if (this.readText(path) !== raw) throw new Error('the file changed in the meantime. Read it again');
    }
    const written = raw?.includes('\r\n') ? after.replaceAll('\n', '\r\n') : after;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, written);
    this.wrote = Date.now();
    this.changed({ file: name, created: raw === null, before: raw, after: hash(written) });
    return raw === null ? 'Created.' : 'Changed.';
  }
  undo({ file, created, before, after }) { // what changed() was told
    const full = inside(this.root, file);
    if (!existsSync(full) || hash(readFileSync(full, 'utf8')) !== after) throw new Error(`${file} was changed again after this. Undo the newest change first.`);
    if (!created) { writeFileSync(full, before); return; }
    rmSync(full);
    for (let dir = dirname(full); dir !== this.root; dir = dirname(dir)) try { rmdirSync(dir); } catch { break; } // folders it leaves empty
  }

  // DryDock needs a moment to load what was just written.
  async settled() { const left = this.wrote + 1800 - Date.now(); if (left > 0) await new Promise((r) => setTimeout(r, left)); }
  async mods({ action, id }) {
    await this.settled();
    const { apps, broken } = await this.ask('list');
    const row = (a) => ({ id: a.id, name: a.name, version: a.version, comesWithDryDock: a.builtin, nodeMod: a.node, window: a.hud ? 'HUD' : a.window ? (a.open ? 'open' : 'closed') : 'none', on: a.on, ...(a.node && a.on && { status: a.status }), ...(a.error && { error: a.error }) });
    if (action === 'list') return { apps: apps.map(row), ...(broken.length && { cannotBeRead: broken }) };
    const a = apps.find((x) => x.id === id);
    if (!a) throw new Error(id ? `there is no mod "${id}"${broken.length ? `. These folders cannot be read: ${JSON.stringify(broken)}` : ''}` : '"id" is missing');
    if (id === 'muthur') throw new Error('that is you');
    if (action === 'on' && !a.on && !(await this.confirm({ kind: 'on', name: a.name, node: a.node }))) return 'The player did not want it on. Ask what they want instead.';
    if (!(await this.ask(action, id))) return `That is not possible for ${a.name} as it is now: ${JSON.stringify(row(a))}`;
    await new Promise((r) => setTimeout(r, 1200)); // long enough to see it crash
    return row((await this.ask('list')).apps.find((x) => x.id === id));
  }
  async log({ id }) {
    await this.settled();
    const lines = (await this.ask('log')).filter((l) => !id || l.id === id).slice(-80);
    return lines.map((l) => `${new Date(l.time).toTimeString().slice(0, 8)} [${l.id}] ${l.level === 'info' ? '' : `${l.level}: `}${l.text}`).join('\n') || 'Nothing in the log.';
  }
  async look({ id }) {
    await this.settled();
    const { text, picture } = await this.ask('look', id);
    return [{ type: 'text', text: text || '(no text)' }, ...(picture ? [{ type: 'image', data: picture }] : [])];
  }
  game() { return this.reading() ?? 'null: the game is not running, or DryDock cannot read this release of it'; }
}
