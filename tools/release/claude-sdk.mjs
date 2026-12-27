// Puts Anthropic's SDK for MUTHUR into one file, apps/muthur/vendor/anthropic.mjs. Run once after `npm ci` in tools/; package.mjs runs it too.
import { build } from 'esbuild';
import { copyFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const tools = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(tools, '..', 'apps', 'muthur', 'vendor');
const { version } = JSON.parse(readFileSync(join(tools, 'node_modules', '@anthropic-ai', 'sdk', 'package.json'), 'utf8'));
await build({ stdin: { contents: "export { default } from '@anthropic-ai/sdk';", resolveDir: tools }, bundle: true, platform: 'node', format: 'esm', target: 'node22', minifyWhitespace: true, legalComments: 'inline', outfile: join(out, 'anthropic.mjs'),
  banner: { js: `// @anthropic-ai/sdk ${version}, Copyright Anthropic, PBC. Apache-2.0: LICENSE.txt in this folder. Bundled into one file for DryDock, otherwise unchanged.` } });
copyFileSync(join(tools, 'node_modules', '@anthropic-ai', 'sdk', 'LICENSE'), join(out, 'LICENSE.txt'));
console.log(`apps/muthur/vendor/anthropic.mjs: @anthropic-ai/sdk ${version}`);
