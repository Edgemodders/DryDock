// Runs the stand-in game and the real host together, without Alien: Isolation. Usage: node run.mjs <output folder> [srgb] [msaa] [plain] [input] [4k] [theme=<id>] [loader=<an ASI loader dll>]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = path.resolve(import.meta.dirname, '..'); const out = path.resolve(process.argv[2]); const flags = process.argv.slice(3);
const electron = createRequire(path.join(root, 'host', 'package.json'))('electron');
const data = path.join(out, 'data'); mkdirSync(data, { recursive: true });
const theme = flags.find((f) => f.startsWith('theme='))?.slice(6); if (theme) writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ theme }));
if (flags.includes('input')) { // two small apps of our own that say what reaches them
  const page = (body, script) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' drydock://ui; style-src 'unsafe-inline' drydock://theme"><script src="drydock://ui/drydock-ui.js"></script><style>.at{position:fixed}</style><dd-window title="Test">${body}</dd-window><script>${script}</script>`;
  const add = (id, x, y, width, height, html) => { const dir = path.join(data, 'apps', id); mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, 'index.html'), html);
    writeFileSync(path.join(dir, 'drydock-app.json'), JSON.stringify({ id, name: id, open: true, window: { page: 'index.html', width, height, anchor: 'top-left', x, y } })); };
  add('below', 900, 700, 300, 200, page('', "addEventListener('mousedown', () => console.log('below pressed'))"));
  add('typing', 700, 600, 400, 300, page(`<form><input class="at" style="left:20px;top:60px;width:200px;height:30px"></form><button class="at" style="left:240px;top:60px;width:100px;height:30px">Go</button>
    <div id="s" class="at" style="left:20px;top:110px;width:200px;height:80px;overflow:auto"><div style="height:900px">Scroll</div></div>`,
    `document.querySelector('form').onsubmit = (e) => { e.preventDefault(); console.log('typed ' + document.querySelector('input').value); };
     document.querySelector('button').onclick = () => console.log('button clicked'); document.querySelector('#s').onscroll = (e) => { if (!window.said) console.log('scrolled'); window.said = 1; };`));
}
const env = { ...process.env, DRYDOCK_PIPE: `\\\\.\\pipe\\drydock-test-${process.pid}`, DRYDOCK_DATA: data }; delete env.ELECTRON_RUN_AS_NODE;
const loader = flags.find((f) => f.startsWith('loader='))?.slice(7); const folder = loader ? path.join(out, 'scripts') : out; mkdirSync(folder, { recursive: true });
const plugin = path.join(folder, 'DryDock.asi'); copyFileSync(path.join(root, 'plugin', 'build', 'DryDock.asi'), plugin); // its log goes next to it
let exe = path.join(root, 'plugin', 'build', 'standin.exe');
if (loader) { copyFileSync(exe, path.join(out, 'standin.exe')); exe = path.join(out, 'standin.exe'); copyFileSync(loader, path.join(out, 'winmm.dll'));
  if (!flags.includes('noini')) copyFileSync(path.join(root, 'plugin', 'install', 'global.ini'), path.join(folder, 'global.ini')); copyFileSync('C:\\Windows\\SysWOW64\\version.dll', path.join(out, 'Decoy.asi')); } // the way it is installed in the game
let host; let hostLog = '';
const game = spawn(exe, [plugin, out, '4', ...flags.filter((f) => ['srgb', 'msaa', 'input', '4k'].includes(f)), ...(loader ? ['loader'] : [])], { env });
const limit = setTimeout(() => { console.log('FAIL took too long'); host?.kill(); game.kill(); }, 50_000);
game.stdout.on('data', (d) => {
  process.stdout.write(d);
  if (String(d).includes('READY')) {
    host = spawn(electron, [process.env.DRYDOCK_TEST_HOST ?? path.join(root, 'host'), ...(flags.includes('plain') ? ['--plain'] : [])], { env });
    for (const s of [host.stdout, host.stderr]) s.on('data', (x) => { hostLog += x; });
  }
  if (String(d).includes('HOST-MAY-STOP') && host) { const from = Date.now(); host.once('exit', () => console.log(`host closed after ${Date.now() - from} ms`)); host.kill(); }
});
game.on('exit', (code) => {
  clearTimeout(limit); host?.kill();
  console.log('--- host\n' + hostLog.trim()); console.log('--- plugin\n' + readFileSync(path.join(folder, 'DryDock', 'drydock.log'), 'utf8').trim());
  const pageError = /\] (error|warning):|page stopped/.test(hostLog);
  console.log(pageError ? 'FAIL a page reported a problem' : 'PASS no page reported a problem');
  let bad = pageError;
  if (/Tray|TypeError|Uncaught/.test(hostLog)) { console.log('FAIL the host reported a problem'); bad = true; }
  const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); bad ||= !ok; };
  if (flags.includes('input')) {
    check('typing, accents, Backspace and Enter reach the page', hostLog.includes('typed hiéz\n') || hostLog.includes('typed hiéz\r'));
    check('a button can be clicked', hostLog.includes('button clicked')); check('the wheel scrolls', hostLog.includes('scrolled'));
    check('clicking a window brings it to the front', hostLog.split('below pressed').length === 3);
    const saved = JSON.parse(readFileSync(path.join(data, 'settings.json'), 'utf8'));
    check('a window can be moved, and its place is saved', Math.abs(saved.places?.typing?.x - 600) <= 1 && Math.abs(saved.places?.typing?.y - 550) <= 1); check('a rolled-up window is down again', saved.rolled?.typing === false); check('a pin is saved', saved.pinned?.typing === true);
  }
  process.exitCode = code || (bad ? 1 : 0);
});
