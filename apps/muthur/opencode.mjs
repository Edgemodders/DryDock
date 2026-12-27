// OpenCode as MUTHUR's engine: its free models, no key and no account. MUTHUR runs the unmodified OpenCode program once for each turn and gives
// it MUTHUR's tools over MCP, on this PC only. OpenCode's own tools (files, commands, the web) are turned off.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export const VERSION = '1.19.6';
const PACKAGE = { url: `https://registry.npmjs.org/opencode-windows-x64/-/opencode-windows-x64-${VERSION}.tgz`, sha512: 'qCh34hNhX4yaNmOfXZXjxbai5Y/HXgTgWKaTk/5TfDEAs+0QWr9OFiebJU/J3tvZnCLktjsEMAXJsoYwKI2mxg==' }; // as npm lists it
const OWN = ['bash', 'edit', 'webfetch', 'websearch', 'external_directory', 'read', 'glob', 'grep', 'list', 'lsp', 'task', 'skill', 'todowrite', 'question']; // OpenCode's tools

export class OpenCode {
  // folder: for the program and everything it saves. command: another program in its place, for tests.
  constructor({ folder, tools, command = null }) {
    Object.assign(this, { folder, tools, run: null, models: [], problem: null });
    this.exe = join(folder, VERSION, 'opencode.exe');
    this.command = command ?? [this.exe];
    this.there = () => !!command || existsSync(this.exe);
  }

  // Downloads the program from npm and checks it. progress(received, total)
  async get(progress) {
    const part = join(this.folder, 'download'), file = join(part, 'opencode.tgz');
    rmSync(part, { recursive: true, force: true }); mkdirSync(part, { recursive: true });
    try {
      let res;
      try { res = await fetch(PACKAGE.url); } catch { throw new Error(`Could not reach npm. If a firewall asks about DryDock.exe or blocks it, allow it: ${process.execPath}`); }
      if (!res.ok) throw new Error(`npm answered ${res.status}`);
      const total = Number(res.headers.get('content-length')) || 0, hash = createHash('sha512'), out = createWriteStream(file);
      let got = 0, told = 0;
      for await (const chunk of res.body) {
        hash.update(chunk); got += chunk.length;
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        if (Date.now() - told > 300) { told = Date.now(); progress(got, total); }
      }
      await new Promise((resolve, reject) => { out.on('error', reject); out.end(resolve); });
      if (hash.digest('base64') !== PACKAGE.sha512) throw new Error('The download is not the file we expect, so it was thrown away');
      progress(got, got);
      const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
      await new Promise((resolve, reject) => spawn(tar, ['-xzf', file, '-C', part], { windowsHide: true }).on('error', reject).on('exit', (c) => (c === 0 ? resolve() : reject(new Error('Could not unpack the download')))));
      for (const d of readdirSync(this.folder)) if (/^\d/.test(d)) rmSync(join(this.folder, d), { recursive: true, force: true }); // an older version
      mkdirSync(join(this.folder, VERSION), { recursive: true });
      renameSync(join(part, 'package', 'bin', 'opencode.exe'), this.exe);
    } finally { rmSync(part, { recursive: true, force: true }); }
  }

  // Its own settings, chats and home, away from the player's own OpenCode. No key or token of the player's other programs is passed on.
  start(args, port = 0) {
    const home = join(this.folder, 'home'), work = join(home, 'work'), config = join(home, 'opencode.json');
    mkdirSync(work, { recursive: true });
    writeFileSync(config, JSON.stringify({
      $schema: 'https://opencode.ai/config.json', share: 'disabled', autoupdate: false, snapshot: false, instructions: [join(home, 'briefing.md')], permission: Object.fromEntries(OWN.map((t) => [t, 'deny'])),
      ...(port && { mcp: { drydock: { type: 'remote', url: `http://127.0.0.1:${port}/mcp`, headers: { Authorization: `Bearer ${this.token}` }, oauth: false, timeout: 3_600_000 } } }),
    }));
    const env = { HOME: home, USERPROFILE: home, OPENCODE_CONFIG: config };
    for (const k of ['SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'LANG']) if (process.env[k]) env[k] = process.env[k];
    for (const k of ['CONFIG', 'DATA', 'CACHE', 'STATE']) env[`XDG_${k}_HOME`] = join(home, k.toLowerCase());
    for (const k of ['CLAUDE_CODE', 'DEFAULT_PLUGINS', 'LSP_DOWNLOAD', 'AUTOUPDATE']) env[`OPENCODE_DISABLE_${k}`] = '1';
    const [exe, ...first] = this.command;
    return spawn(exe, [...first, ...args], { cwd: work, env: { ...env, ...(first.length && { ELECTRON_RUN_AS_NODE: '1' }) }, windowsHide: true });
  }
  stop(p) { if (p.exitCode === null) spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }); } // with the programs it started

