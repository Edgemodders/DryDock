// The icon beside the Windows clock: DryDock's only face outside the game.
'use strict';

// What the menu says about a newer DryDock (update.js). u: what is known, or undefined in a copy that does not look
function updateMenu(u, connected, act) {
  if (!u) return [];
  const it = `DryDock ${u.version}`, page = { label: `What is new in ${it}`, click: act.page };
  const now = { none: [], new: u.hand ? [{ ...page, label: `${it} is out` }] : [{ label: `Update to ${it}`, click: act.load }, page], loading: [{ label: `Fetching ${it}`, enabled: false }, { label: 'Stop', click: act.drop }], unpacking: [{ label: `Unpacking ${it}`, enabled: false }],
    ready: connected ? [{ label: `${it} goes in when you close the game`, enabled: false }] : [{ label: `Put in ${it} now`, click: act.now }] }[u.state];
  return [...now, ...(u.state === 'none' ? [{ label: 'Look for a new version now', click: act.look }] : []), { label: 'Look for new versions once a day', type: 'checkbox', checked: u.check, click: () => act.check(!u.check) }, { type: 'separator' }];
}

// The menu, as plain data. s: { version, connected, apps: [{ id, name, open }], themes: [{ id, name, blinks }], theme, blink, update }
function trayMenu(s, act) {
  return [
    { label: `DryDock ${s.version}`, enabled: false },
    { label: s.connected ? 'Connected to the game' : 'Waiting for the game', enabled: false },
    { type: 'separator' },
    ...updateMenu(s.update, s.connected, act.update),
    { label: 'Apps', submenu: s.apps.map((a) => ({ label: a.name, type: 'checkbox', checked: a.open, click: () => act.setOpen(a.id, !a.open) })) },
    { label: 'Theme', submenu: s.themes.map((t) => ({ label: t.name, type: 'radio', checked: t.id === s.theme, click: () => act.setTheme(t.id) })) },
    ...(s.themes.find((t) => t.id === s.theme)?.blinks ? [{ label: 'Blinking lamps', type: 'checkbox', checked: s.blink, click: () => act.setBlink(!s.blink) }] : []),
    { type: 'separator' },
    { label: 'Open my apps and themes folder', click: act.openFolder },
    { label: 'Open the log', click: act.openLog },
    { label: 'DryDock website', click: act.openSite },
    { type: 'separator' },
    { label: 'Quit DryDock', click: act.quit },
  ];
}
const tooltip = (s) => `DryDock: ${s.connected ? 'connected to the game' : 'waiting for the game'}`;

class TrayIcon {
  constructor({ Tray, Menu }, icon, read, act) {
    this.Menu = Menu; this.read = read; this.act = act;
    this.tray = new Tray(icon);
    this.tray.on('click', () => this.tray.popUpContextMenu()); // the left button opens the menu too
    this.refresh();
  }
  refresh() {
    const s = this.read();
    this.tray.setToolTip(tooltip(s));
    this.tray.setContextMenu(this.Menu.buildFromTemplate(trayMenu(s, this.act)));
  }
  say(title, content) { this.tray.displayBalloon({ title, content, iconType: 'none' }); }
}

module.exports = { TrayIcon, trayMenu, tooltip };
