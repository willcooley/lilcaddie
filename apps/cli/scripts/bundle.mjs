import {spawn} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {writeThirdPartyNotices} from '@lilcaddie/shared';
import {build, context} from 'esbuild';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const licence = path.join(packageDir, '..', '..', 'LICENSE');
const dist = path.join(packageDir, 'dist');
const entry = path.join(dist, 'bin.js');
const outfile = path.join(dist, 'lilcaddie.js');
const migrations = fileURLToPath(
  new URL('../drizzle', import.meta.resolve('@lilcaddie/core'))
);
const bundledMigrations = path.join(dist, 'drizzle');
const grammars = fileURLToPath(
  new URL('../grammars', import.meta.resolve('@lilcaddie/core'))
);
const bundledGrammars = path.join(dist, 'grammars');
const viewerPage = fileURLToPath(
  new URL('../web', import.meta.resolve('@lilcaddie/viewer'))
);
const bundledViewerPage = path.join(dist, 'viewer');
const flows = fileURLToPath(
  new URL('../flows', import.meta.resolve('@lilcaddie/harness'))
);
const bundledFlows = path.join(dist, 'flows');
const guide = path.join(packageDir, '..', '..', 'docs', 'GUIDE.md');
const bundledGuide = path.join(dist, 'guide.md');
const mcpEntry = path.join(packageDir, '..', 'mcp', 'dist', 'bin.js');
const mcpOutfile = path.join(dist, 'lilcaddie-mcp.js');
const readerEntry = fileURLToPath(
  new URL('./wide_reads_worker.js', import.meta.resolve('@lilcaddie/viewer'))
);
const readerOutfile = path.join(dist, 'wide_reads_worker.js');
const pluginEntry = path.join(dist, 'plugin_bin.js');
const pluginOutfile = path.join(dist, 'lilcaddie-plugin.js');

for (const [what, location] of [
  ['the compiled CLI', entry],
  ['the migrations', path.join(migrations, 'meta', '_journal.json')],
  ['the grammars', path.join(grammars, 'web-tree-sitter.wasm')],
  ["the viewer's page", path.join(viewerPage, 'index.html')],
  ['the flows', path.join(flows, 'feature', 'flow.json')],
  ['the compiled MCP server', mcpEntry],
  ["the viewer's compiled thread", readerEntry],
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
  banner: {
    js: [
      "import {createRequire as lilcaddieCreateRequire} from 'node:module';",
      'const require = lilcaddieCreateRequire(import.meta.url);',
    ].join('\n'),
  },
  // The bundled libraries' licences require their notices to travel with
  // copies: 'eof' keeps them inside the file, and THIRD_PARTY_LICENSES.txt,
  // written after the build, holds the rest.
  legalComments: 'eof',
  logLevel: 'warning',
};

if (process.argv.includes('--watch')) {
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
  tsc.on('exit', code => {
    void watching.dispose().then(() => process.exit(code ?? 1));
  });
} else {
  const cli = await build({...options, metafile: true});
  const mcp = await build({
    ...options,
    entryPoints: [mcpEntry],
    outfile: mcpOutfile,
    metafile: true,
  });
  const reader = await build({
    ...options,
    entryPoints: [readerEntry],
    outfile: readerOutfile,
    metafile: true,
  });
  writeThirdPartyNotices(
    [cli, mcp, reader].flatMap(({metafile}) => Object.keys(metafile.inputs)),
    dist,
    'lilcaddie.js, lilcaddie-mcp.js and wide_reads_worker.js bundle code from\nthese packages, each used under the licence given with it. better-sqlite3 is\ninstalled beside them with its own. The grammars and the viewer carry their\nown notices in grammars/ and viewer/.'
  );
  fs.copyFileSync(licence, path.join(dist, 'LICENSE'));
}
if (process.argv.includes('--watch')) {
  await build({...options, entryPoints: [mcpEntry], outfile: mcpOutfile});
  await build({
    ...options,
    entryPoints: [readerEntry],
    outfile: readerOutfile,
  });
}
await build({
  ...options,
  entryPoints: [pluginEntry],
  outfile: pluginOutfile,
});

fs.rmSync(bundledMigrations, {recursive: true, force: true});
fs.cpSync(migrations, bundledMigrations, {recursive: true});
fs.rmSync(bundledGrammars, {recursive: true, force: true});
fs.cpSync(grammars, bundledGrammars, {recursive: true});
fs.rmSync(bundledViewerPage, {recursive: true, force: true});
fs.cpSync(viewerPage, bundledViewerPage, {recursive: true});
fs.rmSync(bundledFlows, {recursive: true, force: true});
fs.cpSync(flows, bundledFlows, {recursive: true});
if (fs.existsSync(guide)) fs.copyFileSync(guide, bundledGuide);
