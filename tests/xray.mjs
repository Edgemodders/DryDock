// The X-ray's window, with a made-up game at the other end of the pipe: what each button asks for, what the window shows, and that what the player
// set is told to the game even when the window is closed. Needs no graphics card. plugin\build\xray_test.exe checks the X-ray itself.
// Usage: node xray.mjs <empty output folder> [theme=<id>]. Saves pictures of the window in "pictures".
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { madeUpGame } from './made-up-game.mjs';
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(process.argv[2]), theme = process.argv.find((a) => a.startsWith('theme='))?.slice(6), data = path.join(out, 'data'), pipe = `\\\\.\\pipe\\drydock-xray-${process.pid}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), read = (f) => { try { return readFileSync(path.join(data, f), 'utf8'); } catch { return ''; } };
let bad = 0; const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); bad += !ok; };
const soon = async (what, fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await fn()) return check(what, true); check(what, false); };
mkdirSync(data, { recursive: true }); writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...(theme && { theme }), open: { xray: false, status: false, launcher: true }, xray: { enabled: true, key: 'nonsense', seconds: 45 } }));

const game = madeUpGame(pipe, out), env = { ...process.env, DRYDOCK_PIPE: pipe, DRYDOCK_DATA: data, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }; delete env.ELECTRON_RUN_AS_NODE;
const host = spawn(createRequire(path.join(root, 'host', 'package.json'))('electron'), ['--remote-debugging-port=0', path.join(root, 'host'), '--plain'], { env, stdio: 'pipe' });
const limit = setTimeout(() => { console.log(`FAIL took too long\n${read('host.log')}`); host.kill(); process.exit(1); }, 50_000);
const page = async (id) => { const port = read('DevToolsActivePort').split('\n')[0]; return port && (await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => [])).find((t) => t.url.startsWith(`drydock://${id}.app/`)); };
const talk = async (target) => {
  const ws = new WebSocket(target.webSocketDebuggerUrl), answers = new Map(); let n = 0; await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = ({ data: d }) => { const m = JSON.parse(d); answers.get(m.id)?.(m.result?.exceptionDetails ? `error: ${m.result.exceptionDetails.exception?.description}` : m.result?.result?.value); };
  return (expression) => new Promise((r) => { answers.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
};

await soon('with the window closed the game is told what the player set; what makes no sense is left out', () => JSON.stringify(game.orders[0]) === '{"cmd":"xray","do":"set","enabled":true,"key":88,"pad":1,"hold":true,"seconds":45,"free":false,"noise":10}');
let target; await soon('the launcher is there', async () => { target = await page('launcher'); return target; }); const launcher = await talk(target);
await launcher("drydock.apps.setOpen('xray', true)"); await soon('the window opens', async () => { target = await page('xray'); return target; });
const js = await talk(target), shown = (id) => js(`document.getElementById('${id}').getAttribute('value')`), text = (id) => js(`document.getElementById('${id}').textContent`), hidden = (id) => js(`document.getElementById('${id}').hidden`);
const active = (o) => js(`document.querySelector('[data-set=${JSON.stringify(JSON.stringify(o))}]').hasAttribute('active')`), tell = (more) => game.send({ event: 'xray', xray: Object.assign(game.xray, more) }), window_ = () => game.sized(460, 884);
const press = async (q) => { const had = game.orders.length; await js(`document.querySelector(${JSON.stringify(q)}).click()`); for (let i = 0; i < 40 && game.orders.length === had; i++) await wait(50); const { cmd, ...o } = game.orders.slice(had)[0] ?? {}; return JSON.stringify(o); };
const set = async (what, o) => { const said = JSON.parse(await press(`[data-set='${JSON.stringify(o)}']`)), [[k, v]] = Object.entries(o); check(what, said.do === 'set' && said[k] === v); if (v !== 0) await soon('  and it shows that', () => active(o)); };

await soon('it shows what is set', async () => await text('key') === 'X' && await text('pad') === 'D-pad up' && await active({ enabled: true }) && await active({ hold: true }) && await active({ free: false }) && await js("document.getElementById('seconds').value") === '45');
await soon('and what is there', async () => await shown('now') === 'waits for the button' && await shown('spare') === '2' && await shown('left') === '0 s'); check('no warning about keys', await hidden('taken') && await hidden('problem'));
tell({ on: true, charge: 0.6, batteries: 1, aliens: 1 }); await soon('while it is used', async () => await shown('now') === 'shows the Alien' && await shown('left') === '27 s' && await shown('spare') === '1'); await soon('its picture comes', () => game.pictures.get(window_()?.window)); await wait(400); game.save('xray-on', window_());
const whole = async () => await js("(() => { const m = document.querySelector('dd-window').shadowRoot.querySelector('main'); return m.scrollHeight <= m.clientHeight + 1 && m.scrollWidth <= m.clientWidth + 1; })()") === true; check('nothing is cut off', await whole());
tell({ aliens: 0 }); await soon('without an Alien to see', async () => /no Alien/.test(await shown('now'))); tell({ on: false, none: true, charge: 0, batteries: 0 }); await soon('without a battery', async () => await shown('now') === 'no battery' && await shown('spare') === '0'); tell({ none: false, batteries: 2 });
await set('off', { enabled: false }); await set('on', { enabled: true }); await set('on and off with the button', { hold: false }); await set('while it is held', { hold: true }); await set('without batteries', { free: true }); await soon('  then none is counted', async () => await shown('left') === 'not used'); await set('with batteries', { free: false });
check('it listens for a key', await press('#key') === '{"do":"listen","for":"key"}'); await soon('  and says so', async () => /Press a key/.test(await text('key')) && await js("document.getElementById('key').hasAttribute('active')"));
{ const had = game.orders.length; tell({ listens: '', heardKey: 0x51 }); await soon('the key that was pressed is set', () => { const o = game.orders.slice(had)[0]; return o?.do === 'set' && o.key === 0x51; }); } await soon('  and named, with a word that the game uses it', async () => await text('key') === 'Q' && /may use Q too/.test(await text('taken'))); await wait(300); game.save('xray-taken', window_()); check('nothing is cut off then either', await whole());
check('it listens for a button', await press('#pad') === '{"do":"listen","for":"pad"}'); await soon('  and says so', async () => /Press a button/.test(await text('pad'))); { const had = game.orders.length; tell({ listens: '', heardPad: 0x200 }); await soon('the button that was pressed is set', () => game.orders.slice(had)[0]?.pad === 0x200); } await soon('  and named', async () => await text('pad') === 'Right bumper');
check('it listens again', await press('#key') === '{"do":"listen","for":"key"}'); await soon('  and', async () => /Press a key/.test(await text('key'))); check('pressed again it stops', await press('#key') === '{"do":"stop"}'); { const had = game.orders.length; await wait(300); check('  and nothing is changed', game.orders.length === had && await text('key') === 'Q'); }
await press("[data-set='{\"key\":0}']"); await soon('no key at all', async () => await text('key') === 'None');
check('a look at it', await press('#look') === '{"do":"show","seconds":5}');
{ const had = game.orders.length; await js("(() => { const s = document.getElementById('seconds'); s.value = '120'; s.dispatchEvent(new Event('change')); })()"); await soon('how long a battery lasts', () => game.orders.slice(had)[0]?.seconds === 120); }
{ const had = game.orders.length; await js("(() => { const s = document.getElementById('noise'); s.value = '25'; s.dispatchEvent(new Event('change')); })()"); await soon('how far away the Alien hears it', () => game.orders.slice(had)[0]?.noise === 25); }
check('it is kept', (() => { const x = JSON.parse(read('settings.json')).xray; return x.enabled === true && x.key === 0 && x.pad === 0x200 && x.seconds === 120 && x.noise === 25; })());
tell({ problem: 'This works in the Steam release only, so far.' }); await soon('when it cannot work, it says why', async () => /Steam release only/.test(await text('problem')) && !await hidden('problem'));
check('an order that does not exist is refused', /no such order/.test(await js("drydock.apps.xray('explode').catch((e) => e.message)")));
check('no page and nothing in the host reported a problem', !/\] (error|warning):|page stopped|TypeError|Uncaught/.test(read('host.log')));
if (bad) console.log(`--- host\n${read('host.log')}`); clearTimeout(limit); host.kill(); console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
