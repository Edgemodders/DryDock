// The Test Bench, with a made-up game at the other end of the pipe: what each button asks for, and what the window shows. Needs no graphics card.
// Usage: node bench.mjs <empty output folder> [theme=<id>]. Saves pictures of the window in "pictures".
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { madeUpGame } from './made-up-game.mjs';
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(process.argv[2]), theme = process.argv.find((a) => a.startsWith('theme='))?.slice(6), data = path.join(out, 'data'), pipe = `\\\\.\\pipe\\drydock-bench-${process.pid}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), read = (f) => { try { return readFileSync(path.join(data, f), 'utf8'); } catch { return ''; } };
let bad = 0; const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); bad += !ok; };
const soon = async (what, fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await fn()) return check(what, true); check(what, false); };
mkdirSync(data, { recursive: true }); writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...(theme && { theme }), open: { bench: true, status: false } }));

const game = madeUpGame(pipe, out), env = { ...process.env, DRYDOCK_PIPE: pipe, DRYDOCK_DATA: data, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }; delete env.ELECTRON_RUN_AS_NODE;
const host = spawn(createRequire(path.join(root, 'host', 'package.json'))('electron'), ['--remote-debugging-port=0', path.join(root, 'host'), '--plain'], { env, stdio: 'pipe' });
const limit = setTimeout(() => { console.log(`FAIL took too long\n${read('host.log')}`); host.kill(); process.exit(1); }, 50_000);

let target; await soon('the window opens', async () => { const port = read('DevToolsActivePort').split('\n')[0]; target = port && (await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => [])).find((t) => t.url.startsWith('drydock://bench.app')); return !!target; }, 20_000);
const ws = new WebSocket(target.webSocketDebuggerUrl), answers = new Map(); let n = 0; await new Promise((r) => { ws.onopen = r; }); ws.onmessage = ({ data: d }) => { const m = JSON.parse(d); answers.get(m.id)?.(m.result?.exceptionDetails ? `error: ${m.result.exceptionDetails.exception?.description}` : m.result?.result?.value); };
const js = (expression) => new Promise((r) => { answers.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
const press = async (q) => { const had = game.orders.length; await js(`document.querySelector(${JSON.stringify(q)}).click()`); for (let i = 0; i < 40 && game.orders.length === had; i++) await wait(50); const { cmd, ...o } = game.orders.slice(had)[0] ?? {}; return JSON.stringify(o); };
const shown = (id) => js(`document.getElementById('${id}').getAttribute('value')`), tell = (more) => game.send({ event: 'alien', alien: Object.assign(game.alien, more) }), window_ = () => game.sized(480, 930);
const here = { distance: 12.4, speed: 0, aware: 0, action: 1, branch: 0, crouched: false, ours: false, can: true, vent: false, backstage: false };

await soon('without an Alien it says so', async () => await shown('where') === 'none here');
tell({ here: { ...here } }); await soon('it shows the Alien', async () => await shown('where') === '12 m, 0.0 m/s' && await shown('mood') === 'unaware' && await shown('does') === 'waits');
check('ten seconds', await press('[data-seconds="10"]') === '{"do":"crawl","seconds":10}'); await soon('it says that the Alien waits', async () => /^waits for its chance, 10 s/.test(await shown('crawls')));
tell({ left: 7.2, steps: 3, here: { ...here, action: 56, speed: 1.06, aware: 1, ours: true, crouched: true } }); await soon('and that it crawls', async () => await shown('crawls') === 'on the floor, 8 s' && await shown('mood') === 'creeping');
check('silent footsteps always', await press('[data-feet="2"]') === '{"do":"set","feet":2}'); check('as they are', await press('[data-feet="0"]') === '{"do":"set","feet":0}'); check('only in a crawl', await press('[data-feet="1"]') === '{"do":"set","feet":1}');
check('on the ceiling', await press('[data-where="1"]') === '{"do":"set","where":1}'); tell({ high: 0.4 }); await soon('it says that it is on its way', async () => await shown('crawls') === 'on its way, 8 s'); tell({ high: 1 }); await soon('and that it is there', async () => await shown('crawls') === 'on the ceiling, 8 s');
check('on a wall', await press('[data-where="2"]') === '{"do":"set","where":2}'); await soon('it says that too', async () => await shown('crawls') === 'on a wall, 8 s');
check('a silent body', await press('[data-rustle="true"]') === '{"do":"set","rustle":true}'); check('it cannot grab you', await press('#safe') === '{"do":"set","safe":true}');
check('it may stay down when it attacks', await press('[data-rise="false"]') === '{"do":"set","rise":false}'); check('or stand up', await press('[data-rise="true"]') === '{"do":"set","rise":true}');
check('nothing notices you', await press('[data-notice="2"]') === '{"do":"set","notice":2}'); await soon('the window shows it', async () => await js("document.querySelector('[data-notice=\"2\"]').hasAttribute('active')") === true); check('only by sound', await press('[data-notice="1"]') === '{"do":"set","notice":1}'); check('and as always', await press('[data-notice="0"]') === '{"do":"set","notice":0}');
check('it attacks androids', await press('[data-androids="true"]') === '{"do":"set","androids":true}'); await soon('the window shows that', async () => await js("document.querySelector('[data-androids=\"true\"]').hasAttribute('active') && !document.querySelector('[data-androids=\"false\"]').hasAttribute('active')") === true); check('or leaves them alone', await press('[data-androids="false"]') === '{"do":"set","androids":false}');
check('jump up', await press('[data-do="jump"]') === '{"do":"jump","seconds":10}'); await soon('it says that it waits to jump', async () => await shown('crawls') === 'waits to jump'); tell({ jump: 2 }); await soon('and that it jumps', async () => await shown('crawls') === 'jumps up'); tell({ jump: 0 });
check('bring it here', await press('[data-do="bring"]') === '{"do":"bring"}'); tell({ bring: true, said: 'no Alien here yet: asked the level for one' }); await soon('it says what happens', async () => /asked the level for one/.test(await js("document.getElementById('notes').textContent")) && await js("document.querySelector('[data-do=\"bring\"]').hasAttribute('active')") === true); tell({ bring: false, said: 'it is here' }); await soon('and that it is here', async () => /it is here/.test(await js("document.getElementById('notes').textContent")));
check('send it away', await press('[data-do="away"]') === '{"do":"away"}'); tell({ on: true });
check('suspicious', await press('[data-do="suspicious"]') === '{"do":"suspicious"}'); check('alerted', await press('[data-do="alerted"]') === '{"do":"alerted"}');
tell({ again: 1, attacks: 1, here: { ...here, action: 83, aware: 2, distance: 4, ours: true, crouched: true } }); await wait(500); game.save('bench-crawls', window_());
check('nothing is cut off', await js("(() => { const m = document.querySelector('dd-window').shadowRoot.querySelector('main'); return m.scrollHeight <= m.clientHeight + 1 && m.scrollWidth <= m.clientWidth + 1; })()") === true);
check('it writes down what the game does', /the game stood it up; down again\n.*an attack was held back/.test(await js("document.getElementById('notes').textContent")));
check('stay down', await press('[data-seconds="0"]') === '{"do":"crawl","seconds":0}'); check('stand up', await press('[data-do="stand"]') === '{"do":"stand"}');
tell({ here: { ...here, vent: true, crouched: true } }); await soon('in a vent it says that', async () => await shown('does') === 'in a vent' && await shown('crawls') === 'by itself'); await wait(300); game.save('bench-stands', window_());
check('it writes down what happened', /you: stand[\s\S]*it is gone: in a vent[\s\S]*up again; 3 footsteps kept silent/.test(await js("document.getElementById('notes').textContent")));
delete game.alien.here; tell({ problem: 'This works in the Steam release only, so far.' }); await soon('when it cannot work, it says why and its buttons are off', async () => /Steam release only/.test(await js("document.getElementById('problem').textContent")) && await js("[...document.querySelectorAll('dd-button')].every((b) => b.hasAttribute('disabled'))") === true); await wait(300); game.save('bench-problem', window_());
check('an order that does not exist is refused', /no such order/.test(await js("drydock.apps.alien('explode').catch((e) => e.message)")));
// The UI kit's drop-down menu, put into this window for the test
await js("(() => { const s = document.createElement('dd-select'); s.id = 'pick'; s.innerHTML = ['Apple', 'Bread', 'Beans', 'Milk', ...Array.from({ length: 20 }, (_, i) => `Item ${i}`)].map((t, i) => `<option value='v${i}'${i === 1 ? ' selected' : ''}>${t}</option>`).join(''); s.onchange = () => { window.changes = (window.changes ?? 0) + 1; }; document.querySelector('dd-window').prepend(s); })()");
const pick = () => js("(() => { const s = document.getElementById('pick'), l = document.querySelector('.dd-list'); return `${s.value} ${window.changes ?? 0} ${l ? `open ${[...l.children].findIndex((r) => r.hasAttribute('data-active'))}` : 'closed'}`; })()"), key = (k) => js(`document.getElementById('pick').shadowRoot.querySelector('button').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, composed: true, cancelable: true }))`);
const after = async (what, want, ...keys) => { for (const k of keys) await key(k); const is = await pick(); check(`the menu: ${what}${is === want ? '' : ` (${is})`}`, is === want); };
await after('shows what is chosen', 'v1 0 closed'); await after('opens on it', 'v1 0 open 1', 'Enter'); await after('arrows move, and stop at the ends', 'v1 0 open 0', 'ArrowUp', 'ArrowUp'); await after('End goes to the last', 'v1 0 open 23', 'End');
check('the menu: a long list scrolls, inside the window', await js("(() => { const l = document.querySelector('.dd-list'), r = l.getBoundingClientRect(); return l.scrollHeight > l.clientHeight && l.scrollTop > 0 && r.bottom <= innerHeight; })()") === true);
await after('Esc changes nothing', 'v1 0 closed', 'Escape'); await after('Enter picks', 'v2 1 closed', 'Enter', 'ArrowDown', 'Enter'); await after('a letter jumps to the next with it', 'v1 2 closed', 'b'); await after('the same one again is no change', 'v1 2 closed', 'Enter', 'Enter');
await js("document.getElementById('pick').open()"); await wait(100); game.send({ event: 'shown', input: false, all: false }); await soon('the menu: closes when the mouse goes back to the game', async () => await pick() === 'v1 2 closed');
await js("document.getElementById('pick').value = 'v3'"); await after('a value can be set', 'v3 2 closed'); await js("document.getElementById('pick').replaceChildren(...[['x', 'X'], ['y', 'Y']].map(([v, t]) => new Option(t, v)))"); await after('and new choices', 'x 2 closed');
check('no page and nothing in the host reported a problem', !/\] (error|warning):|page stopped|TypeError|Uncaught/.test(read('host.log')));
if (bad) console.log(`--- host\n${read('host.log')}`); clearTimeout(limit); host.kill(); console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
