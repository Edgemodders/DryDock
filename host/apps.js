// Apps are folders with a drydock-app.json. This reads and checks those files.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ANCHORS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];
const number = (v, fallback, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback);

function parseApp(data) {
  if (!/^[a-z0-9-]{1,40}$/.test(data?.id ?? '')) throw new Error('"id" may only use a-z, 0-9 and -');
  if (typeof data.name !== 'string' || !data.name.trim()) throw new Error('"name" is missing');
  const main = data.main ?? null; // a Node mod: the file to run
  if (main !== null && !/^[\w-]+\.(mjs|cjs|js)$/.test(main)) throw new Error('"main" must be an .mjs, .cjs or .js file in the app\'s folder');
  if (main === null && !data.window) throw new Error('it needs a "window" (a page), a "main" (a Node mod), or both');
  const w = data.window ?? null;
  if (w && (typeof w.page !== 'string' || !/^[\w-]+\.html$/.test(w.page))) throw new Error('"window.page" must be an .html file in the app\'s folder');
  return {
    id: data.id, name: data.name.trim(), version: String(data.version ?? '0.0.0'), author: String(data.author ?? ''), description: String(data.description ?? ''),
    open: data.open === true, main, changesGame: data.changesGame === true, // a built-in app that can be turned off, to take its changes out
    window: w && { hud: w.hud === true, // drawn while playing too, and the mouse goes through it
      page: w.page, width: number(w.width, 480, 80, 2048), height: number(w.height, 320, 40, 1080), anchor: ANCHORS.includes(w.anchor) ? w.anchor : 'top-left', x: number(w.x, 40, -4000, 4000), y: number(w.y, 40, -4000, 4000) },
  };
}

function findApps(folders, onProblem = () => {}) {
  const found = new Map();
  for (const { folder, builtin } of folders) {
    let names = [];
    try { names = fs.readdirSync(folder, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch { continue; }
    for (const name of names) {
      const dir = path.join(folder, name);
      const file = path.join(dir, 'drydock-app.json');
      if (!fs.existsSync(file)) continue;
      try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        const app = parseApp(data);
        if (found.has(app.id)) throw new Error(`the id "${app.id}" is already used`); // so nothing can replace a built-in app
        found.set(app.id, { ...app, dir, builtin, hidden: builtin && data.hidden === true });
      } catch (e) { onProblem(`app ${name}: ${e.message}`, { name, dir, message: e.message }); }
    }
  }
  return found;
}

// A file inside root, or null if the address points anywhere else.
function fileInside(root, urlPath) {
  let name;
  try { name = decodeURIComponent(urlPath); } catch { return null; }
  if (name.includes('\0')) return null;
  const file = path.resolve(root, `.${path.sep}${name}`);
  return file.startsWith(path.resolve(root) + path.sep) ? file : null;
}

module.exports = { parseApp, findApps, fileInside };
