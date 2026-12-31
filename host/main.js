// DryDock host: shows apps (web pages) as windows inside the game. The core only does windows, themes, Node mods and the link;
// everything a player sees, the launcher included, is an app.
'use strict';
const { app, BrowserWindow, ipcMain, protocol, Tray, Menu, shell, systemPreferences, utilityProcess, clipboard, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { net } = require('electron');
const { Link, TYPE } = require('./link');
const { Themes, DEFAULT } = require('./themes');
const { findApps, fileInside } = require('./apps');
const { keyEvent, mouseEvents, moved, sameTop } = require('./input');
const { TrayIcon } = require('./tray');
const { Mods } = require('./mods');
const { Files, findGame } = require('./files');
const makeDesk = require('./desk');
const replaceFile = require('./replace');
const { Updates } = require('./update');

const VERSION = require('./package.json').version;
const ROOT = path.join(__dirname, '..');
const windowed = process.argv.includes('--window'); // ordinary desktop windows, for making apps without the game
const only = process.argv.find((a) => a.startsWith('--open='))?.slice(7).split(','); // open just these apps
const fromGame = process.argv.includes('--from-game'); // the plugin started it: it goes when the game goes
const FPS = 60;
const SITE = 'https://aliendrydock.ai/';

if (process.env.DRYDOCK_DATA) app.setPath('userData', process.env.DRYDOCK_DATA); // tests keep their own settings
const DATA = app.getPath('userData');
protocol.registerSchemesAsPrivileged([{ scheme: 'drydock', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!process.env.DRYDOCK_PIPE && !app.requestSingleInstanceLock()) app.exit(0); // one is running already
app.on('second-instance', (event, argv) => { if (!argv.includes('--from-game')) tray?.say('DryDock is already running', 'Its icon is here, beside the clock.'); });

const logFile = path.join(DATA, 'host.log'); // this session only
try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(logFile, ''); } catch { /* the console still has it */ }
const log = (text) => {
  const line = `${new Date().toTimeString().slice(0, 8)}  ${text}`;
  console.log(line);
  try { fs.appendFileSync(logFile, `${line}\n`); } catch { /* same */ }
};

// ---------- settings ----------
const settingsFile = path.join(DATA, 'settings.json');
let settings = {};
try { settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch { /* first start */ }
settings = { theme: DEFAULT, open: {}, on: {}, places: {}, pinned: {}, rolled: {}, ...settings }; // all but the theme: by app id
function saveSettings() {
  fs.mkdirSync(DATA, { recursive: true });
  replaceFile(settingsFile, JSON.stringify(settings, null, 2));
}

// ---------- themes and apps ----------
const themeFolders = [path.join(ROOT, 'themes'), path.join(DATA, 'themes')];
const themes = new Themes(themeFolders, log);
const themeId = () => (themes.has(settings.theme) ? settings.theme : DEFAULT);
const MINE = path.join(DATA, 'apps'); // the player's own apps and mods
const appFolders = [{ folder: path.join(ROOT, 'apps'), builtin: true }, { folder: MINE, builtin: false }];
let broken = []; // folders whose drydock-app.json does not work: { name, dir, message }
function readApps() { broken = []; return findApps(appFolders, (text, problem) => { log(text); broken.push(problem); }); }
let apps = readApps();
// A Node mod can do anything on the PC, so one that did not come with DryDock runs only after the player switched it on.
const isOn = (a) => (a.main && !a.builtin ? settings.on[a.id] === 'node' : !!(settings.on[a.id] ?? true)); // 'node': the player agreed to its Node code, not only to its page
let tray = null;
const toBuiltin = (message) => { for (const w of windows.values()) if (w.app.builtin && !w.win.isDestroyed()) w.win.webContents.send('drydock', message); };
const toAll = (message) => { for (const w of windows.values()) if (!w.win.isDestroyed()) w.win.webContents.send('drydock', message); };
// A theme's small lamps blink when the player says so; until then, when Windows' animation effects are on.
const blink = () => settings.blink ?? !systemPreferences.getAnimationSettings().prefersReducedMotion;
const themeCss = () => themes.css(themeId(), blink());
const sendTheme = () => toAll({ event: 'theme', id: themeId(), css: themeCss() });
function setTheme(id) {
  if (!themes.has(id)) return false;
  settings.theme = id; saveSettings(); sendTheme(); sendState();
  tray?.refresh();
  log(`Theme: ${id}`);
  return true;
}
function setBlink(on) {
  settings.blink = on; saveSettings(); sendState(); sendTheme();
  tray?.refresh();
  return true;
}
// Saving a theme file changes every open window at once.
for (const folder of themeFolders) {
  let timer;
  try { fs.watch(folder, () => { clearTimeout(timer); timer = setTimeout(() => { themes.load(); sendTheme(); }, 150); }); } catch { /* no such folder */ }
}

// ---------- state for the pages ----------
let screen = null;
let stats = null;
const link = new Link(process.env.DRYDOCK_PIPE || '\\\\.\\pipe\\drydock-overlay');
const state = () => ({ version: VERSION, connected: link.connected, screen, stats, theme: themeId(), blink: blink(), pictures: gpu ? 'gpu' : 'plain' });
const sendState = () => { toAll({ event: 'state', state: state() }); };
let game = null; // what the game last said it is doing
function setGame(g) { game = g; toAll({ event: 'game', game }); mods.setGame(game); if (unsaid.length) sayNews(); }

// ---------- Node mods ----------
let fresh = []; // log lines the windows have not been sent yet
const mods = new Mods({
  fork: (file, args, options) => utilityProcess.fork(file, args, options),
  logFile: path.join(DATA, 'mods.log'), dataRoot: path.join(DATA, 'data'),
  onChange: () => appsChanged(),
  onLog: (line) => { if (!fresh.length) setTimeout(() => { toBuiltin({ event: 'log', lines: fresh }); fresh = []; }, 100); fresh.push(line); },
  onMessage: (id, m) => {
    const w = windowOf(id);
    if (m.t === 'page') w?.win.webContents.send('drydock', { event: 'mod', data: m.data });
    else if (m.t === 'open') setOpen(id, m.open === true);
    else if (m.t === 'ask') answer(id, m);
    else if (m.t === 'notify') notice({ from: apps.get(id)?.name ?? id, title: m.title, text: m.text, tone: m.tone, seconds: m.seconds });
  },
});
// Any mod may change the game's settings files, as itself. Built-in mods may ask for more (desk.js).
async function answer(id, { n, what, args }) {
  try {
    if (what === 'files') { mods.send(id, { t: 'answer', n, value: await files.run(id, args[0], args.slice(1)) }); return; }
    if (!apps.get(id)?.builtin || !Object.hasOwn(desk, what)) throw new Error('only built-in mods can do this');
    mods.send(id, { t: 'answer', n, value: await desk[what](...args) });
  } catch (e) { mods.send(id, { t: 'answer', n, error: e.message }); }
}
// Mods' changes to the game's settings files. A mod that is off has none in them.
// The switch that keeps the game from saving (plugin/src/saves.cpp). The plugin has the switch; this is what it last said. null: no game.
let saves = null, savesTold = 0;
function setSaves(s) {
  if (s && s.kept > (saves?.kept ?? 0) && Date.now() - savesTold > 10_000) { savesTold = Date.now(); notice({ from: 'DryDock', title: 'Not saved', text: `The game wanted to save (${s.last}). Nothing was written, because its saving is off.`, tone: 'warn' }); }
  saves = s; toAll({ event: 'saves', saves });
}
let gameSince = fromGame ? Date.now() : 0;
const files = new Files({
  game: process.env.DRYDOCK_GAME || findGame(__dirname), store: path.join(DATA, 'game-files'), log,
  active: () => [...apps.values()].filter(isOn).map((a) => a.id), connected: () => gameSince,
  onChange: () => { for (const w of windows.values()) if (!w.win.isDestroyed()) w.win.webContents.send('drydock', { event: 'files', files: files.status(w.app.id) }); appsChanged(); holdScores(); },
});
// Scores from a changed game stay off the online leaderboards. The plugin keeps to it until the game closes, for the game may have read the changed files already.
let alien = null; // what the plugin last said about the orders for the Alien (plugin/src/alien.cpp). null: no game
const setAlien = (a) => { alien = a; toAll({ event: 'alien', alien }); };
// The X-ray (plugin/src/xray.cpp) works with its window closed too, so what the player set is kept here and told to each game that starts.
const XRAY = { enabled: false, key: 0x58, pad: 1, hold: true, seconds: 30, free: false, noise: 10 }; // the X key, and up on the D-pad: the game leaves both free. noise: how near an Alien hears it come on, in metres
const FITS = { enabled: (v) => typeof v === 'boolean', hold: (v) => typeof v === 'boolean', free: (v) => typeof v === 'boolean', key: (v) => Number.isInteger(v) && v >= 0 && v < 255, pad: (v) => Number.isInteger(v) && v >= 0 && v <= 0x3FFFF, seconds: (v) => Number.isFinite(v) && v >= 1 && v <= 3600, noise: (v) => Number.isFinite(v) && v >= 0 && v <= 100 };
const fitting = (o, fits = FITS) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => Object.hasOwn(fits, k) && fits[k](v)));
let xray = null; // what the plugin last said about it. null: no game
const xrayNow = () => ({ event: 'xray', set: { ...XRAY, ...fitting(settings.xray) }, xray });
const setXray = (x) => { xray = x; toBuiltin(xrayNow()); };
const tellXray = () => link.json({ cmd: 'xray', do: 'set', ...xrayNow().set });
// The Alien's habit to crawl (the Alien app's page "Crawling") is kept here for the same reason. chance and aware are percent, seconds how long.
const CRAWL = { enabled: false, chance: 50, seconds: 20, aware: 100 }, percent = (v) => Number.isInteger(v) && v >= 0 && v <= 100;
const CRAWL_FITS = { enabled: FITS.enabled, chance: percent, aware: percent, seconds: (v) => Number.isFinite(v) && v >= 1 && v <= 600 };
const crawlNow = () => ({ event: 'crawling', set: { ...CRAWL, ...fitting(settings.crawl, CRAWL_FITS) } });
const tellCrawl = () => { const { set } = crawlNow(); link.json({ cmd: 'alien', do: 'habit', ...set, enabled: set.enabled && isOn(apps.get('alien')) }); }; // an app that was turned off changes nothing
// And so is what it fights and what stuns it (the page "Fighting"). stun: 0 as the game has it, 1 each hit with the shotgun, 2 none. saves: one stun for each save station used.
const FIGHT = { androids: false, stun: 0, saves: false, seconds: 3 }, FIGHT_FITS = { androids: FITS.enabled, stun: (v) => [0, 1, 2].includes(v), saves: FITS.enabled, seconds: (v) => Number.isFinite(v) && v >= 1 && v <= 60 };
const fightNow = () => ({ event: 'fighting', set: { ...FIGHT, ...fitting(settings.fight, FIGHT_FITS) } });
const tellFight = () => link.json({ cmd: 'alien', do: 'fight', ...(isOn(apps.get('alien')) ? fightNow().set : FIGHT) });
let scoresHeld = false;
function holdScores() { if (!scoresHeld && link.connected && files.changed()) { scoresHeld = true; link.json({ cmd: 'scores' }); } }
const appsChanged = () => setImmediate(() => { toAll({ event: 'apps' }); tray?.refresh(); });

// A newer DryDock (update.js). Only a DryDock that came as a download looks for one; tests bring their own GitHub.
const standIn = process.env.DRYDOCK_DATA && /^http:\/\/127\.0\.0\.1:\d+\/$/.exec(process.env.DRYDOCK_RELEASES)?.[0];
let updates = null, comeBack = false, unsaid = []; // unsaid: news for the player while the game is still starting
if (!windowed && app.isPackaged && (standIn || !process.env.DRYDOCK_DATA)) {
  const folder = path.join(ROOT, '..', '..', '..', '..'); // <game>/scripts/DryDock/host/resources
  settings.updates = { ...settings.updates };
  updates = new Updates({
    version: VERSION, folder: path.join(DATA, 'update'), game: ['AI.exe', 'scripts/DryDock.asi', 'scripts/DryDock/host/DryDock.exe'].every((f) => fs.existsSync(path.join(folder, f))) ? folder : null, standIn,
    saved: settings.updates, save: saveSettings, fetch: (...a) => net.fetch(...a), log, onChange: () => { toBuiltin(updateNow()); tray?.refresh(); },
    tell: (title, text, tone) => { unsaid.push({ from: 'DryDock', title, text, tone, seconds: 12 }); sayNews(); },
  });
}
const updateNow = () => ({ event: 'update', update: updates && { ...updates.now(), connected: link.connected } });
function sayNews() {
  if (link.connected ? !['menu', 'playing'].includes(game?.state) : fromGame) return; // nobody looks at a loading screen
  for (const n of unsaid.splice(0)) if (link.connected) notice(n); else tray?.say(n.title, n.text);
}

// Short messages at the top of the screen, shown by an app of their own that is open only while there are any.
const NOTICES = 'notices';
let notices = [];
function notice(n) {
  notices.push({ from: String(n.from).slice(0, 60), title: String(n.title ?? '').slice(0, 80), text: String(n.text).slice(0, 400), tone: ['ok', 'warn', 'danger'].includes(n.tone) ? n.tone : '', seconds: Math.min(60, Math.max(1, Number(n.seconds) || 6)) });
  notices = notices.slice(-10);
  const w = windowOf(NOTICES);
  if (!w) { if (apps.has(NOTICES)) openApp(apps.get(NOTICES)); } else if (!w.win.webContents.isLoading()) sendNotices(w);
}
function sendNotices(w) { for (const n of notices) w.win.webContents.send('drydock', { event: 'notice', notice: n }); notices = []; }

// The player's switch in the Mod Manager: off means no process and no window.
function setOn(id, on) {
  const a = apps.get(id);
  if (!a || a.hidden || (a.builtin && !a.main && !a.changesGame)) return false;
  settings.on[id] = on && a.main ? 'node' : on; saveSettings();
  log(`${a.name} is ${on ? 'on' : 'off'}`);
  if (on) startApp(a, true); else { mods.stop(id); windowOf(id)?.win.close(); }
  files.soon(); if (id === 'alien') { tellCrawl(); tellFight(); }
  appsChanged();
  return true;
}
function startApp(a, now = false) {
  if (!isOn(a)) return;
  if (a.main) mods.start(a);
  if (now || (settings.open[a.id] ?? (a.open || !!a.window?.hud))) openApp(a);
}

// Hot reload: a changed file restarts its mod and loads its page again; new and removed folders are noticed too.
let changedFolders = new Set(), reloadTimer;
function onFile(root, file) {
  const [name, next] = String(file ?? '').split(/[\\/]/);
  if (!name || next === 'node_modules' || next === '.git') return;
  changedFolders.add(path.join(root, name));
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => { const dirs = changedFolders; changedFolders = new Set(); reloadApps(dirs); }, 300);
}
function reloadApps(dirs) {
  const before = apps;
  apps = readApps();
  for (const [id, a] of before) if (!apps.has(id) && dirs.has(a.dir)) { mods.stop(id); windowOf(id)?.win.destroy(); }
  for (const [id, a] of apps) {
    if (!dirs.has(a.dir)) continue;
    const old = before.get(id), w = windowOf(id);
    if (!old) { log(`New: ${a.name}`); startApp(a); continue; }
    if (a.main && isOn(a)) mods.start(a); else if (old.main && !a.main) mods.stop(id);
    if (!w) continue;
    if (JSON.stringify(old.window) !== JSON.stringify(a.window)) { w.win.destroy(); openApp(a); continue; } // another size, page or place
    w.app = a; w.full = { width: a.window.width, height: a.window.height }; w.size = shownSize(w);
    w.win.webContents.reloadIgnoringCache();
  }
  if (before.size !== apps.size) files.soon();
  appsChanged();
}
function watchApps() {
  fs.mkdirSync(MINE, { recursive: true });
  for (const { folder } of app.isPackaged ? appFolders.slice(1) : appFolders) try { fs.watch(folder, { recursive: true }, (event, file) => onFile(folder, file)); } catch (e) { log(`No hot reload for ${folder}: ${e.message}`); }
}

