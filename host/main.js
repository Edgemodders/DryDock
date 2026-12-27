// DryDock host: shows apps (web pages) as windows inside the game. The core only does windows, themes and the link;
// everything a player sees, the launcher included, is an app.
'use strict';
const { app, BrowserWindow, ipcMain, protocol, Tray, Menu, shell, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { net } = require('electron');
const { Link, TYPE } = require('./link');
const { Themes, DEFAULT } = require('./themes');
const { findApps, fileInside } = require('./apps');
const { keyEvent, mouseEvents, moved } = require('./input');
const { TrayIcon } = require('./tray');

const VERSION = require('./package.json').version;
const ROOT = path.join(__dirname, '..');
const windowed = process.argv.includes('--window'); // ordinary desktop windows, for making apps without the game
const only = process.argv.find((a) => a.startsWith('--open='))?.slice(7).split(','); // open just these apps
const fromGame = process.argv.includes('--from-game'); // the plugin started it: it goes when the game goes
const FPS = 60;
const SITE = 'https://aliendrydock.ai/';

if (process.env.DRYDOCK_DATA) app.setPath('userData', process.env.DRYDOCK_DATA); // tests keep their own settings
const DATA = app.getPath('userData');
app.commandLine.appendSwitch('force-device-scale-factor', '1'); // sizes are ours, not the Windows display scale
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
settings = { theme: DEFAULT, open: {}, places: {}, pinned: {}, ...settings }; // places and pinned: by app id
function saveSettings() {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(`${settingsFile}.new`, JSON.stringify(settings, null, 2));
  fs.renameSync(`${settingsFile}.new`, settingsFile);
}

// ---------- themes and apps ----------
const themeFolders = [path.join(ROOT, 'themes'), path.join(DATA, 'themes')];
const themes = new Themes(themeFolders, log);
const themeId = () => (themes.has(settings.theme) ? settings.theme : DEFAULT);
const apps = findApps([{ folder: path.join(ROOT, 'apps'), builtin: true }, { folder: path.join(DATA, 'apps'), builtin: false }], log);
let tray = null;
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

const isPinned = (w) => settings.pinned[w.app.id] === true;
function placeOf(w) {
  const saved = settings.places[w.app.id];
  const win = { ...w.app.window, ...(Number.isFinite(saved?.x) && Number.isFinite(saved?.y) && { x: saved.x, y: saved.y }) };
  return { ...win, ...moved(win, 0, 0, screen ?? { width: 1920, height: 1080 }) }; // a smaller screen than last time must not hide it
}
function place(w, at = placeOf(w)) {
  link.json({ cmd: 'window.open', window: w.id, anchor: w.app.window.anchor, x: at.x, y: at.y, width: w.app.window.width, height: w.app.window.height, pinned: isPinned(w) });
}

// Windows nobody can see do not draw.
function wake(w) {
  if (windowed || w.win.isDestroyed()) return;
  const page = w.win.webContents;
  if (shown.all || isPinned(w)) { if (!page.isPainting()) page.startPainting(); page.invalidate(); } else if (page.isPainting()) page.stopPainting();
}

function openInGame(w) {
  const { width, height } = w.app.window;
  place(w);
  if (windowed) return;
  w.win.setContentSize(Math.round(width * scale()), Math.round(height * scale()));
  w.win.webContents.setZoomFactor(scale());
  wake(w);
}

function openApp(a) {
  if (windowOf(a.id)) return;
  const { width, height, page } = a.window;
  const win = new BrowserWindow({
    width, height, useContentSize: true, title: `${a.name} - DryDock`,
    show: windowed, frame: windowed, transparent: !windowed, backgroundColor: windowed ? '#0b0f0d' : '#00000000',
    webPreferences: { offscreen: windowed ? false : gpu ? { useSharedTexture: true } : true, preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  const w = { id: nextWindow++, app: a, win, held: {} };
  windows.set(w.id, w);
  const page_ = win.webContents;
  page_.setWindowOpenHandler(() => ({ action: 'deny' }));
  page_.on('will-navigate', (event) => event.preventDefault());
  page_.on('console-message', ({ level, message }) => { if (level === 'error' || level === 'warning' || process.env.DRYDOCK_DATA) log(`[${a.id}] ${level}: ${message}`); });
  page_.on('render-process-gone', (event, d) => { if (d.reason !== 'clean-exit') log(`[${a.id}] page stopped: ${d.reason}`); });
  page_.on('did-finish-load', () => { page_.send('drydock', { event: 'state', state: state() }); page_.send('drydock', { event: 'game', game }); page_.send('drydock', { event: 'window', pinned: isPinned(w), windowed }); if (link.connected) openInGame(w); });
  if (!windowed) {
    page_.setFrameRate(FPS);
    // The page must believe it has the keyboard, while Windows' own focus stays with the game.
    try {
      page_.debugger.attach('1.3');
      page_.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch((e) => log(`[${a.id}] focus: ${e.message}`));
    } catch (e) { log(`[${a.id}] keyboard: ${e.message}`); }
    page_.on('cursor-changed', (event, type) => { w.cursor = type; if (mouse?.window === w.id) link.json({ cmd: 'cursor', type }); });
    page_.on('paint', (event, dirty, image) => (event.texture ? sendShared(w, event.texture) : sendPicture(w, image)));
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
  link.json({ cmd: 'host', pid: process.pid, version: VERSION });
  for (const w of windows.values()) openInGame(w);
  sendState(); tray?.refresh();
});
link.on('disconnected', () => { log('The game is gone'); screen = stats = drag = mouse = null; shown = { input: false, all: true }; waiting.clear(); release(() => true); game = null; toAll({ event: 'game', game }); sendState(); tray?.refresh(); if (fromGame) quitSoon(3000); });
link.on('problem', (e) => log(`Link: ${e.message}`));
link.on('ready', () => {
  for (const [id, image] of [...waiting]) { if (!link.ready) break; waiting.delete(id); if (windows.has(id)) sendPicture(windows.get(id), image); }
});
link.on('message', (m) => {
  if (m.event === 'frame-done') release((f) => f === shared.get(m.frame));
  else if (m.event === 'game') { game = m.game ?? null; toAll({ event: 'game', game }); }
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
const quitSoon = (ms) => setTimeout(() => { if (!link.connected) app.quit(); }, ms); // unless the game is there again
setInterval(() => link.json({ cmd: 'alive' }), 500).unref(); // without it the plugin gives the input back to the game
setInterval(() => { const old = Date.now() - 2000; release((f) => f.at < old); }, 1000).unref(); // never keep a texture for ever

// ---------- mouse ----------
function onMouse(m) {
  const w = windows.get(m.window);
  if (m.kind !== 'leave') {
    if (w && mouse?.window !== m.window) link.json({ cmd: 'cursor', type: w.cursor ?? 'pointer' });
    mouse = m;
  }
  if (drag && m.kind === 'move') { drag.at = moved({ ...drag.w.app.window, ...drag.from }, m.sx - drag.sx, m.sy - drag.sy, screen); place(drag.w, drag.at); return; }
  if (m.kind === 'up') endDrag();
  if (w && !w.win.isDestroyed()) for (const e of mouseEvents(m, scale())) w.win.webContents.sendInputEvent(e);
}
function startDrag(w) {
  if (!w || windowed || !screen || mouse?.window !== w.id || mouse.kind === 'up') return;
  const { x, y } = placeOf(w);
  drag = { w, sx: mouse.sx, sy: mouse.sy, from: { x, y }, at: null };
}
function endDrag() {
  if (drag?.at) { settings.places[drag.w.app.id] = drag.at; saveSettings(); }
  drag = null;
}

// ---------- calls from pages ----------
const caller = (event) => [...windows.values()].find((w) => !w.win.isDestroyed() && w.win.webContents === event.sender);
const builtin = (fn) => (event, ...args) => { if (!caller(event)?.app.builtin) throw new Error('only built-in apps can do this'); return fn(...args); };
ipcMain.handle('drydock:state', state);
ipcMain.handle('drydock:close', (event) => { const w = caller(event); if (w) setOpen(w.app.id, false); });
ipcMain.handle('drydock:drag', (event) => startDrag(caller(event)));
ipcMain.handle('drydock:pin', (event, pinned) => {
  const w = caller(event);
  if (!w) return;
  settings.pinned[w.app.id] = pinned === true; saveSettings();
  place(w); wake(w);
  w.win.webContents.send('drydock', { event: 'window', pinned: isPinned(w), windowed });
});
ipcMain.handle('drydock:apps:list', builtin(() => [...apps.values()].map((a) => ({ id: a.id, name: a.name, version: a.version, author: a.author, description: a.description, builtin: a.builtin, open: !!windowOf(a.id) }))));
ipcMain.handle('drydock:apps:open', builtin((id, open) => setOpen(id, open === true)));
ipcMain.handle('drydock:apps:themes', builtin(() => themes.list()));
ipcMain.handle('drydock:apps:theme', builtin((id) => setTheme(String(id))));
ipcMain.handle('drydock:apps:blink', builtin((on) => setBlink(on === true)));

function setOpen(id, open) {
  const a = apps.get(id);
  if (!a) return false;
  if (open) openApp(a); else windowOf(id)?.win.close();
  if (!only) { settings.open[id] = open; saveSettings(); }
  setImmediate(() => { toAll({ event: 'apps' }); tray?.refresh(); });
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
  for (const a of apps.values()) if (only ? only.includes(a.id) : settings.open[a.id] ?? a.open) openApp(a);
  if (windowed) return;
  tray = new TrayIcon({ Tray, Menu }, path.join(__dirname, 'icons', 'tray.ico'),
    () => ({ version: VERSION, connected: link.connected, theme: themeId(), blink: blink(), themes: themes.list(), apps: [...apps.values()].map((a) => ({ id: a.id, name: a.name, open: !!windowOf(a.id) })) }),
    { setOpen, setTheme, setBlink, openFolder: () => shell.openPath(DATA), openLog: () => shell.openPath(logFile), openSite: () => shell.openExternal(SITE), quit: () => app.quit() });
  log('Waiting for the game');
  link.start();
  if (fromGame) quitSoon(60_000); else if (!process.env.DRYDOCK_DATA) tray.say('DryDock is ready', 'Start the game. F10 opens the windows there.');
});
app.on('before-quit', () => link.stop());
app.on('window-all-closed', () => { if (windowed) app.quit(); }); // in the game, the host stays
