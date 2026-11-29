/**
 * Builds the viewer's page into `web/`: one script, one stylesheet and the
 * HTML that loads them.
 *
 * WHY a bundle: the page is served by a small local server to a browser with
 * no network. Everything it needs — React, React Flow, the schemas it parses
 * answers with — has to be in files that server holds. `src/server.ts` reads
 * them from `web/`, beside `dist/`.
 *
 * `--watch` rebuilds on every edit, for working on the page.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {THEME, themeStylesheet} from '@looprig/shared/theme';
import {build, context} from 'esbuild';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const source = path.join(packageDir, 'src', 'web');
const out = path.join(packageDir, 'web');

const options = {
  // Two entries with one name: the script, and the stylesheet beside it.
  entryPoints: [
    {in: path.join(source, 'main.tsx'), out: 'app'},
    {in: path.join(source, 'styles.css'), out: 'app'},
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
  // The colours: defined once for the page and the command line.
  banner: {css: themeStylesheet()},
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

// Each typeface's licence asks to travel with it.
fs.mkdirSync(path.join(out, 'fonts'), {recursive: true});
for (const file of fs.readdirSync(path.join(source, 'fonts'))) {
  if (file.startsWith('LICENSE-')) {
    fs.copyFileSync(
      path.join(source, 'fonts', file),
      path.join(out, 'fonts', file)
    );
  }
}

if (process.argv.includes('--watch')) {
  const watching = await context({...options, minify: false, logLevel: 'info'});
  await watching.watch();
} else {
  await build(options);
}
