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
 * And the viewer's page, which its server reads from `dist/viewer`.
 *
 * ALSO BUILT: `dist/looprig-mcp.js`, the MCP server as one file. Nothing on
 * the host starts it; the sandbox image does, where the workspace's
 * `node_modules` does not exist.
 */
import {spawn} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {build, context} from 'esbuild';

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
// <viewer>/web: the viewer's page, bundled by the viewer's own build.
const viewerPage = fileURLToPath(
  new URL('../web', import.meta.resolve('@looprig/viewer'))
);
const bundledViewerPage = path.join(dist, 'viewer');
// <harness>/flows: the flows looprig ships, installed into projects.
const flows = fileURLToPath(
  new URL('../flows', import.meta.resolve('@looprig/harness'))
);
const bundledFlows = path.join(dist, 'flows');
// The repository's README, which is looprig's guide.
const guide = path.join(packageDir, '..', '..', 'README.md');
const bundledGuide = path.join(dist, 'guide.md');
// <mcp>/dist/bin.js: the MCP server, bundled beside the CLI so that the two
// share the files above. The sandbox image is given this directory whole.
// Found by its place in the repository, as `src/self.ts` finds it: the CLI
// does not depend on the server, so there is no package to resolve. The
// build order is stated in the root `turbo.json`.
const mcpEntry = path.join(packageDir, '..', 'mcp', 'dist', 'bin.js');
const mcpOutfile = path.join(dist, 'looprig-mcp.js');

// Fail with a reason, not a stack from inside esbuild.
for (const [what, location] of [
  ['the compiled CLI', entry],
  ['the migrations', path.join(migrations, 'meta', '_journal.json')],
  ['the grammars', path.join(grammars, 'web-tree-sitter.wasm')],
  ["the viewer's page", path.join(viewerPage, 'index.html')],
  ['the flows', path.join(flows, 'feature', 'flow.json')],
  ['the compiled MCP server', mcpEntry],
]) {
  if (!fs.existsSync(location)) {
    console.error(
      `bundle: ${what} not found at ${location}. Run the TypeScript build first.`
    );
    process.exit(1);
  }
}

const options = {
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
};

if (process.argv.includes('--watch')) {
  // `pnpm dev`. The `looprig` bin is the bundle, so compiling alone would
  // leave a harness's hooks running the old code. TypeScript recompiles
  // `dist/*.js` on every edit; esbuild watches those files, and the other
  // packages' `dist`, and rewrites the bundle.
  const tsc = spawn(
    process.execPath,
    [
      fileURLToPath(import.meta.resolve('typescript/bin/tsc')),
      '-p',
      'tsconfig.build.json',
      '--watch',
      '--preserveWatchOutput',
    ],
    {cwd: packageDir, stdio: 'inherit'}
  );
  const watching = await context({...options, logLevel: 'info'});
  await watching.watch();
  // The compiler ending — killed, or failed to start — ends the watch too.
  tsc.on('exit', code => {
    void watching.dispose().then(() => process.exit(code ?? 1));
  });
} else {
  await build(options);
}
// Not rebuilt while watching: `pnpm dev` is for the CLI and its hooks.
await build({...options, entryPoints: [mcpEntry], outfile: mcpOutfile});

fs.rmSync(bundledMigrations, {recursive: true, force: true});
fs.cpSync(migrations, bundledMigrations, {recursive: true});
fs.rmSync(bundledGrammars, {recursive: true, force: true});
fs.cpSync(grammars, bundledGrammars, {recursive: true});
fs.rmSync(bundledViewerPage, {recursive: true, force: true});
fs.cpSync(viewerPage, bundledViewerPage, {recursive: true});
fs.rmSync(bundledFlows, {recursive: true, force: true});
fs.cpSync(flows, bundledFlows, {recursive: true});
// The guide `looprig ask` answers from: the README, beside the bundle, so
// that an installation without the repository around it still has one.
if (fs.existsSync(guide)) fs.copyFileSync(guide, bundledGuide);
