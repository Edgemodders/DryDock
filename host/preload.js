// What a page can use: window.drydock. The host checks every call again.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const listeners = new Set();
const last = {}; // the newest of these, for pages that start listening late
ipcRenderer.on('drydock', (event, message) => {
  if (['state', 'window', 'game', 'shown', 'files', 'saves', 'alien', 'crawling', 'fighting', 'xray', 'update'].includes(message.event)) last[message.event] = message;
  for (const fn of listeners) fn(message);
});

contextBridge.exposeInMainWorld('drydock', {
  // Calls fn with { event: 'state', state }, { event: 'theme', css }, { event: 'window', pinned, rolled }, { event: 'shown', input, all }
  // and, four times a second in the game, { event: 'game', game } (null when the game is gone; docs/apps.md).
  on: (fn) => { listeners.add(fn); for (const m of Object.values(last)) fn(m); },
  state: () => ipcRenderer.invoke('drydock:state'),
  close: () => ipcRenderer.invoke('drydock:close'),
  drag: () => ipcRenderer.invoke('drydock:drag'), // while the mouse button is down: the window follows the mouse
  send: (data) => ipcRenderer.invoke('drydock:send', data), // to this app's own Node mod; its answers come as { event: 'mod', data }
  resize: (width, height) => ipcRenderer.invoke('drydock:resize', width, height), // the window's own size, on a screen 1080 high
  pin: (pinned) => ipcRenderer.invoke('drydock:pin', pinned), // a pinned window stays visible while you play
  roll: (rolled) => ipcRenderer.invoke('drydock:roll', rolled), // to its title bar, or back; dd-window does it on a double-click
  // The game's own settings files (docs/files.md). Changes are this app's own: DryDock takes them out again when the app is turned off.
  files: Object.fromEntries(['get', 'set', 'tree', 'loot', 'reset', 'status'].map((what) => [what, (...args) => ipcRenderer.invoke('drydock:files', what, ...args)])),
  // Only built-in apps may use these.
  apps: {
    list: () => ipcRenderer.invoke('drydock:apps:list'),
    setOpen: (id, open) => ipcRenderer.invoke('drydock:apps:open', id, open),
    broken: () => ipcRenderer.invoke('drydock:apps:broken'),
    setOn: (id, on) => ipcRenderer.invoke('drydock:apps:on', id, on),
    restart: (id) => ipcRenderer.invoke('drydock:apps:restart', id),
    log: () => ipcRenderer.invoke('drydock:apps:log'), // the newest lines; more come as { event: 'log', lines }
    openFolder: (id) => ipcRenderer.invoke('drydock:apps:folder', id),
    originals: (id) => ipcRenderer.invoke('drydock:apps:originals', id), // takes an app's changes out of the game's files
    remove: (id) => ipcRenderer.invoke('drydock:apps:remove', id),
    themes: () => ipcRenderer.invoke('drydock:apps:themes'),
    setTheme: (id) => ipcRenderer.invoke('drydock:apps:theme', id),
    holdSaves: (hold) => ipcRenderer.invoke('drydock:apps:saves', hold), // true: the game writes no saves. It answers with { event: 'saves', saves }
    // 'crawl' { seconds } (0: until told), 'stand', 'jump' { seconds } (up to the ceiling, and crawl there), 'away' (back into a vent), 'bring' (in front of the player), 'suspicious', 'alerted', or 'set' { feet, rustle, safe, rise, where, notice, androids }. It answers with { event: 'alien', alien }
    alien: (order, options) => ipcRenderer.invoke('drydock:apps:alien', order, options),
    // The Alien crawls by itself: { enabled, chance (percent), seconds, aware (how much it notices meanwhile, percent) }, any of them. It is kept, and works with the window closed. It answers with { event: 'crawling', set }
    crawling: (set) => ipcRenderer.invoke('drydock:apps:crawling', set),
    // What the Alien fights, and what a shotgun does to it: { androids (it attacks them), stun (0 as the game has it, 1 each hit, 2 never), saves (one stun for each save station used), seconds }, any of them. Kept in the same way. It answers with { event: 'fighting', set }
    fighting: (set) => ipcRenderer.invoke('drydock:apps:fighting', set),
    // 'set' { enabled, key (a Windows key code), pad (XInput's buttons), hold, seconds (one battery), free, noise (metres) }, 'listen' { for: 'key' or 'pad' }, 'stop' (listening), 'show' { seconds }. It answers with { event: 'xray', set, xray }
    xray: (order, options) => ipcRenderer.invoke('drydock:apps:xray', order, options),
    // A newer DryDock. 'load' (fetch it), 'drop' (stop, or do not put it in), 'look' (ask GitHub now), 'page' (what is new, in the browser), 'auto' true or false (look once a day and update without asking; off to begin with), 'now' (put it in; the game must be closed).
    // It answers with { event: 'update', update: { state: 'none', 'new', 'loading', 'unpacking' or 'ready', version, size, done, lost, problem, auto, mine, connected } }; update is null in a copy that does not look
    update: (order, value) => ipcRenderer.invoke('drydock:apps:update', order, value),
    setBlink: (on) => ipcRenderer.invoke('drydock:apps:blink', on), // whether the theme's lamps may blink
  },
});
