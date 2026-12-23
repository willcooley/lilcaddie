import {spawn, spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {createRequire} from 'node:module';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {writeThirdPartyNotices} from '@lilcaddie/shared';
import {THEME, themeStylesheet} from '@lilcaddie/shared/theme';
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
    {in: path.join(source, 'diagram_drawing.ts'), out: 'diagrams'},
  ],
  plugins: [
    {
      // Mermaid is several megabytes. It is its own file, which the page
      // asks for only when a document holds a diagram.
      name: 'diagrams-apart',
      setup(bundling) {
        bundling.onResolve({filter: /\/diagram_drawing\.js$/}, found =>
          found.kind === 'dynamic-import'
            ? {path: '/diagrams.js', external: true}
            : undefined
        );
      },
    },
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
  // The bundled libraries' licences require their notices to travel with
  // copies: 'eof' keeps them inside each file, and THIRD_PARTY_LICENSES.txt,
  // written after the build, holds the rest.
  legalComments: 'eof',
  logLevel: 'warning',
};

fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
fs.writeFileSync(
  path.join(out, 'index.html'),
  fs
    .readFileSync(path.join(source, 'index.html'), 'utf8')
    .replaceAll('__TRACK_PLAIN__', THEME.light.track)
    .replaceAll('__ACCENT__', encodeURIComponent(THEME.light.accent))
    .replaceAll('__PROCEED__', encodeURIComponent(THEME.dark.proceed))
);

fs.writeFileSync(
  path.join(out, 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${THEME.light.accent}"/><path d="M16 17c-2.3-3.7-4.6-5.5-7.4-5.5a5.5 5.5 0 0 0 0 11c2.8 0 5.1-1.8 7.4-5.5s4.6-5.5 7.4-5.5a5.5 5.5 0 0 1 0 11c-2.8 0-5.1-1.8-7.4-5.5z" stroke="#fff" stroke-width="3" stroke-linejoin="round" fill="none"/><path d="M25.5 3.5a3 3 0 1 0 0 6 3 3 0 1 0 0-6z" fill="${THEME.dark.proceed}"/></svg>\n`
);
fs.writeFileSync(
  path.join(out, 'manifest.webmanifest'),
  `${JSON.stringify(
    {
      name: 'LilCaddie viewer',
      short_name: 'LilCaddie',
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
  fileURLToPath(import.meta.resolve('@lilcaddie/ui/LICENSE-shadcn-ui.txt')),
  path.join(out, 'LICENSE-shadcn-ui.txt')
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
  const built = await build({...options, metafile: true});
  writeThirdPartyNotices(
    Object.keys(built.metafile.inputs),
    out,
    'The viewer bundles code from these packages, each used under the licence\ngiven with it. The fonts and the shadcn/ui components have their own\nLICENSE files beside this one.'
  );
}
