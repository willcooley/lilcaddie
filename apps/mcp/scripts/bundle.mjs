import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {writeThirdPartyNotices} from '@lilcaddie/shared';
import {build} from 'esbuild';

// Bundles the compiled server and everything it imports into one file,
// dist/lilcaddie-mcp.js, which is what the published package runs. Beside it go
// the store's migrations and the code map's grammars, which the engine reads
// from the folder its code is in.

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(packageDir, 'dist');
const entry = path.join(dist, 'bin.js');
const outfile = path.join(dist, 'lilcaddie-mcp.js');
const licence = path.join(packageDir, '..', '..', 'LICENSE');
const migrations = fileURLToPath(
  new URL('../drizzle', import.meta.resolve('@lilcaddie/core'))
);
const grammars = fileURLToPath(
  new URL('../grammars', import.meta.resolve('@lilcaddie/core'))
);

for (const [what, location] of [
  ['the compiled server', entry],
  ['the migrations', path.join(migrations, 'meta', '_journal.json')],
  ['the grammars', path.join(grammars, 'web-tree-sitter.wasm')],
]) {
  if (!fs.existsSync(location)) {
    console.error(
      `bundle: ${what} not found at ${location}. Run the TypeScript build first.`
    );
    process.exit(1);
  }
}

const built = await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['better-sqlite3'],
  banner: {
    js: [
      "import {createRequire as lilcaddieCreateRequire} from 'node:module';",
      'const require = lilcaddieCreateRequire(import.meta.url);',
    ].join('\n'),
  },
  // The bundled libraries' licences require their notices to travel with
  // copies: 'eof' keeps them inside the file, and THIRD_PARTY_LICENSES.txt
  // holds the rest.
  legalComments: 'eof',
  logLevel: 'warning',
  metafile: true,
});
writeThirdPartyNotices(
  Object.keys(built.metafile.inputs),
  dist,
  'lilcaddie-mcp.js bundles code from these packages, each used under the\nlicence given with it. better-sqlite3 is installed beside it with its own.\nThe grammars carry their own notices in grammars/.'
);
fs.copyFileSync(licence, path.join(dist, 'LICENSE'));

for (const [from, name] of [
  [migrations, 'drizzle'],
  [grammars, 'grammars'],
]) {
  const to = path.join(dist, name);
  fs.rmSync(to, {recursive: true, force: true});
  fs.cpSync(from, to, {recursive: true});
}
