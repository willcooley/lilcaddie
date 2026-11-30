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

fs.mkdirSync(compiled, {recursive: true});
const stylesEntry = path.join(compiled, 'bundle.css');
fs.writeFileSync(
  stylesEntry,
  `@import '../src/web/fonts.css';\n@import './app.css';\n`
);

const options = {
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
  loader: {'.woff2': 'file'},
  assetNames: 'fonts/[name]',
  banner: {
    css: `${themeStylesheet()}\n:root { --board: ${THEME.dark.paper}; --board-ink: ${THEME.dark.ink}; --board-soft: ${THEME.dark.soft}; }`,
  },
  legalComments: 'none',
  logLevel: 'warning',
};

fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
fs.writeFileSync(
  path.join(out, 'index.html'),
  fs
    .readFileSync(path.join(source, 'index.html'), 'utf8')
    .replaceAll('__TRACK_PLAIN__', THEME.light.track)
    .replaceAll('__TRACK__', encodeURIComponent(THEME.light.track))
    .replaceAll('__PROCEED__', encodeURIComponent(THEME.dark.proceed))
);

fs.writeFileSync(
  path.join(out, 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${THEME.light.track}"/><rect x="5" y="11" width="22" height="12" rx="6" fill="none" stroke="#fff" stroke-width="3"/><circle cx="21" cy="11" r="5.5" fill="${THEME.light.track}"/><circle cx="21" cy="11" r="3.5" fill="${THEME.dark.proceed}"/></svg>\n`
);
fs.writeFileSync(
  path.join(out, 'manifest.webmanifest'),
  `${JSON.stringify(
    {
      name: 'looprig viewer',
      short_name: 'looprig',
      description: 'The work in progress, read-only.',
      start_url: '/#/inbox',
      scope: '/',
      display: 'standalone',
      background_color: THEME.light.paper,
      theme_color: THEME.light.track,
      icons: [
        {src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any'},
      ],
    },
    null,
    2
  )}\n`
);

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
