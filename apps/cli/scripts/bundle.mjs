/**
 * Bundles the compiled CLI into one file, `dist/looprig.js`.
 *
 * WHY: a harness starts a new process for every hook, and almost all of
 * looprig's startup was importing its dependencies as hundreds of small
 * files. One file starts several times faster. The unbundled `dist/bin.js`
 * is still built and still works; the tests run against the source.
 *
 * WHAT STAYS OUTSIDE: better-sqlite3 is a native addon and cannot be bundled,
 * so it is resolved at run time (the CLI declares it as a dependency). The
 * migrations are data files the store reads from disk, so they are copied
 * next to the bundle, where the store looks for them. So are the tree-sitter
 * grammars the code map loads: WebAssembly files, read from disk the same way.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {build} from 'esbuild';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(packageDir, 'dist');
const entry = path.join(dist, 'bin.js');
const outfile = path.join(dist, 'looprig.js');
// The core package's own files: <core>/dist/index.js → <core>/drizzle.
const migrations = fileURLToPath(
  new URL('../drizzle', import.meta.resolve('@looprig/core'))
);
const bundledMigrations = path.join(dist, 'drizzle');
// <core>/grammars, collected by the core build.
const grammars = fileURLToPath(
  new URL('../grammars', import.meta.resolve('@looprig/core'))
);
const bundledGrammars = path.join(dist, 'grammars');

// Fail with a reason, not a stack from inside esbuild.
for (const [what, location] of [
  ['the compiled CLI', entry],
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

await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['better-sqlite3'],
  // Bundled CommonJS modules call require(); an ES module has none.
  banner: {
    js: [
      "import {createRequire as looprigCreateRequire} from 'node:module';",
      'const require = looprigCreateRequire(import.meta.url);',
    ].join('\n'),
  },
  legalComments: 'none',
  logLevel: 'warning',
});

fs.rmSync(bundledMigrations, {recursive: true, force: true});
fs.cpSync(migrations, bundledMigrations, {recursive: true});
fs.rmSync(bundledGrammars, {recursive: true, force: true});
fs.cpSync(grammars, bundledGrammars, {recursive: true});