// ---------- windows ----------
const windows = new Map(); // number -> { id, app, win, held }
let shown = { input: false, all: true }; // input: the windows have the mouse and keyboard. all: not only the pinned ones are visible
let drag = null; // the window being moved: { w, sx, sy, from }
let mouse = null; // the newest mouse message
let nextWindow = 1;
let gpu = !process.argv.includes('--plain'); // pictures shared on the graphics card, or sent through the pipe
let nextFrame = 1;
const shared = new Map(); // frame number -> { texture, window, at }
const waiting = new Map(); // window number -> the newest picture, while the pipe is busy

const scale = () => Math.min(2, Math.max(1, (screen?.backBufferHeight ?? 1080) / 1080)); // sharp text on a 4K screen
const clamp = (v, min, max) => Math.min(max, Math.max(min, Math.round(v)));
const windowOf = (id) => [...windows.values()].find((w) => w.app.id === id);

function release(test) {
  for (const [n, f] of shared) if (test(f)) { f.texture.release(); shared.delete(n); }
}

function sendShared(w, texture) {
  const { codedSize, handle } = texture.textureInfo;
  if (!link.connected || !handle?.ntHandle) { texture.release(); return; }
  const n = nextFrame++;
  shared.set(n, { texture, window: w.id, at: Date.now() });
  const body = Buffer.alloc(24);
  [w.id, codedSize.width, codedSize.height, n].forEach((v, i) => body.writeUInt32LE(v, i * 4));
  body.writeBigUInt64LE(handle.ntHandle.readBigUInt64LE(0), 16);
  link.send(TYPE.SHARED, body);
}

