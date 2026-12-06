import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {build} from 'esbuild';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const target = path.join(packageDir, '..', '..', 'site', 'run-graph.js');

const bundled = await build({
  entryPoints: [path.join(packageDir, 'src', 'web', 'site_graph.ts')],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  target: ['es2022'],
  minify: true,
  sourcemap: false,
  // Keeps any bundled library's licence notice in the published script.
  legalComments: 'eof',
  logLevel: 'warning',
});
const script = `// Written by packages/viewer/scripts/site_graph.mjs from the viewer's own drawing code. Do not edit.\n${bundled.outputFiles[0]?.text ?? ''}`;

if (process.argv.includes('--check')) {
  const committed = fs.existsSync(target)
    ? fs.readFileSync(target, 'utf8').replaceAll('\r\n', '\n')
    : '';
  if (committed !== script) {
    process.stderr.write(
      'site/run-graph.js is out of date. Run: pnpm --filter @lilcaddie/viewer build && pnpm --filter @lilcaddie/viewer docs:site\n'
    );
    process.exit(1);
  }
} else {
  fs.writeFileSync(target, script);
  process.stdout.write(`Wrote ${path.relative(process.cwd(), target)}\n`);
}
