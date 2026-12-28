// MUTHUR: keeps the chats, runs a turn on the engine the player picked, and shows it all in the window (app.js).
import { ask, game, mod, notify, page } from 'drydock';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as claude from './claude.mjs';
import { OpenCode } from './opencode.mjs';
import { TOOLS, Toolbox } from './tools.mjs';

const { mine, docs, data: own } = await ask('folders');
const testing = !!process.env.DRYDOCK_DATA; // DryDock's own tests put stand-ins in the engines' place
const CHATS = join(mod.data, 'chats'), SETTINGS = join(mod.data, 'settings.json');
mkdirSync(CHATS, { recursive: true });
const readJson = (file, fallback) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
function writeJson(file, value) { // as host/replace.js: Windows refuses for a moment while another program reads the file
  writeFileSync(`${file}.new`, JSON.stringify(value));
  for (let left = 50; ; left--) {
    try { renameSync(`${file}.new`, file); return; } catch (e) { if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
  }
}

const settings = { model: claude.MODELS[0].id, ...readJson(SETTINGS, {}) };
const opencode = new OpenCode({ folder: join(mod.data, 'opencode'), tools: TOOLS, command: testing && process.env.DRYDOCK_OPENCODE ? JSON.parse(process.env.DRYDOCK_OPENCODE) : null });
const isFree = (model) => model.startsWith('opencode/');
let hasKey = !!(await ask('key')), badKey = false, fetching = null;
let running = null; // the turn under way: an AbortController
let doing = '';

// ---------- the chat ----------
// events: what the window shows. messages: Claude's history. session: OpenCode's. system and tools stay as they were when the chat began.
const newChat = () => ({ id: `${Date.now()}`, title: '', cost: 0, free: null, events: [], messages: [], session: null, system: null, tools: null, trust: false });
let chat = newChat(), notes = [];
const saveChat = () => { if (chat.events.length) writeJson(join(CHATS, `${chat.id}.json`), { ...chat, updated: Date.now() }); };
const chatFiles = () => readdirSync(CHATS).filter((f) => /^\d+\.json$/.test(f)).sort((a, b) => parseInt(b) - parseInt(a));
const add = (event) => { chat.events.push(event); page.send({ t: 'event', n: chat.events.length - 1, event: shown(event) }); return event; };
const change = (event, more) => { Object.assign(event, more); page.send({ t: 'change', n: chat.events.indexOf(event), event: shown(event) }); };
const shown = ({ undo, ...event }) => event; // the page does not need the file as it was

const status = () => page.send({ t: 'status', busy: !!running, doing, hasKey, badKey, model: settings.model, effect: settings.effect === true, cost: chat.cost, free: chat.free, title: chat.title,
  claude: claude.MODELS, opencode: { there: opencode.there(), models: opencode.models, problem: opencode.problem, fetching } });
const everything = () => { page.send({ t: 'chat', events: chat.events.map(shown) }); status(); };

// ---------- questions to the player ----------
let waiting = null; // { event, resolve }
function confirm(card) {
  const event = add({ type: 'ask', ...card, answer: null });
  return new Promise((resolve) => {
    waiting = { event, resolve };
    setDoing('Waiting for you'); tell('It has a question for you.');
  });
}
function answered(answer) {
  if (!waiting) return;
  const { event, resolve } = waiting; waiting = null;
  change(event, { answer: { all: 'Allowed, and every later change in this chat', yes: 'Allowed', no: 'Denied', stop: 'Not answered' }[answer] });
  if (answer === 'all') chat.trust = true;
  setDoing('Working'); saveChat();
  resolve(answer === 'all' ? 'all' : answer === 'yes');
}
const setDoing = (text) => { if (text === doing) return; doing = text; page.send({ t: 'doing', text }); };
async function tell(text) { if (!(await ask('seen').catch(() => true))) notify(text, { title: 'MUTHUR', seconds: 8 }); } // only when the player cannot see the window

const tools = new Toolbox({ root: mine, ask, reading: () => game.now, confirm, changed: (undo) => add({ type: 'changed', file: undo.file, created: undo.created, undone: false, undo }) });

// What the player reads about a call, in place of its input.
const brief = (name, i) => ({ list_files: ['Looking at the files', i.folder], read_file: ['Reading', i.path], search_files: ['Searching for', i.find], write_file: ['Writing', i.path], edit_file: ['Changing', i.path], mods: [{ list: 'Looking at the mods', on: 'Turning on', off: 'Turning off', restart: 'Restarting', open: 'Opening', close: 'Closing' }[i.action] ?? 'Mods', i.id], log: ['Reading the log', i.id], look: ['Looking at the window of', i.id], game: ['Asking the game', ''] }[name] ?? [String(name), ''])
  .filter(Boolean).map((s) => String(s).slice(0, 200)).join(' ');
async function run(name, input) {
  const event = add({ type: 'tool', text: brief(name, input ?? {}), error: null });
  setDoing(event.text);
  try { return { failed: false, blocks: await tools.run(name, input) }; } catch (e) { change(event, { error: e.message }); return { failed: true, blocks: [{ type: 'text', text: `Error: ${e.message}` }] }; } finally { setDoing('Thinking'); }
}

// ---------- a turn ----------
const briefing = () => ['briefing.md', ...['apps.md', 'mods.md', 'files.md', 'themes.md'].map((f) => join(docs, f))].map((f, i) => (i ? readFileSync(f, 'utf8').replace(/^---[\s\S]*?---\s*/, '') : readFileSync(join(mod.folder, f), 'utf8'))).join('\n\n---\n\n');

async function turn(text) {
  if (running || !text.trim()) return;
  const free = isFree(settings.model), key = free ? null : await ask('key');
  if (!free && !key) { hasKey = false; status(); page.send({ t: 'pick' }); return; }
  if (free && !opencode.there()) { page.send({ t: 'pick' }); return; }
  if (chat.free !== null && chat.free !== free) fresh(); // the other engine does not know what was said
  if (chat.free === null) Object.assign(chat, { free, system: briefing(), tools: TOOLS, title: text.trim().replace(/\s+/g, ' ').slice(0, 70) });
  running = new AbortController();
  running.signal.addEventListener('abort', () => answered('stop'));
  tools.trust = chat.trust;
  add({ type: 'user', text: text.trim() });
  setDoing('Thinking'); status(); saveChat();
  const full = [...notes.map((n) => `(${n})`), text.trim()].join('\n'); notes = [];
  let said = null;
  const say = {
    text: () => { said = null; }, note: (t) => add({ type: 'note', text: t }), doing: setDoing,
    more: (t) => { if (!said) said = add({ type: 'text', text: t }); else { said.text += t; page.send({ t: 'more', n: chat.events.indexOf(said), text: t }); } },
    spent: (dollars, size) => {
      chat.cost += dollars; spent += dollars; status();
      if (size > 200_000 && !chat.long) { chat.long = true; add({ type: 'note', text: 'This chat has become long, so every answer costs more. A new chat is cheaper.' }); }
    },
  };
  let problem = null, spent = 0;
  try {
    if (free) {
      const r = await opencode.turn({ model: settings.model, system: chat.system, session: chat.session, text: full, signal: running.signal, say, run });
      chat.session = r.session ?? chat.session; problem = r.problem;
    } else {
      chat.messages.push({ role: 'user', content: [{ type: 'text', text: full }] });
      problem = await claude.turn({ key, url: testing ? process.env.DRYDOCK_ANTHROPIC : undefined, model: settings.model, system: chat.system, tools: chat.tools, messages: chat.messages, signal: running.signal, say, run });
      badKey = false;
    }
  } catch (e) { problem = (key ? e.message.replaceAll(key, '***') : e.message); badKey = !!e.badKey; console.warn(problem); }
  const stopped = running.signal.aborted;
  running = null; doing = '';
  add({ type: 'end', problem: stopped ? null : problem, stopped, cost: spent });
  saveChat(); status();
  if (!stopped) tell(problem ? 'It could not finish. Its window says why.' : 'It is done.');
}

// ---------- what the window asks for ----------
function fresh() { saveChat(); chat = newChat(); notes = []; everything(); }
function openChat(id) {
  const saved = readJson(join(CHATS, `${id}.json`), null);
  if (!saved) return;
  saveChat(); chat = { ...newChat(), ...saved }; notes = [];
  for (const e of chat.events) if (e.type === 'ask' && !e.answer) e.answer = 'Not answered';
  if (isFree(settings.model) !== chat.free) pick(chat.free ? opencode.models[0]?.id ?? 'opencode/big-pickle' : claude.MODELS[0].id);
  everything();
}
function pick(model) { settings.model = model; writeJson(SETTINGS, settings); status(); }
async function findModels() {
  if (!opencode.there()) return;
  try { opencode.problem = null; await opencode.list(); } catch (e) { opencode.problem = e.message; }
  status();
}
const actions = {
  hello: () => { everything(); if (!opencode.models.length) findModels(); },
  ask: ({ text }) => turn(String(text)),
  answer: ({ answer }) => answered(['yes', 'all'].includes(answer) ? answer : 'no'),
  stop: () => running?.abort(),
  new: () => { if (!running) fresh(); },
  chats: () => page.send({ t: 'chats', now: chat.id, chats: chatFiles().slice(0, 100).map((f) => readJson(join(CHATS, f), null)).filter(Boolean).map(({ id, title, updated, cost, free }) => ({ id, title, updated, cost, free })) }),
  open: ({ id }) => { if (!running && /^\d+$/.test(id)) openChat(id); },
  remove: ({ id }) => { if (/^\d+$/.test(id) && id !== chat.id) rmSync(join(CHATS, `${id}.json`), { force: true }); actions.chats(); },
  model: ({ model }) => { if (!running && [...claude.MODELS, ...opencode.models].some((m) => m.id === model)) pick(model); },
  effect: ({ on }) => { settings.effect = on === true; writeJson(SETTINGS, settings); status(); },
  undo: ({ n }) => {
    const e = chat.events[n];
    if (running || e?.type !== 'changed' || e.undone) return;
    tools.undo(e.undo); change(e, { undone: true });
    notes.push(`The player undid your change to ${e.file}. ${e.created ? 'The file is gone again.' : 'It is as it was before.'}`); saveChat();
  },
  'paste key': async () => { await ask('pasteKey'); hasKey = true; badKey = false; if (isFree(settings.model) && !chat.events.length) settings.model = claude.MODELS[0].id; pick(settings.model); },
  'forget key': async () => { await ask('forgetKey'); hasKey = false; status(); },
  'get opencode': async () => {
    if (fetching) return;
    fetching = { got: 0, total: 0 }; opencode.problem = null; status();
    try { await opencode.get((got, total) => { fetching = { got, total }; status(); }); fetching = { checking: true }; status(); await findModels(); } catch (e) { opencode.problem = e.message; console.warn(e.message); } finally { fetching = null; status(); }
  },
};
page.on(async (m) => {
  try { if (Object.hasOwn(actions, m?.t)) await actions[m.t](m); } catch (e) { page.send({ t: 'problem', text: e.message }); }
});

const newest = chatFiles()[0]; // the last chat comes back
if (newest) openChat(newest.slice(0, -5));