function sendPicture(w, image) {
  if (!link.connected) return;
  if (!link.ready) { waiting.set(w.id, image); return; }
  const { width, height } = image.getSize();
  if (!width || !height) return;
  const head = Buffer.alloc(28);
  [w.id, width, height, 0, 0, width, height].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  link.send(TYPE.RECT, Buffer.concat([head, image.toBitmap()]));
}

const TITLE = 38; // how high a rolled-up window is: the UI kit's title bar
const isRolled = (w) => settings.rolled[w.app.id] === true && !w.app.window.hud;
const shownSize = (w) => (isRolled(w) ? { width: w.full.width, height: TITLE } : w.full);
const about = (w) => ({ event: 'window', pinned: isPinned(w), rolled: isRolled(w), windowed });
const isPinned = (w) => w.app.window.hud || settings.pinned[w.app.id] === true;
function placeOf(w) {
  const saved = settings.places[w.app.id];
  // A place counts from the window's anchor, so one that was saved for another anchor is somewhere else now. (The launcher moved before anchors were saved.)
  const same = saved && (saved.anchor ? saved.anchor === w.app.window.anchor : w.app.id !== 'launcher');
  const win = { ...w.app.window, ...w.size, ...(same && Number.isFinite(saved?.x) && Number.isFinite(saved?.y) && { x: saved.x, y: saved.y }) };
  if (isRolled(w)) win.y = sameTop(win.anchor, win.y, w.full.height, TITLE); // places are saved for the whole window
  return { ...win, ...moved(win, 0, 0, screen ?? { width: 1920, height: 1080 }) }; // a smaller screen than last time must not hide it
}
function place(w, at = placeOf(w), raise = false) {
  link.json({ cmd: 'window.open', window: w.id, raise, anchor: w.app.window.anchor, x: at.x, y: at.y, ...w.size, pinned: isPinned(w), hud: w.app.window.hud });
}

