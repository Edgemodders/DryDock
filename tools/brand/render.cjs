// Draws every brand picture. Run from the repo's folder (Windows Command Prompt or PowerShell):
//
//   host\node_modules\electron\dist\electron.exe tools\brand\render.cjs
//
// Output, all committed:
//   docs/assets/brand/banner.png   2560 x 640  the top of the README and the Nexus page
//   docs/assets/brand/social.png   1280 x 640  GitHub: Settings > General > Social preview
//   docs/assets/brand/nexus.png    1280 x 640  the Nexus page's main picture
//   docs/assets/brand/icon.png     256 x 256   the site's icon
//   docs/assets/brand/badges/*.svg             the README's badges (badges.json)
//   host/icons/tray.ico, host/icons/app.ico    the icon beside the clock, and DryDock.exe's
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { badge } = require('./badge.cjs');

const ROOT = path.join(__dirname, '..', '..');
const BRAND = path.join(ROOT, 'docs', 'assets', 'brand');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('disable-lcd-text'); // no coloured edges on letters
app.setPath('userData', path.join(app.getPath('temp'), 'drydock-brand'));
app.on('window-all-closed', () => {}); // one picture is done, the next one follows

const LEAST = 256; // Windows makes no window smaller than about 60 x 70, so small pictures are cut from a bigger one
async function draw(url, width, height, zoom = 1) {
  const [w, h] = [width * zoom, height * zoom];
  const win = new BrowserWindow({ width: Math.max(LEAST, w), height: Math.max(LEAST, h), useContentSize: true, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  let image = null;
  win.webContents.on('paint', (event, dirty, picture) => { const s = picture.getSize(); if (s.width >= w && s.height >= h) image = picture; });
  await win.loadURL(url);
  win.webContents.setZoomFactor(zoom);
  // Asked for by name: an unseen page may not have started loading them yet. The answer is how many of the four are there.
  const fonts = await win.webContents.executeJavaScript(`Promise.all(['96px "Saira Stencil One"', '500 25px "Barlow Semi Condensed"', '400 13px "JetBrains Mono"', '500 15px "JetBrains Mono"']
    .map((f) => document.fonts.load(f))).then((all) => all.filter((f) => f.length).length)`);
  image = null;
  win.webContents.invalidate();
  for (let i = 0; i < 100 && (i < 8 || !image); i++) await new Promise((r) => setTimeout(r, 50)); // the newest picture, once things are still
  if (!image) throw new Error('nothing was drawn');
  win.destroy();
  return { png: image.crop({ x: 0, y: 0, width: w, height: h }).toPNG(), fonts };
}

// An .ico file whose pictures are PNGs, which Windows has read since Vista.
function ico(pictures) {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pictures.length, 4);
  let at = head.length;
  pictures.forEach(({ side, png }, i) => {
    const e = 6 + 16 * i;
    head[e] = head[e + 1] = side % 256; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(at, e + 12);
    at += png.length;
  });
  return Buffer.concat([head, ...pictures.map((p) => p.png)]);
}

const save = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); console.log(path.relative(ROOT, file)); };

app.whenReady().then(async () => {
  const page = pathToFileURL(path.join(__dirname, 'brand.html')).href;
  for (const [kind, height, zoom] of [['banner', 320, 2], ['social', 640, 1], ['nexus', 640, 1]]) {
    const { png, fonts } = await draw(`${page}?kind=${kind}`, 1280, height, zoom);
    if (fonts !== 4) throw new Error(`${fonts} of 4 web fonts loaded: is this PC online?`);
    save(path.join(BRAND, `${kind}.png`), png);
  }
  const svg = fs.readFileSync(path.join(__dirname, 'mark.svg'), 'utf8');
  const sides = {};
  for (const side of [16, 20, 24, 32, 40, 48, 64, 256]) {
    const html = `<style>html,body{margin:0;background:transparent;overflow:hidden}svg{display:block;width:${side}px;height:${side}px}</style>${svg}`;
    sides[side] = (await draw(`data:text/html;base64,${Buffer.from(html).toString('base64')}`, side, side)).png;
  }
  const pick = (...list) => ico(list.map((side) => ({ side, png: sides[side] })));
  save(path.join(BRAND, 'icon.png'), sides[256]);
  save(path.join(ROOT, 'host', 'icons', 'tray.ico'), pick(16, 20, 24, 32, 40, 48));
  save(path.join(ROOT, 'host', 'icons', 'app.ico'), pick(16, 24, 32, 48, 64, 256));
  for (const b of JSON.parse(fs.readFileSync(path.join(__dirname, 'badges.json'), 'utf8'))) save(path.join(BRAND, 'badges', `${b.name}.svg`), badge(b));
  app.quit();
}).catch((e) => { console.error(`FAILED: ${e.message}`); app.exit(1); });
