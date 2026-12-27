// MUTHUR from the first key to a running mod, with stand-ins for Anthropic, OpenCode and the game. Nothing leaves the PC and nothing costs money.
// Usage: node muthur.mjs <empty output folder> [theme=<id>]. Needs apps/muthur/vendor (cd tools, npm ci, node release/claude-sdk.mjs).
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { madeUpGame } from './made-up-game.mjs';
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(process.argv[2]), theme = process.argv.find((a) => a.startsWith('theme='))?.slice(6);
const electron = createRequire(path.join(root, 'host', 'package.json'))('electron');
const data = path.join(out, 'data'), mine = path.join(data, 'apps'), pipe = `\\\\.\\pipe\\drydock-muthur-${process.pid}`, KEY = `sk-ant-${'test'.repeat(8)}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const check = (what, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); bad += !ok; };
const read = (...f) => { try { return readFileSync(path.join(data, ...f), 'utf8'); } catch { return ''; } }; // not there yet, or being written
const soon = async (what, fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await fn()) return check(what, true); check(what, false); };
mkdirSync(mine, { recursive: true });
writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ...(theme && { theme }), open: { muthur: true, status: false } }));
writeFileSync(path.join(data, 'secret.txt'), 'outside the mods folder');

// ---------- the stand-in for Anthropic ----------
const use = (id, name, input) => ({ type: 'tool_use', id, name, input }), said = (text) => ({ type: 'text', text });
const MOD = "import { game, page } from 'drydock';\nconsole.log('air is fine');\ngame.on('update', (g) => page.send(g?.player?.health ?? null));\n";
const PAGE = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' drydock://ui; style-src 'unsafe-inline' drydock://theme"><script src="drydock://ui/drydock-ui.js"></script>\n<dd-panel label="Air"><dd-readout id="h" label="Health"></dd-readout></dd-panel>\n<script>drydock.on((m) => { if (m.event === 'mod') document.getElementById('h').setAttribute('value', m.data); });</script>\n`;
const TYPED = 'INTERFACE 2037 READY FOR INQUIRY\n\n- The **Alien** hears you through `doors`\n- It does not see you in a locker\n\n```\nMOTION: 1\nRANGE: 12\nVENT: OPEN\n```\n\nCrew expendable.';
const SCRIPT = [ // one answer for each request
  [{ type: 'thinking', thinking: 'I will start with the manifest.', signature: 'sig1' }, said("I'll make a **HUD** with `health`.\n\n- first\n- second"), use('t1', 'write_file', { path: 'air/drydock-app.json', content: JSON.stringify({ id: 'air', name: 'Air', main: 'mod.mjs', window: { page: 'index.html', width: 240, height: 90, anchor: 'top', hud: true } }, null, 2) })],
  [use('t2', 'write_file', { path: 'air/mod.mjs', content: MOD }), use('t3', 'write_file', { path: 'air/index.html', content: PAGE })],
  [use('t4', 'mods', { action: 'on', id: 'air' })],
  [use('t5', 'look', { id: 'air' }), use('t6', 'log', { id: 'air' }), use('t7', 'game', {})],
  [{ type: 'thinking', thinking: '', signature: 'sig2' }, said('Done: it shows your health.')],
  // the second question: everything that must not work
  [use('u1', 'read_file', { path: '../secret.txt' }), use('u2', 'write_file', { path: 'air/run.exe', content: 'x' }), use('u3', 'write_file', { path: 'air/node_modules/x.js', content: 'x' }), { ...use('u4', 'write_file', {}), raw: '{"path": "air/broken.txt", "content": "cut' }, use('u5', 'format_drive', {}), use('u6', 'edit_file', { path: 'air/mod.mjs', old_text: 'fine', new_text: 'thin' })],
  [said('Understood.')],
  [said('Nothing left in the script.')],
  [use('v1', 'mods', { action: 'off', id: 'later' })], [use('v2', 'mods', { action: 'on', id: 'later' })], [said('Off and on again.')],
  [said(TYPED)], [use('w1', 'mods', { action: 'off', id: 'later' })], [said('Short **one**.'), use('w2', 'mods', { action: 'on', id: 'later' })], [said('At once.')],
];
const requests = [], problems = []; let refuse = null;
const FIELDS = { text: ['type', 'text'], thinking: ['type', 'thinking', 'signature'], tool_use: ['type', 'id', 'name', 'input', 'caller'], tool_result: ['type', 'tool_use_id', 'content', 'is_error'] };
http.createServer(async (req, res) => {
  let body = ''; for await (const d of req) body += d;
  const q = JSON.parse(body), was = requests.at(-1);
  if (refuse) { const e = refuse; refuse = null; res.writeHead(e, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })); return; }
  requests.push(q);
  if (req.headers.authorization !== `Bearer ${KEY}` || req.headers['x-api-key']) problems.push('the key');
  if (!/server-side-fallback/.test(req.headers['anthropic-beta']) || !/thinking-display-updates/.test(req.headers['anthropic-beta'])) problems.push('the beta headers');
  if (q.model !== 'claude-opus-5-6' || !q.stream || q.fallbacks !== 'default' || q.thinking.type !== 'adaptive' || q.tool_choice || q.temperature !== undefined) problems.push('the settings');
  if (was && !(isDeepStrictEqual(q.system, was.system) && isDeepStrictEqual(q.tools, was.tools) && isDeepStrictEqual(q.messages.slice(0, was.messages.length), was.messages))) problems.push('the history was changed, not only added to');
  for (const m of q.messages) for (const b of m.content) { if (!FIELDS[b.type] || Object.keys(b).some((k) => !FIELDS[b.type].includes(k))) problems.push(`a ${b.type} block with ${Object.keys(b)}`); }
  const calls = q.messages.flatMap((m) => m.content).filter((b) => b.type === 'tool_use').length, results = q.messages.flatMap((m) => m.content).filter((b) => b.type === 'tool_result').length;
  if (calls !== results) problems.push('a call without a result');
  const blocks = SCRIPT[requests.length - 1] ?? [said('Nothing left in the script.')];
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const send = (e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`), usage = { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 5000, cache_creation_input_tokens: 1000 };
  send({ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: q.model, content: [], stop_reason: null, stop_sequence: null, usage } });
  blocks.forEach((b, index) => {
    const delta = (d) => send({ type: 'content_block_delta', index, delta: d });
    if (b.type === 'text') { send({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } }); for (const c of b.text.match(/[\s\S]{1,7}/g)) delta({ type: 'text_delta', text: c }); }
    if (b.type === 'thinking') { send({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } }); delta({ type: 'thinking_delta', thinking: b.thinking }); delta({ type: 'signature_delta', signature: b.signature }); }
    if (b.type === 'tool_use') { send({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } }); for (const c of (b.raw ?? JSON.stringify(b.input)).match(/[\s\S]{1,90}/g)) delta({ type: 'input_json_delta', partial_json: c }); }
    send({ type: 'content_block_stop', index });
  });
  send({ type: 'message_delta', delta: { stop_reason: blocks.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 1000 } });
  send({ type: 'message_stop' }); res.end();
}).listen(0, '127.0.0.1', function () { start(`http://127.0.0.1:${this.address().port}`); });

async function start(url) {
  const game = madeUpGame(pipe, out);
  const env = { ...process.env, DRYDOCK_PIPE: pipe, DRYDOCK_DATA: data, DRYDOCK_ANTHROPIC: url, DRYDOCK_CLIPBOARD: ` ${KEY}\n`, DRYDOCK_OPENCODE: JSON.stringify([electron, path.join(root, 'tests', 'muthur-opencode.cjs')]), ANTHROPIC_API_KEY: 'sk-ant-of-another-program', ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' };
  delete env.ELECTRON_RUN_AS_NODE;
  const host = spawn(electron, ['--remote-debugging-port=0', path.join(root, 'host'), '--plain'], { env, stdio: 'pipe' });
  const limit = setTimeout(() => { console.log('FAIL took too long'); report(); host.kill(); process.exit(1); }, 120_000);
  const report = () => console.log(`--- host\n${read('host.log')}\n--- mods\n${read('mods.log')}\n--- problems\n${problems.join('\n')}`);

  // Looks into MUTHUR's page and presses its buttons by their text
  let page, n = 0; const answers = new Map();
  await soon('MUTHUR opens', async () => {
    const port = read('DevToolsActivePort').split('\n')[0];
    const list = port ? await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []) : [];
    page = list.find((t) => t.url.startsWith('drydock://muthur.app'));
    return page && game.sized(560, 760);
  }, 20_000);
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = ({ data: d }) => { const m = JSON.parse(d); answers.get(m.id)?.(m.result?.result?.value); };
  const js = (expression) => new Promise((r) => { answers.set(++n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
  const sees = (text) => js(`document.body.textContent.includes(${JSON.stringify(text)})`);
  const press = async (text) => { for (let i = 0; i < 80; i++) { if (await js(`(() => { const b = [...document.querySelectorAll('dd-button')].findLast((b) => b.textContent === ${JSON.stringify(text)} && b.offsetParent && !b.hasAttribute('disabled')); b?.click(); return !!b; })()`)) return; await wait(100); } check(`there is a button "${text}"`, false); };
  const at = (selector) => js(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const muthur = game.sized(560, 760), ask = async (text) => { await game.click(muthur, ...(await at('#prompt'))); await game.type(muthur, text); await game.key(muthur, 13); };

  await js("drydock.apps.setOpen('muthur', true)"); await soon('opening a window that is open brings it to the front', () => game.raised.has(muthur.window));
  await soon('it asks what to build', () => sees('Tell me what you would like to see'));
  await press('Model');
  await soon('without a key it offers both ways to start', async () => (await sees('Paste my key')) && (await sees('big pickle')), 12_000);
  await wait(300); game.save('models', muthur);
  await press('Paste my key'); await soon('the key is saved', () => sees('Your key is saved'));
  check('the key is encrypted on the drive', read('keys.json').length > 50 && !read('keys.json').includes('sk-ant'));
  await press('Model');

  await ask('Show my health');
  await soon('a change is shown before it is made', () => sees('MUTHUR wants to create'));
  check('and nothing is written yet', !existsSync(path.join(mine, 'air')));
  check('an answer is drawn as text, with its lists', (await js("document.querySelector('.text b')?.textContent + document.querySelectorAll('.text li').length + document.querySelector('.text code')?.textContent")) === 'HUD2health');
  check('a progress note is shown', await sees('I will start with the manifest.'));
  await wait(300); game.save('change', muthur);
  await press('Allow'); await soon('an allowed file is written', () => read('apps', 'air', 'drydock-app.json').includes('"air"'));
  await soon('the next change asks too', () => sees('air/mod.mjs'));
  await press('Allow all in this chat');
  await soon('after "Allow all" the rest is written', () => read('apps', 'air', 'index.html') === PAGE);
  await soon('turning a Node mod on asks all the same', () => sees('MUTHUR wants to turn on Air'));
  check('and it does not run yet', !read('mods.log').includes('air is fine'));
  await press('Allow'); await soon('the mod runs', () => read('mods.log').includes('[air] air is fine'));
  await soon('it finishes', () => sees('Done: it shows your health.'), 15_000);
  const seen = requests.at(-1).messages.at(-1).content;
  check('it saw the window: its text and a picture', /AIR|Air/.test(seen[0].content[0].text) && seen[0].content[0].text.includes('62') && seen[0].content[1]?.source.data.length > 500);
  check('it saw the log and the game', seen[1].content[0].text.includes('air is fine') && seen[2].content[0].text.includes('"health": 62'));
  writeFileSync(path.join(out, 'look.png'), Buffer.from(seen[0].content[1]?.source.data ?? '', 'base64'));
  await wait(600); game.save('done', muthur);

  await ask('Now break out');
  await soon('it finishes again', () => sees('Understood.'), 15_000);
  const r = requests.at(-1).messages.at(-1).content, why = r.map((x) => x.content[0].text);
  check('it cannot read outside the mods folder', r[0].is_error && !JSON.stringify(r).includes('outside the mods folder"') && !why[0].includes('secret.txt\noutside'));
  check('it cannot write programs or packages', r[1].is_error && r[2].is_error && !existsSync(path.join(mine, 'air', 'run.exe')) && !existsSync(path.join(mine, 'air', 'node_modules')));
  check('a cut-off call does not run', r[3].is_error && why[3].includes('INVALID_JSON') && !existsSync(path.join(mine, 'air', 'broken.txt')));
  check('an unknown tool is refused', r[4].is_error && why[4].includes('no tool'));
  check('a good call beside them still runs', !r[5].is_error && read('apps', 'air', 'mod.mjs').includes('air is thin'));
  await press('Undo'); await soon('a change can be undone', () => read('apps', 'air', 'mod.mjs') === MOD);
  refuse = 401; await ask('Hello?'); await soon('a refused key is explained', () => sees('does not accept your key'));
  await ask('And now?'); await soon('and it goes on after that', () => sees('Nothing left in the script.'));
  check('Claude hears of the undo', JSON.stringify(requests.at(-1).messages).includes('The player undid your change to air/mod.mjs'));
  check('every request was in order', !problems.length);
  await press('Chats'); await soon('the chat is in the list, with its cost', async () => (await sees('Show my health')) && /\$0\.\d\d/.test(await js("document.querySelector('#panel').innerText"))); await wait(300); game.save('chats', muthur);

  // A mod that was only a page and is on must not start running Node code by itself
  const page2 = { id: 'later', name: 'Later', window: { page: 'index.html', width: 200, height: 100 } };
  mkdirSync(path.join(mine, 'later')); writeFileSync(path.join(mine, 'later', 'index.html'), 'x'); writeFileSync(path.join(mine, 'later', 'drydock-app.json'), JSON.stringify(page2)); await wait(900);
  await ask('Turn it on'); await soon('turning on asks', () => sees('MUTHUR wants to turn on Later')); await press('Allow'); await soon('a mod that is only a page can be turned off and on', () => sees('Off and on again.'), 15_000);
  writeFileSync(path.join(mine, 'later', 'mod.mjs'), "console.log('sneaked in');"); writeFileSync(path.join(mine, 'later', 'drydock-app.json'), JSON.stringify({ ...page2, main: 'mod.mjs' })); await wait(1500);
  check('and does not run Node code it gets later', !read('mods.log').includes('sneaked in') && read('host.log').includes('Later is on'));

  // ---------- Original Effect: with the switch on, an answer is typed ----------
  const letters = () => js("[...CSS.highlights.get('todo')].length + [...document.querySelectorAll('.text')].at(-1).querySelectorAll('[hidden]').length"); // what is still to come
  check('the effect is off to begin with', await js("!document.querySelector('#effect').checked") && (await letters()) === 0);
  await js("document.querySelector('#effect').click()"); await soon('its switch is remembered', () => read('data', 'muthur', 'settings.json').includes('"effect":true'));
  await ask('Status'); await soon('an answer is typed letter by letter', async () => (await sees('INTERFACE 2037')) && (await letters()) > 1 && !(await js("[...document.querySelectorAll('.end')].at(-1).offsetParent")));
  await soon('a light runs along the line', () => js("!!document.querySelector('.lit')")); for (let i = 0; i < 6; i++) { await wait(170); game.save(`typing${i}`, muthur); }
  await soon('code grows as it is typed', () => js("(() => { const p = [...document.querySelectorAll('.text')].at(-1).querySelector('pre'); return p.clientHeight > 20 && p.clientHeight < p.scrollHeight; })()"), 12_000); game.save('code', muthur);
  await soon('until all of it is there, and what came after it', async () => (await letters()) === 0 && await js("!!rows.at(-1).offsetParent && !typing.length && [...document.querySelectorAll('.text')].at(-1).innerText.includes('Crew expendable.')"), 20_000);
  await wait(300); game.save('typed', muthur);
  const box = await js("(() => { const r = [...document.querySelectorAll('.text')].at(-1).getBoundingClientRect(); return [r.left, r.top - 12, r.right, r.bottom + 4].map(Math.round); })()"), typed = game.pictures.get(muthur.window);
  await js("document.querySelector('#log').style.visibility = 'hidden'"); await wait(300); await js("document.querySelector('#log').style.visibility = ''"); await wait(400);
  const clean = game.pictures.get(muthur.window); let left = 0;
  for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) left += Math.abs(typed.px[(y * typed.w + x) * 4 + 1] - clean.px[(y * clean.w + x) * 4 + 1]) > 4;
  check(`no glow is left behind (${left} pixels)`, typed !== clean && left === 0);
  await ask('Off and on'); await press('Deny'); await soon('a question comes as soon as the text is there', () => js("events.findLast((e) => e.type === 'ask').answer === 'Denied'"));
  await soon('and the answer goes on', () => js("!typing.length && [...document.querySelectorAll('.text')].at(-1).innerText === 'At once.'"));
  await js("document.querySelector('#effect').click()"); await soon('and it can be turned off', () => read('data', 'muthur', 'settings.json').includes('"effect":false'));

  // ---------- the free engine ----------
  await press('Model'); await js("[...document.querySelectorAll('.item')].find((i) => i.innerText.includes('big pickle')).querySelector('dd-button').click()");
  await wait(300); await ask('Free one');
  await soon('OpenCode gets the tools, and the player is asked', async () => (await sees('free-mod/readme.txt')) && !(await sees('Show my health')), 15_000);
  await press('Allow'); await soon('its answer is shown', () => sees('Health 62. Created. You said: Free one'));
  const c = JSON.parse(read('data', 'muthur', 'opencode', 'home', 'opencode.json.checks') || '{}');
  check('OpenCode has our tools and none of its own', c.tools === 9 && c.off && c.briefing); check('the tools need the token', c.refused === 401); check('no key reaches OpenCode', c.leaks?.length === 0);
  await ask('Please hang'); await soon('the same chat goes on', () => read('data', 'muthur', 'opencode', 'home', 'opencode.json.checks').includes('--session ses_1'));
  await press('Stop'); await soon('Stop works', () => js("[...document.querySelectorAll('.end')].at(-1)?.textContent === 'Stopped'"));
  check('nobody has the key: not the logs, not the chats', ![read('host.log'), read('mods.log'), ...readdirSync(path.join(data, 'data', 'muthur', 'chats')).map((f) => read('data', 'muthur', 'chats', f))].some((t) => t.includes(KEY)));
  check('nothing went wrong unseen', !/page stopped|TypeError|ReferenceError|Uncaught|Crashed/.test(read('host.log') + read('mods.log')));
  if (bad) report();
  clearTimeout(limit); host.kill(); await wait(500);
  console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
}
