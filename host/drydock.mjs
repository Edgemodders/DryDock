// What a Node mod gets from `import { game, files, page, notify, mod } from 'drydock'`. See docs/mods.md.
const host = globalThis[Symbol.for('drydock.mod')];
if (!host) throw new Error("'drydock' only works inside a DryDock mod");
const call = (fns, ...args) => { for (const fn of [...fns]) fn(...args); };

// ---- the game: reading only
const onGame = { update: new Set(), state: new Set(), level: new Set() };
let now = null;
export const game = {
  get now() { return now; }, // the newest reading, or null while the game is not there
  // 'update' (game), four times a second. 'state' (state, before) and 'level' (level, before), when they change.
  on(event, fn) {
    if (!onGame[event]) throw new Error(`game.on knows ${Object.keys(onGame).join(', ')}, not "${event}"`);
    onGame[event].add(fn);
    return () => onGame[event].delete(fn);
  },
};

// ---- this mod's own window
const onPage = new Set();
let early = []; // what the page sent before this mod had a page.on
export const page = {
  send: (data) => host.send({ t: 'page', data }), // the page gets { event: 'mod', data }
  on(fn) {
    if (early && !onPage.size) setImmediate(() => { const all = early; early = null; for (const data of all) call(onPage, data); }); // once the mod's own code has run
    onPage.add(fn); return () => onPage.delete(fn); // what the page sent with drydock.send(data)
  },
  open: () => host.send({ t: 'open', open: true }),
  close: () => host.send({ t: 'open', open: false }),
};

// A short message at the top of the screen, seen while playing. tone: ok, warn or danger.
export const notify = (text, { title = '', tone = '', seconds = 6 } = {}) => host.send({ t: 'notify', text: String(text), title: String(title), tone, seconds });

// id, folder: this mod's files. data: a folder for what it saves; it stays when the mod is updated.
export const mod = Object.freeze({ id: host.id, folder: host.folder, data: host.data });

// For built-in mods only: asks DryDock something (host/desk.js).
const asked = new Map(); let next = 1;
export const ask = (what, ...args) => new Promise((resolve, reject) => { const n = next++; asked.set(n, { resolve, reject }); host.send({ t: 'ask', n, what, args }); });

// The game's own settings files. See docs/files.md.
export const files = Object.freeze(Object.fromEntries(['get', 'set', 'tree', 'loot', 'reset', 'status'].map((what) => [what, (...args) => ask('files', what, ...args)])));

host.listen((m) => {
  if (m.t === 'answer') { const a = asked.get(m.n); asked.delete(m.n); if (m.error === undefined) a?.resolve(m.value); else a?.reject(new Error(m.error)); return; }
  if (m.t === 'page') { if (!early) call(onPage, m.data); else if (early.length < 100) early.push(m.data); }
  if (m.t !== 'game') return;
  const before = now;
  now = m.game;
  if (now?.state !== before?.state) call(onGame.state, now?.state ?? null, before?.state ?? null);
  if (now?.level !== before?.level) call(onGame.level, now?.level ?? null, before?.level ?? null);
  call(onGame.update, now);
});
