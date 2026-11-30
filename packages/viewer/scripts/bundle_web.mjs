/**
 * Builds the viewer's page into `web/`: one script, one stylesheet and the
 * HTML that loads them.
 *
 * WHY a bundle: the page is served by a small local server to a browser with
 * no network. Everything it needs — React, React Aria, React Flow, the
 * schemas it parses answers with — has to be in files that server holds.
 * `src/server.ts` reads them from `web/`, beside `dist/`.
 *
 * The stylesheet is made in two steps. Tailwind compiles `src/web/app.css`,
 * reading the classes the page's source uses, into `.tailwind/app.css`.
 * esbuild then bundles that with the typefaces (`src/web/fonts.css`), which
 * is what copies each font file beside the stylesheet.
 *
 * `--watch` rebuilds on every edit, for working on the page.
 */
import {spawn, spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {createRequire} from 'node:module';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {THEME, themeStylesheet} from '@looprig/shared/theme';
import {build, context} from 'esbuild';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const source = path.join(packageDir, 'src', 'web');
const out = path.join(packageDir, 'web');
const compiled = path.join(packageDir, '.tailwind');
const watching = process.argv.includes('--watch');

// Tailwind's command line, run by this Node: no shell, and no program looked
// up on the PATH. The package exports only its manifest, which names the
// program.
const tailwindManifest = createRequire(import.meta.url).resolve(
  '@tailwindcss/cli/package.json'
);
const tailwind = path.join(
  path.dirname(tailwindManifest),
  JSON.parse(fs.readFileSync(tailwindManifest, 'utf8')).bin.tailwindcss
);
const tailwindArgs = [
  tailwind,
  '--input',
  path.join(source, 'app.css'),
  '--output',
  path.join(compiled, 'app.css'),
];

/** Compiles the stylesheet once. A failure stops the build. */
function compileStyles() {
  const done = spawnSync(process.execPath, tailwindArgs, {
    cwd: packageDir,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  if (done.status !== 0) {
    throw new Error(
      `Tailwind could not compile src/web/app.css (exit ${done.status}). Its message is above.`
    );
  }
}

// esbuild's entry for the stylesheet: the typefaces, then what Tailwind made.
// Written here because it only joins two files, one of them generated.
fs.mkdirSync(compiled, {recursive: true});
const stylesEntry = path.join(compiled, 'bundle.css');
fs.writeFileSync(
  stylesEntry,
  `@import '../src/web/fonts.css';\n@import './app.css';\n`
);

const options = {
  // Two entries with one name: the script, and the stylesheet beside it.
  entryPoints: [
    {in: path.join(source, 'main.tsx'), out: 'app'},
    {in: stylesEntry, out: 'app'},
  ],
  outdir: out,
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: ['es2022'],
  jsx: 'automatic',
  minify: true,
  sourcemap: false,
  define: {'process.env.NODE_ENV': '"production"'},
  // The typefaces: copied beside the stylesheet under their own names, which
  // are the names src/server.ts serves.
  loader: {'.woff2': 'file'},
  assetNames: 'fonts/[name]',
  // The colours: defined once for the page and the command line. The board,
  // where code is shown, is the dark palette's in both modes, as on the
  // project's web page.
  banner: {
    css: `${themeStylesheet()}\n:root { --board: ${THEME.dark.paper}; --board-ink: ${THEME.dark.ink}; --board-soft: ${THEME.dark.soft}; }`,
  },
  legalComments: 'none',
  logLevel: 'warning',
};

fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
// The page's icon is looprig's mark in the theme's own colours, written in
// here so each colour is still stated only once. It is the icon of the
// project's web page: the track of the light palette, the lit green of the dark.
fs.writeFileSync(
  path.join(out, 'index.html'),
  fs
    .readFileSync(path.join(source, 'index.html'), 'utf8')
    .replaceAll('__TRACK__', encodeURIComponent(THEME.light.track))
    .replaceAll('__PROCEED__', encodeURIComponent(THEME.dark.proceed))
);

// Each typeface's licence asks to travel with it, and so does the licence of
// the components the page is built from.
fs.mkdirSync(path.join(out, 'fonts'), {recursive: true});
for (const file of fs.readdirSync(path.join(source, 'fonts'))) {
  if (file.startsWith('LICENSE-')) {
    fs.copyFileSync(
      path.join(source, 'fonts', file),
      path.join(out, 'fonts', file)
    );
  }
}

fs.copyFileSync(
  path.join(source, 'ui', 'LICENSE-untitled-ui.txt'),
  path.join(out, 'LICENSE-untitled-ui.txt')
);

compileStyles();
if (watching) {
  // Tailwind rewrites its output as classes change; esbuild sees that file
  // change and bundles again.
  const styles = spawn(process.execPath, [...tailwindArgs, '--watch'], {
    cwd: packageDir,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  process.on('exit', () => styles.kill());
  const bundling = await context({
    ...options,
    minify: false,
    logLevel: 'info',
  });
  await bundling.watch();
} else {
  await build(options);
}