// Windows nobody can see do not draw.
function wake(w) {
  if (windowed || w.win.isDestroyed()) return;
  const page = w.win.webContents;
  if (shown.all || isPinned(w)) { if (!page.isPainting()) page.startPainting(); page.invalidate(); } else if (page.isPainting()) page.stopPainting();
}

const pixels = (w) => [Math.round(w.size.width * scale()), Math.round(w.size.height * scale())];
function openInGame(w) {
  w.sizing = false;
  place(w);
  if (windowed) return;
  w.win.setContentSize(...pixels(w));
  w.win.webContents.setZoomFactor(scale());
  wake(w);
}

// A page changes its own size. In the game the window follows with the first picture that fits, so nothing is ever drawn stretched.
function resize(w, width, height) {
  w.full = { width: clamp(width, 80, 2048), height: clamp(height, 24, 1080) };
  fit(w);
}
function roll(w, rolled) { // to its title bar, or back
  if (w.app.window.hud || isRolled(w) === rolled) return;
  settings.rolled[w.app.id] = rolled; saveSettings();
  w.win.webContents.send('drydock', about(w));
  fit(w);
}
function fit(w) {
  const size = shownSize(w);
  if (size.width === w.size.width && size.height === w.size.height) return;
  w.size = size;
  if (windowed) { w.win.setContentSize(size.width, size.height); return; }
  w.win.setContentSize(...pixels(w));
  if (!link.connected || !w.win.webContents.isPainting()) { place(w); return; }
  w.sizing = true;
  setTimeout(() => { if (w.sizing) { w.sizing = false; place(w); } }, 500);
}
function fits(w, { width, height }) { // false: a picture from before the new size
  if (!w.sizing) return true;
  const [pw, ph] = pixels(w);
  if (Math.abs(width - pw) > 8 || Math.abs(height - ph) > 8) return false;
  w.sizing = false; place(w);
  return true;
}