  // Asks OpenCode which free models there are today.
  async list() {
    const p = this.start(['models']);
    let out = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', () => {}); p.stdin.on('error', () => {}); p.stdin.end();
    const limit = setTimeout(() => this.stop(p), 60_000);
    await new Promise((resolve, reject) => p.on('error', reject).on('exit', resolve)).finally(() => clearTimeout(limit));
    this.models = [...new Set(out.match(/^opencode\/[\w.-]+$/gm) ?? [])].map((id) => ({ id, name: id.slice(9).replace(/-free$/, '').replaceAll('-', ' '), about: 'Free' }));
    if (!this.models.length) throw new Error('OpenCode did not list any models. Try again later.');
    return this.models;
  }

  // MUTHUR's tools for OpenCode: a small MCP server that only this PC can reach, and only with this session's token.
  async serve() {
    if (this.port) return this.port;
    this.token = randomBytes(32).toString('hex');
    const expected = Buffer.from(`Bearer ${this.token}`);
    const server = http.createServer(async (req, res) => {
      const given = Buffer.from(req.headers.authorization ?? '');
      if (given.length !== expected.length || !timingSafeEqual(given, expected) || req.headers.origin) { res.writeHead(401).end(); return; }
      if (req.method !== 'POST') { res.writeHead(405).end(); return; }
      let body = '';
      for await (const d of req) { body += d; if (body.length > 4_000_000) { res.writeHead(413).end(); return; } }
      let m; try { m = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
      if (m.id === undefined) { res.writeHead(202).end(); return; }
      // An answer may have to wait for the player, so it is a stream that stays awake.
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      const awake = setInterval(() => res.write(': waiting\n\n'), 10_000);
      let answer;
      try { answer = { result: await this.reply(m) }; } catch (e) { answer = { error: { code: -32601, message: e.message } }; }
      clearInterval(awake);
      res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, ...answer })}\n\n`);
    });
    this.port = await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, '127.0.0.1', () => resolve(server.address().port)); });
    return this.port;
  }
  async reply({ method, params }) {
    if (method === 'initialize') return { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'drydock', version: '1' } };
    if (method === 'ping') return {};
    if (method === 'tools/list') return { tools: this.tools.map(({ input_schema, ...t }) => ({ ...t, inputSchema: input_schema })) };
    if (method !== 'tools/call') throw new Error('not supported');
    if (!this.run) return { isError: true, content: [{ type: 'text', text: 'This turn is over.' }] };
    const { failed, blocks } = await this.run(params?.name, params?.arguments ?? {});
    return { isError: failed, content: blocks.map((b) => (b.type === 'image' ? { type: 'image', data: b.data, mimeType: 'image/png' } : b)) };
  }

  // One turn. Resolves with { session, problem }.
  async turn({ model, system, session, text, signal, say, run }) {
    if (!/^opencode\/[\w.-]+$/.test(model)) throw new Error('that is not an OpenCode model');
    const port = await this.serve();
    mkdirSync(join(this.folder, 'home'), { recursive: true });
    writeFileSync(join(this.folder, 'home', 'briefing.md'), `${system}\n\nYour tools are the ones whose names start with drydock_. Use only those: you have no other access to this PC.`);
    this.run = run;
    say.doing('Waiting for the model');
    const p = this.start(['run', '--format', 'json', '--model', model, ...(session ? ['--session', session] : [])], port);
    const stop = () => this.stop(p);
    signal.addEventListener('abort', stop);
    p.stdin.on('error', () => {}); p.stdin.end(text); // not on the command line: other programs can read that
    let problem = null, said = false, last = '', errors = '';
    p.stderr.on('data', (d) => { errors = (errors + d).slice(-2000); });
    const slow = setTimeout(() => { if (!said) say.note('The free model has not answered yet. Free models can be busy: wait a little longer, or press Stop and pick another one.'); }, 40_000);
    createInterface({ input: p.stdout }).on('line', (line) => {
      let e; try { e = JSON.parse(line); } catch { return; }
      session = e.sessionID ?? session;
      last = e.type === 'step_finish' ? last : e.type;
      if (e.type === 'text' && e.part?.text?.trim()) { said = true; say.text(); say.more(e.part.text.trim()); say.doing('Waiting for the model'); }
      else if (e.type === 'tool_use' || e.type === 'step_start') said = true;
      else if (e.type === 'error') problem = String(e.error?.data?.message ?? e.error?.message ?? e.error?.name ?? 'OpenCode reported a problem');
    });
    try {
      const code = await new Promise((resolve, reject) => p.on('error', reject).on('close', resolve));
      if (signal.aborted) return { session, problem: null };
      if (!problem && code) problem = `OpenCode ended with a problem: ${errors.trim().split('\n').at(-1) || `code ${code}`}`;
      if (!problem && last !== 'text') problem = 'The model stopped without an answer. Say "go on", or pick another model.';
      if (/usage limit/i.test(problem)) problem = 'The free models are used up for now, or OpenCode refuses this version. Try another model, or try again later.';
      else if (/connect/i.test(problem)) problem = `OpenCode could not reach its models. If a firewall asks about opencode.exe or blocks it, allow it: ${this.exe}`;
      return { session, problem };
    } finally { clearTimeout(slow); signal.removeEventListener('abort', stop); this.run = null; }
  }
}
