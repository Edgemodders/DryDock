// Is there a newer DryDock? Asks GitHub for the newest release, fetches it, and has install.js put it in once the game is closed.
// Unless the player turned auto-update on, it never goes online by itself: only when they press Look now or Update.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');

const REPO = 'https://github.com/Edgemodders/DryDock/', LATEST = 'https://api.github.com/repos/Edgemodders/DryDock/releases/latest';
const DAY = 24 * 3600_000, HOUR = 3600_000;
const HEADERS = { 'User-Agent': 'DryDock', Accept: 'application/vnd.github+json' }; // GitHub wants a name. It gets nothing about the player

const parts = (v) => /^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(v ?? '')?.slice(1).map(Number);
function newer(a, b) { // is version a newer than b? Anything but plain numbers is not
  const x = parts(a), y = parts(b);
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}
// What we need of GitHub's answer, or null when it is no newer release that we can check.
function pick(release, version, site = REPO) {
  if (!release || release.draft || release.prerelease || !newer(release.tag_name, version)) return null;
  const is = parts(release.tag_name).join('.'), a = release.assets?.find((x) => x.name === `DryDock-${is}.zip`), sha256 = /^sha256:([0-9a-f]{64})$/.exec(a?.digest)?.[1];
  if (!sha256 || !(a.size > 0 && a.size < 1e9) || !String(a.browser_download_url).startsWith(`${site}releases/download/`)) return null;
  return { version: is, size: a.size, sha256, file: a.browser_download_url, page: `${REPO}releases/tag/v${is}` };
}
const plain = (e) => (e.code === 'ENOSPC' ? 'There is not enough room on the disk.' : ['EPERM', 'EACCES', 'EBUSY'].includes(e.code) ? 'Windows did not let DryDock change its files.' : `It did not work: ${e.message}.`);

class Updates {
  // version: the one that runs. folder: where downloads go. game: the folder DryDock is installed in, or null. saved: { auto, at, found, told, skip }, kept by save().
  // tell(title, text, tone): a message for the player. standIn: a test's own GitHub.
  constructor({ version, folder, game, saved, save, fetch, onChange, tell, log, standIn = null }) {
    Object.assign(this, { version, folder, game, saved, save, fetch, onChange, tell, log });
    this.latest = standIn ? `${standIn}latest` : LATEST; this.site = standIn ?? REPO;
    this.lost = !game; // DryDock is not where a download puts it, so it cannot replace itself
    this.state = 'none'; this.found = null; this.done = 0; this.problem = '';
    if (saved.found && newer(saved.found.version, version)) { this.found = saved.found; this.state = 'new'; }
  }
  at(...p) { return path.join(this.folder, ...p); }
  now() { const f = this.found; return { state: this.state, version: f?.version, size: f?.size, done: this.done, lost: this.lost, problem: this.problem, auto: this.saved.auto === true, mine: this.version }; }
  become(state, problem = '') { this.state = state; this.problem = problem; this.onChange(); }

  // What came of the last time, and what still waits. With auto-update on, it then looks once a day.
  async start() {
    let result = null, ready = null;
    try { result = JSON.parse(fs.readFileSync(this.at('result.json'), 'utf8')); fs.rmSync(this.at('result.json')); } catch { /* nothing happened */ }
    try { ready = JSON.parse(fs.readFileSync(this.at('ready.json'), 'utf8')); } catch { /* nothing waits */ }
    if (result?.problem?.code === 'RUNNING') result = null; // the game was started again at once: it goes in the next time
    if (result && !result.problem) this.tell(`DryDock is now ${this.version}`, 'The update is in. The changelog on aliendrydock.ai says what is new.', 'ok');
    if (ready && newer(ready.version, this.version) && !this.lost && fs.existsSync(this.at('new'))) {
      if (!this.found || this.found.version === ready.version) { this.found = ready; this.become('ready', result?.problem ? plain({ code: result.problem.code, message: result.problem.text }) : ''); }
    }
    if (result?.problem) this.tell(`DryDock is still ${this.version}`, `The update could not be put in. ${plain({ code: result.problem.code, message: result.problem.text })}`, 'warn');
    if (this.state !== 'ready') await this.clean();
    this.timer = setInterval(() => this.look(), HOUR); this.timer.unref?.();
    setTimeout(() => this.look(), this.site === REPO ? 20_000 : 0).unref?.(); // the game is starting, and comes first
  }
  clean() { return fs.promises.rm(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); } // install.js may still be closing: the next start does it