function openApp(a) {
  if (!a.window || !isOn(a)) return;
  const there = windowOf(a.id);
  if (there) { if (windowed) there.win.focus(); else { place(there, undefined, true); wake(there); } return; } // open, but perhaps behind another one
  const { width, height, page } = a.window;
  const win = new BrowserWindow({
    width, height, useContentSize: true, title: `${a.name} - DryDock`,
    show: windowed, frame: windowed, transparent: !windowed, backgroundColor: windowed ? '#0b0f0d' : '#00000000',
    webPreferences: { offscreen: windowed ? false : { useSharedTexture: gpu, deviceScaleFactor: 1 }, // in the game, sizes are ours; the tray menu follows Windows' display scale
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  const w = { id: nextWindow++, app: a, win, held: {}, talk: {}, full: { width, height }, sizing: false };
  w.size = shownSize(w);
  if (windowed && isRolled(w)) win.setContentSize(w.size.width, w.size.height);
  windows.set(w.id, w);
  const page_ = win.webContents;
  page_.setWindowOpenHandler(() => ({ action: 'deny' }));
  page_.on('will-navigate', (event) => event.preventDefault());
  page_.on('console-message', ({ level, message, lineNumber, sourceId }) => {
    const bad = level === 'error' || level === 'warning';
    if (bad || process.env.DRYDOCK_DATA) log(`[${a.id}] ${level}: ${message}`);
    if (bad && !a.builtin) mods.log(a.id, level, `${message} (${String(sourceId).replace(`drydock://${a.id}.app/`, '')}:${lineNumber})`, w.talk); // its maker looks in the mods' log
  });
  page_.on('render-process-gone', (event, d) => { if (d.reason !== 'clean-exit') log(`[${a.id}] page stopped: ${d.reason}`); });
  page_.on('did-finish-load', () => { page_.send('drydock', { event: 'state', state: state() }); page_.send('drydock', { event: 'game', game }); page_.send('drydock', { event: 'saves', saves }); page_.send('drydock', { event: 'alien', alien }); if (w.app.builtin) { page_.send('drydock', xrayNow()); page_.send('drydock', crawlNow()); page_.send('drydock', fightNow()); page_.send('drydock', updateNow()); } page_.send('drydock', about(w)); page_.send('drydock', { event: 'shown', ...shown }); if (w.app.id === NOTICES) sendNotices(w); if (link.connected) openInGame(w); });
  if (!windowed) {
    page_.setFrameRate(FPS);
    // The page must believe it has the keyboard, while Windows' own focus stays with the game.
    try {
      page_.debugger.attach('1.3');
      page_.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch((e) => log(`[${a.id}] focus: ${e.message}`));
    } catch (e) { log(`[${a.id}] keyboard: ${e.message}`); }
    page_.on('cursor-changed', (event, type) => { w.cursor = type; if (mouse?.window === w.id) link.json({ cmd: 'cursor', type }); });
    page_.on('paint', (event, dirty, image) => {
      if (!fits(w, event.texture?.textureInfo.codedSize ?? image.getSize())) event.texture?.release();
      else if (event.texture) sendShared(w, event.texture); else sendPicture(w, image);
    });
  }
  win.on('closed', () => { windows.delete(w.id); tray?.refresh(); if (drag?.w === w) drag = null; waiting.delete(w.id); release((f) => f.window === w.id); link.json({ cmd: 'window.close', window: w.id }); });
  win.loadURL(`drydock://${a.id}.app/${page}`);
  if (link.connected) openInGame(w);
}

function reopenAll() {
  const open = [...windows.values()].map((w) => w.app);
  for (const w of [...windows.values()]) w.win.destroy();
  for (const a of open) openApp(a);
}

// ---------- the game ----------
link.on('connected', () => {
  log('Connected to the game');
  gameSince ||= Date.now();
  link.json({ cmd: 'host', pid: process.pid, version: VERSION });
  tellXray(); tellCrawl(); tellFight();
  scoresHeld = false; holdScores();
  for (const w of windows.values()) openInGame(w);
  sendState(); toBuiltin(updateNow()); tray?.refresh();
});
link.on('disconnected', () => { log('The game is gone'); gameSince = 0; files.soon(); screen = stats = drag = mouse = null; shown = { input: false, all: true }; toAll({ event: 'shown', ...shown }); waiting.clear(); release(() => true); setGame(null); setSaves(null); setAlien(null); setXray(null); sendState(); toBuiltin(updateNow()); tray?.refresh(); if (updates?.state === 'ready' && !fromGame) comeBack = true; if (fromGame || comeBack) quitSoon(3000); });
link.on('problem', (e) => log(`Link: ${e.message}`));
link.on('ready', () => {
  for (const [id, image] of [...waiting]) { if (!link.ready) break; waiting.delete(id); if (windows.has(id)) sendPicture(windows.get(id), image); }
});
link.on('message', (m) => {
  if (m.event === 'frame-done') release((f) => f === shared.get(m.frame));
  else if (m.event === 'game') setGame(m.game ?? null);
  else if (m.event === 'saves') setSaves(m.saves ?? null);
  else if (m.event === 'alien') setAlien(m.alien ?? null);
  else if (m.event === 'xray') setXray(m.xray ?? null);
  else if (m.event === 'score') notice({ from: 'DryDock', title: 'Score not sent', text: `Your score is not on the online leaderboard, because ${files.changed() ? 'DryDock changes the game’s files' : 'of what you changed since the game started'}.`, tone: 'warn', seconds: 10 });
  else if (m.event === 'stats') { stats = { fps: m.fps, cpuMs: m.cpuMs, cpuMsMax: m.cpuMsMax }; sendState(); }
  else if (m.event === 'screen') {
    screen = { width: m.width, height: m.height, backBufferWidth: m.backBufferWidth, backBufferHeight: m.backBufferHeight };
    log(`Game picture: ${m.backBufferWidth} x ${m.backBufferHeight}`);
    for (const w of windows.values()) openInGame(w);
    sendState();
  } else if (m.event === 'mouse') onMouse(m);
  else if (m.event === 'key') {
    const w = windows.get(m.window);
    const event = w && keyEvent(m, w.held);
    if (event) w.win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', event).catch(() => {}); // the page may be closing
  } else if (m.event === 'shown') {
    shown = { input: m.input === true, all: m.all === true };
    if (!shown.input) endDrag();
    for (const w of windows.values()) wake(w);
    toAll({ event: 'shown', ...shown });
  } else if (m.event === 'shared-failed' && gpu) { gpu = false; log('Using plain pictures'); setImmediate(reopenAll); }
});
const quitSoon = (ms) => setTimeout(() => { if (!link.connected) app.quit(); else comeBack = false; }, ms); // unless the game is there again
setInterval(() => link.json({ cmd: 'alive' }), 500).unref(); // without it the plugin gives the input back to the game
setInterval(() => { const old = Date.now() - 2000; release((f) => f.at < old); }, 1000).unref(); // never keep a texture for ever

// ---------- mouse ----------
function onMouse(m) {
  const w = windows.get(m.window);
  if (m.kind !== 'leave') {
    if (w && mouse?.window !== m.window) link.json({ cmd: 'cursor', type: w.cursor ?? 'pointer' });
    mouse = m;
  }
  if (drag && m.kind === 'move') { drag.at = moved({ ...drag.w.app.window, ...drag.w.size, ...drag.from }, m.sx - drag.sx, m.sy - drag.sy, screen); place(drag.w, drag.at); return; }
  if (m.kind === 'up') endDrag();
  if (w && !w.win.isDestroyed()) for (const e of mouseEvents(m, scale())) w.win.webContents.sendInputEvent(e);
}
function startDrag(w) {
  if (!w || windowed || !screen || mouse?.window !== w.id || mouse.kind === 'up') return;
  const { x, y } = placeOf(w);
  drag = { w, sx: mouse.sx, sy: mouse.sy, from: { x, y }, at: null };
}
function endDrag() {
  if (drag?.at) {
    const { app: { id, window: { anchor } }, size, full } = drag.w;
    settings.places[id] = { x: drag.at.x, y: sameTop(anchor, drag.at.y, size.height, full.height), anchor }; saveSettings();
  }
  drag = null;
}

// ---------- calls from pages ----------
const caller = (event) => [...windows.values()].find((w) => !w.win.isDestroyed() && w.win.webContents === event.sender);
const builtin = (fn) => (event, ...args) => { if (!caller(event)?.app.builtin) throw new Error('only built-in apps can do this'); return fn(...args); };
ipcMain.handle('drydock:state', state);
ipcMain.handle('drydock:close', (event) => { const w = caller(event); if (w?.app.hidden) w.win.close(); else if (w) setOpen(w.app.id, false); });
ipcMain.handle('drydock:resize', (event, width, height) => { const w = caller(event); if (w && Number.isFinite(width) && Number.isFinite(height)) resize(w, width, height); });
ipcMain.handle('drydock:drag', (event) => startDrag(caller(event)));
ipcMain.handle('drydock:pin', (event, pinned) => {
  const w = caller(event);
  if (!w) return;
  settings.pinned[w.app.id] = pinned === true; saveSettings();
  place(w); wake(w);
  w.win.webContents.send('drydock', about(w));
});
ipcMain.handle('drydock:roll', (event, rolled) => { const w = caller(event); if (w) roll(w, rolled === true); });
ipcMain.handle('drydock:send', (event, data) => { const w = caller(event); return !!w && mods.send(w.app.id, { t: 'page', data }); }); // to its own mod
const describe = (a) => ({ id: a.id, name: a.name, version: a.version, author: a.author, description: a.description, dir: a.dir, builtin: a.builtin, node: !!a.main, changesGame: a.changesGame, window: !!a.window, hud: !!a.window?.hud, on: isOn(a), open: !!windowOf(a.id), changes: files.counts[a.id] ?? 0, ...mods.status(a.id) });
const listApps = () => [...apps.values()].filter((a) => !a.hidden).map(describe);
const restart = (id) => { const a = apps.get(id); if (!a?.main || !isOn(a)) return false; mods.start(a); return true; };
const desk = makeDesk({
  mine: MINE, docs: path.join(ROOT, 'docs'), data: DATA, keysFile: path.join(DATA, 'keys.json'), list: listApps, broken: () => broken, lines: () => mods.lines, setOn, setOpen, restart, windowOf, isRolled, roll,
  seen: () => shown.all && !!windowOf('muthur'), safeStorage, clipboard: async () => (process.env.DRYDOCK_DATA && process.env.DRYDOCK_CLIPBOARD) || clipboard.readText(), // Electron answers later, so the stand-in does too; a test must not touch the player's clipboard
});
ipcMain.handle('drydock:files', (event, what, ...args) => { const w = caller(event); if (!w) throw new Error('this window is closing'); return files.run(w.app.id, String(what), args); });
ipcMain.handle('drydock:apps:originals', builtin((id) => files.run(String(id), 'reset', [])));
ipcMain.handle('drydock:apps:list', builtin(listApps));
ipcMain.handle('drydock:apps:broken', builtin(() => broken));
ipcMain.handle('drydock:apps:on', builtin((id, on) => setOn(id, on === true)));
ipcMain.handle('drydock:apps:restart', builtin(restart));
ipcMain.handle('drydock:apps:log', builtin(() => mods.lines));
ipcMain.handle('drydock:apps:folder', builtin((id) => { shell.openPath(apps.get(id)?.dir ?? MINE); }));
ipcMain.handle('drydock:apps:remove', builtin(async (id) => { // to the Recycle Bin; what the mod saved stays
  const a = apps.get(id);
  if (!a || a.builtin) return false;
  mods.stop(id); windowOf(id)?.win.destroy(); files.run(id, 'reset', []).catch(() => {});
  await new Promise((r) => setTimeout(r, 300)); // its process lets go of the folder
  await shell.trashItem(a.dir);
  delete settings.on[id]; delete settings.open[id]; saveSettings();
  return true;
}));
ipcMain.handle('drydock:apps:open', builtin((id, open) => setOpen(id, open === true)));
ipcMain.handle('drydock:apps:themes', builtin(() => themes.list()));
ipcMain.handle('drydock:apps:theme', builtin((id) => setTheme(String(id))));
ipcMain.handle('drydock:apps:saves', builtin((hold) => { log(hold === true ? 'Asked the game not to save' : 'Asked the game to save again'); link.json({ cmd: 'saves', hold: hold === true }); }));
ipcMain.handle('drydock:apps:alien', builtin((order, o = {}) => { // the plugin checks the values
  if (!['crawl', 'stand', 'jump', 'away', 'bring', 'grab', 'suspicious', 'alerted', 'set'].includes(order)) throw new Error('no such order');
  log(`Told the Alien: ${order}${['crawl', 'jump'].includes(order) && o.seconds ? ` for ${Number(o.seconds)} s` : ''}`);
  link.json({ cmd: 'alien', do: order, ...(Number.isFinite(o.seconds) && { seconds: o.seconds }), ...(Number.isInteger(o.feet) && { feet: o.feet }), ...(Number.isInteger(o.where) && { where: o.where }), ...(Number.isInteger(o.notice) && { notice: o.notice }), ...(typeof o.rustle === 'boolean' && { rustle: o.rustle }), ...(typeof o.safe === 'boolean' && { safe: o.safe }), ...(typeof o.rise === 'boolean' && { rise: o.rise }), ...(typeof o.androids === 'boolean' && { androids: o.androids }), ...(typeof o.snatch === 'boolean' && { snatch: o.snatch }), ...(typeof o.spare === 'boolean' && { spare: o.spare }) });
}));
ipcMain.handle('drydock:apps:crawling', builtin((o) => { settings.crawl = { ...fitting(settings.crawl, CRAWL_FITS), ...fitting(o, CRAWL_FITS) }; saveSettings(); tellCrawl(); toBuiltin(crawlNow()); }));
ipcMain.handle('drydock:apps:fighting', builtin((o) => { settings.fight = { ...fitting(settings.fight, FIGHT_FITS), ...fitting(o, FIGHT_FITS) }; saveSettings(); tellFight(); toBuiltin(fightNow()); }));
ipcMain.handle('drydock:apps:xray', builtin((order, o = {}) => {
  if (order === 'set') { settings.xray = { ...fitting(settings.xray), ...fitting(o) }; saveSettings(); tellXray(); toBuiltin(xrayNow()); }
  else if (order === 'listen') link.json({ cmd: 'xray', do: 'listen', for: o.for === 'pad' ? 'pad' : 'key' });
  else if (order === 'stop') link.json({ cmd: 'xray', do: 'stop' });
  else if (order === 'show') link.json({ cmd: 'xray', do: 'show', seconds: Number.isFinite(o.seconds) ? o.seconds : 5 });
  else throw new Error('no such order');
}));
const update = { load: () => { updates.load(); }, drop: () => { updates.drop(); }, look: () => { updates.look(true); }, page: () => { shell.openExternal(updates.found?.page ?? `${SITE}changelog.html`); }, auto: (on) => updates.setAuto(on === true),
  now: () => { if (link.connected || updates.state !== 'ready') return false; comeBack = true; app.quit(); return true; } }; // the game is not running
ipcMain.handle('drydock:apps:update', builtin((order, value) => { if (!updates || !Object.hasOwn(update, order)) throw new Error('no such order'); return update[order](value); }));
ipcMain.handle('drydock:apps:blink', builtin((on) => setBlink(on === true)));

function setOpen(id, open) {
  const a = apps.get(id);
  if (!a?.window || a.hidden || (open && !isOn(a))) return false;
  if (open) openApp(a); else windowOf(id)?.win.close();
  if (!only) { settings.open[id] = open; saveSettings(); }
  appsChanged();
  return true;
}

// ---------- start ----------
app.whenReady().then(() => {
  // drydock://ui/... the UI kit, drydock://theme/current.css, drydock://<app id>.app/... an app's own files
  const roots = { ui: path.join(ROOT, 'ui') };
  protocol.handle('drydock', (request) => {
    const url = new URL(request.url);
    if (url.host === 'theme') return new Response(themeCss(), { headers: { 'content-type': 'text/css', 'cache-control': 'no-store' } });
    const root = url.host.endsWith('.app') ? apps.get(url.host.slice(0, -4))?.dir : roots[url.host];
    const file = root && fileInside(root, url.pathname);
    if (!file || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  log(`DryDock host ${VERSION}: ${apps.size} apps, ${themes.list().length} themes${windowed ? ', on the desktop' : ''}`);
  watchApps();
  files.soon(0); // another tool may have put the originals back
  for (const a of apps.values()) if (!a.hidden && (!only || only.includes(a.id))) startApp(a, !!only);
  if (windowed) return;
  tray = new TrayIcon({ Tray, Menu }, path.join(__dirname, 'icons', 'tray.ico'),
    () => ({ version: VERSION, connected: link.connected, update: updates?.now(), theme: themeId(), blink: blink(), themes: themes.list(), apps: [...apps.values()].filter((a) => a.window && !a.hidden && isOn(a)).map((a) => ({ id: a.id, name: a.name, open: !!windowOf(a.id) })) }),
    { setOpen, setTheme, setBlink, update, openFolder: () => shell.openPath(DATA), openLog: () => shell.openPath(logFile), openSite: () => shell.openExternal(SITE), quit: () => app.quit() });
  log('Waiting for the game');
  link.start();
  updates?.start();
  if (fromGame) quitSoon(60_000); else if (!process.env.DRYDOCK_DATA && !process.argv.includes('--updated')) tray.say('DryDock is ready', 'Start the game. F10 opens the windows there.');
});
app.on('before-quit', () => { if (link.connected) updates = null; mods.stopAll(); link.stop(); });
app.on('will-quit', () => { updates?.putIn(comeBack); }); // with the game still running, it waits for the next time
app.on('window-all-closed', () => { if (windowed) app.quit(); }); // in the game, the host stays
