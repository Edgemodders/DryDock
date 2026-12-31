// Builds the player's download from what plugin\build.bat built.
//
//   plugin\build.bat
//   cd tools && npm ci && node release\package.mjs
//
// Output: build/release/DryDock-<version>.zip, laid out like the game's folder (the one with AI.exe):
//   winmm.dll                    the Ultimate ASI Loader (MIT), as its authors built it, under a name no other mod uses
//   scripts/DryDock.asi          the plugin
//   scripts/global.ini           keeps the loader from starting other .asi files beside the game
//   scripts/DryDock/host/        DryDock.exe, the tray app, with its own Electron. The plugin starts it with the game
//   scripts/DryDock/             README.txt, LICENSE.txt, THIRD-PARTY-NOTICES.txt, and files.json: every file's sha256, for the updater
// and build/release/DryDock-<version>-nexus.zip, the same without the updater: Nexus Mods does not allow files that update themselves.
import { packager } from '@electron/packager';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { version, devDependencies, name, description } = JSON.parse(readFileSync(join(root, 'host', 'package.json'), 'utf8'));
const out = join(root, 'build', 'release'), stage = join(out, 'game'), cache = join(root, 'build', 'cache');
const zip = join(out, `DryDock-${version}.zip`), nexus = join(out, `DryDock-${version}-nexus.zip`);
const UPDATER = ['update.js', 'install.js'];
const LOADER = {
  url: 'https://github.com/ThirteenAG/Ultimate-ASI-Loader/releases/download/v10.1.4/Ultimate-ASI-Loader-NoPDB.zip',
  sha256: '3b4b3a491ae0a55cb9c2a4ad0106dc4126368a7efb2e02d39d4f7119fd129a0a', // as GitHub lists it for this release
};
const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'); // Windows' own: it reads and writes .zip
const run = (args, cwd) => { if (spawnSync(tar, args, { cwd, stdio: 'inherit' }).status !== 0) throw new Error(`tar ${args[0]} failed`); };

const plugin = join(root, 'plugin', 'build', 'DryDock.asi');
if (!existsSync(plugin)) throw new Error('plugin/build/DryDock.asi is missing: run plugin\\build.bat first');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(stage, 'scripts', 'DryDock'), { recursive: true });
mkdirSync(cache, { recursive: true });
if (spawnSync(process.execPath, [join(root, 'tools', 'release', 'claude-sdk.mjs')], { stdio: 'inherit' }).status !== 0) throw new Error('claude-sdk.mjs failed');

// 1. The loader. The file must be exactly the one we tested.
const saved = join(cache, `loader-${LOADER.sha256.slice(0, 12)}.zip`);
if (!existsSync(saved)) {
  const res = await fetch(LOADER.url);
  if (!res.ok) throw new Error(`The ASI loader could not be downloaded: ${res.status}`);
  writeFileSync(saved, Buffer.from(await res.arrayBuffer()));
}
const sum = createHash('sha256').update(readFileSync(saved)).digest('hex');
if (sum !== LOADER.sha256) { rmSync(saved); throw new Error(`The ASI loader is not the file we expect (sha256 ${sum})`); }
run(['-xf', saved, '-C', cache, 'dinput8.dll']);
cpSync(join(cache, 'dinput8.dll'), join(stage, 'winmm.dll'));

// 2. The tray app. Its code lies in resources/app, and the apps, themes and UI kit in resources/, one folder up, as in the repo.
const app = join(out, 'app');
mkdirSync(app);
for (const f of readdirSync(join(root, 'host'))) if (/\.m?js$/.test(f) || f === 'icons') cpSync(join(root, 'host', f), join(app, f), { recursive: true });
writeFileSync(join(app, 'package.json'), JSON.stringify({ name, version, description, license: 'MIT', main: 'main.js' }, null, 2));
const [built] = await packager({
  dir: app, out: join(out, 'electron'), name: 'DryDock', executableName: 'DryDock', platform: 'win32', arch: 'x64', electronVersion: devDependencies.electron, appVersion: version,
  icon: join(root, 'host', 'icons', 'app.ico'), asar: false, prune: false, quiet: true, // plain files: Vortex cannot handle an .asar (REDnode's players found out)
  extraResource: ['apps', 'themes', 'ui'].map((d) => join(root, d)),
  win32metadata: { CompanyName: 'Edgemodders', ProductName: 'DryDock', FileDescription: 'DryDock', OriginalFilename: 'DryDock.exe' },
});
mkdirSync(join(built, 'resources', 'docs')); // MUTHUR reads these
for (const f of ['apps.md', 'mods.md', 'files.md', 'themes.md']) cpSync(join(root, 'docs', f), join(built, 'resources', 'docs', f));
for (const f of readdirSync(join(built, 'locales'))) if (f !== 'en-US.pak') rmSync(join(built, 'locales', f));

// 3. Together.
const home = join(stage, 'scripts', 'DryDock');
cpSync(plugin, join(stage, 'scripts', 'DryDock.asi'));
cpSync(join(root, 'plugin', 'install', 'global.ini'), join(stage, 'scripts', 'global.ini'));
cpSync(built, join(home, 'host'), { recursive: true });
cpSync(join(root, 'LICENSE'), join(home, 'LICENSE.txt'));
cpSync(join(root, 'THIRD-PARTY-NOTICES.md'), join(home, 'THIRD-PARTY-NOTICES.txt'));
writeFileSync(join(home, 'README.txt'), readFileSync(join(root, 'tools', 'release', 'README.txt'), 'utf8').replaceAll('{version}', version).replace(/\r?\n/g, '\r\n'));
const inside = join(home, 'host', 'resources', 'app');
for (const f of UPDATER) rmSync(join(inside, f));
run(['-a', '-c', '-f', nexus, ...readdirSync(stage)], stage);
for (const f of UPDATER) cpSync(join(root, 'host', f), join(inside, f));
createRequire(import.meta.url)(join(root, 'host', 'install.js')).makeList(stage, version);
run(['-a', '-c', '-f', zip, ...readdirSync(stage)], stage);
for (const d of [app, join(out, 'electron')]) rmSync(d, { recursive: true, force: true });
for (const z of [nexus, zip]) console.log(`${z}: ${(statSync(z).size / 1048576).toFixed(1)} MB`);
console.log(`Unpacked for a look: ${stage}`);
