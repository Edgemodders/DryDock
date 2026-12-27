// Prints one version's section of docs/changelog.md, for a release. Follows REDnode's tools/release/notes.mjs.
//
//   node tools/release/notes.mjs <version> [--out <file>]           markdown for GitHub, with the install line
//   node tools/release/notes.mjs <version> --nexus [--out <file>]   the short summary for Nexus, written by hand in the section:
//
//     <!-- nexus
//     New: one short line for each change, at most 120 characters, no markdown
//     -->
//
// Stops when the section or the summary is missing. tools/nexus/nexus.mjs checks the summary's lines.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const nexus = args.includes('--nexus');
const at = args.indexOf('--out');
const out = at >= 0 ? args.splice(at, 2)[1] : null;
const version = args.find((a) => !a.startsWith('--'));
const fail = (why) => { console.error(`docs/changelog.md: ${why}`); process.exit(1); };
if (!version) fail('which version?');

const lines = readFileSync(fileURLToPath(new URL('../../docs/changelog.md', import.meta.url)), 'utf8').split(/\r?\n/);
const start = lines.findIndex((l) => l === `## ${version}` || l.startsWith(`## ${version} `));
if (start < 0) fail(`no section for ${version}: rename Unreleased to "## ${version} (date)" first`);
const next = lines.findIndex((l, i) => i > start && l.startsWith('## '));
const section = lines.slice(start + 1, next < 0 ? undefined : next).join('\n');
const summary = /<!-- nexus\n([\s\S]*?)\n-->/.exec(section);
const body = section.replace(/<!-- nexus\n[\s\S]*?\n-->\n?/, '').trim();
if (!body) fail(`the section for ${version} is empty`);
if (nexus && !summary?.[1].trim()) fail(`the section for ${version} has no Nexus summary (<!-- nexus ... -->)`);

const text = nexus
  ? `${summary[1].trim()}\nFull changelog: https://edgemodders.github.io/DryDock/changelog.html`
  : `${body}\n\n**Install:** extract the zip into the game's folder, the one with AI.exe. Guide: https://edgemodders.github.io/DryDock/install.html`;
if (out) writeFileSync(out, `${text}\n`); else console.log(text);