  // asked: the player wants to know now, and hears it also when there is nothing.
  async look(asked = false) {
    const age = Date.now() - (this.saved.at ?? 0);
    if (!asked && (this.saved.auto !== true || (age >= 0 && age < DAY))) return;
    if (this.looking || this.state === 'loading' || this.state === 'unpacking') return;
    this.looking = true;
    try {
      const res = await this.fetch(this.latest, { headers: HEADERS, signal: AbortSignal.timeout(20_000), credentials: 'omit' });
      if (!res.ok && res.status !== 404) throw new Error(`GitHub answered ${res.status}`); // 404: no release yet
      const found = res.ok ? pick(await res.json(), this.version, this.site) : null;
      Object.assign(this.saved, { at: Date.now(), found }); this.save();
      if (!found) { if (this.state === 'new') { this.found = null; this.become('none'); } }
      else if (this.state !== 'ready' || newer(found.version, this.found.version)) { const same = found.version === this.found?.version; this.found = found; this.become('new', same ? this.problem : ''); }
      if (asked && !found) this.tell(`DryDock ${this.version}`, 'This is the newest version.', 'ok');
      if (found && this.state === 'new' && (asked || this.saved.told !== found.version)) {
        this.saved.told = found.version; this.save();
        this.log(`DryDock ${found.version} is out`);
        this.tell(`DryDock ${found.version} is out`, `You have ${this.version}.${this.lost ? '' : this.wants() ? ' The new one goes in when you close the game.' : ' The DryDock button has the update.'}`, '');
      }
      if (this.wants()) this.load();
    } catch (e) { this.log(`Looking for a new version: ${e.message}`); if (asked) this.tell('No answer', 'DryDock could not reach GitHub. A firewall may be in the way.', 'warn'); } finally { this.looking = false; }
  }
  wants() { return this.saved.auto === true && this.state === 'new' && !this.lost && this.saved.skip !== this.found.version; } // shall it be fetched without asking?
  setAuto(on) {
    this.saved.auto = on; delete this.saved.skip; this.save(); this.onChange();
    if (!on) this.drop(false); else if (this.wants()) this.load(); else { this.saved.at = 0; this.look(); }
  }

  async load() {
    if (this.state !== 'new' || this.lost) return;
    if (this.problem) { this.problem = ''; await this.look(true); if (this.state !== 'new') return; } // perhaps the file on GitHub was replaced since
    const { file, size, sha256, version } = this.found, stop = this.stopper = new AbortController();
    this.done = 0; this.become('loading');
    try {
      await this.clean(); fs.mkdirSync(this.folder, { recursive: true });
      const zip = this.at('DryDock.zip'), hash = createHash('sha256');
      let quiet; const alive = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(new Error('the download stood still')), 60_000); };
      const out = await fs.promises.open(zip, 'w');
      try {
        alive();
        const res = await this.fetch(file, { headers: { 'User-Agent': HEADERS['User-Agent'] }, signal: stop.signal, credentials: 'omit' });
        if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
        let told = 0;
        for await (const piece of res.body) {
          alive(); this.done += piece.length;
          if (this.done > size) throw new Error('the download is not the file GitHub lists');
          hash.update(piece); await out.write(piece);
          if (Date.now() - told > 250) { told = Date.now(); this.onChange(); }
        }
      } finally { clearTimeout(quiet); await out.close(); }
      if (this.done !== size || hash.digest('hex') !== sha256) throw new Error('the download is not the file GitHub lists');
      this.become('unpacking');
      fs.mkdirSync(this.at('new'));
      await new Promise((resolve, reject) => { // Windows' own tar reads .zip, and writes nothing outside the folder
        const tar = spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', this.at('new')], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], signal: stop.signal });
        let said = ''; tar.stderr.on('data', (d) => { said = (said + d).slice(-300); });
        tar.on('error', reject); tar.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`it could not be unpacked (${said.trim() || code})`))));
      });
      await fs.promises.rm(zip, { force: true });
      if (!fs.existsSync(this.script())) throw new Error('the download is not the DryDock it should be');
      fs.writeFileSync(this.at('ready.json'), JSON.stringify(this.found));
      this.log(`DryDock ${version} is ready`); this.become('ready');
    } catch (e) {
      const own = stop.signal.aborted && stop.signal.reason?.message === 'stopped';
      if (!own) this.log(`The update: ${e.stack}`);
      await this.clean();
      this.become('new', own ? '' : plain(stop.signal.aborted ? stop.signal.reason : e));
    }
  }
  async drop(skip = true) { // the player changed their mind; auto-update leaves this version alone then
    if (skip && this.found) { this.saved.skip = this.found.version; this.save(); }
    if (this.state === 'loading' || this.state === 'unpacking') this.stopper.abort(new Error('stopped'));
    else if (this.state === 'ready') { await this.clean(); this.become('new'); }
  }

  script() { return this.at('new', 'scripts', 'DryDock', 'host', 'resources', 'app', 'install.js'); }
  // DryDock is closing. The new version's own program waits until everything is closed, and swaps the files.
  putIn(restart) {
    if (this.state !== 'ready') return false;
    const what = { game: this.game, from: this.at('new'), version: this.found.version, result: this.at('result.json'), logFile: path.join(this.folder, '..', 'update.log'), restart };
    spawn(this.at('new', 'scripts', 'DryDock', 'host', 'DryDock.exe'), [this.script(), JSON.stringify(what)], { cwd: this.folder, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, detached: true, stdio: 'ignore', windowsHide: true }).on('error', (e) => this.log(`The update: ${e.message}`)).unref();
    this.log(`Closing, and then DryDock ${this.found.version} is put in`);
    return true;
  }
}
module.exports = { Updates, newer, pick };
