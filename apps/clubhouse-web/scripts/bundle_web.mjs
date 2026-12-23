import {spawn, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import {createRequire} from 'node:module';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {writeThirdPartyNotices} from '@lilcaddie/shared';
import {THEME, themeStylesheet} from '@lilcaddie/shared/theme';
import {build, context} from 'esbuild';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const source = path.join(packageDir, 'src');
const out = path.join(packageDir, 'dist');
const compiled = path.join(packageDir, '.tailwind');
const watching = process.argv.includes('--watch');

const tailwindManifest = createRequire(import.meta.url).resolve(
  '@tailwindcss/cli/package.json'
);
const tailwindArgs = [
  path.join(
    path.dirname(tailwindManifest),
    JSON.parse(fs.readFileSync(tailwindManifest, 'utf8')).bin.tailwindcss
  ),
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
      `Tailwind could not compile src/app.css (exit ${done.status}). Its message is above.`
    );
  }
}

/** The page's document, naming the files the build left; the server puts its nonce wherever `{{nonce}}` stands. */
function writeDocument(names) {
  fs.writeFileSync(
    path.join(out, 'index.html'),
    fs
      .readFileSync(path.join(source, 'index.html'), 'utf8')
      .replace('{{script}}', `/${names.script}`)
      .replace('{{styles}}', `/${names.styles}`)
      .replace('{{icon}}', `/${names.icon}`)
  );
}

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${THEME.light.accent}"/><path d="M16 17c-2.3-3.7-4.6-5.5-7.4-5.5a5.5 5.5 0 0 0 0 11c2.8 0 5.1-1.8 7.4-5.5s4.6-5.5 7.4-5.5a5.5 5.5 0 0 1 0 11c-2.8 0-5.1-1.8-7.4-5.5z" stroke="#fff" stroke-width="3" stroke-linejoin="round" fill="none"/><path d="M25.5 3.5a3 3 0 1 0 0 6 3 3 0 1 0 0-6z" fill="${THEME.dark.proceed}"/></svg>\n`;

/** Writes the page's icon where the server serves pictures from, its name holding a hash of what it is. */
function writeIcon() {
  const hash = createHash('sha256').update(icon).digest('hex').slice(0, 8);
  const name = `media/icon-${hash}.svg`;
  fs.mkdirSync(path.join(out, 'media'), {recursive: true});
  fs.writeFileSync(path.join(out, name), icon);
  return name;
}

const options = {
  absWorkingDir: packageDir,
  entryPoints: [
    {in: path.join(source, 'main.tsx'), out: 'app'},
    {in: path.join(compiled, 'app.css'), out: 'app'},
  ],
  outdir: out,
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: ['es2022'],
  jsx: 'automatic',
  sourcemap: false,
  define: {'process.env.NODE_ENV': '"production"'},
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
fs.mkdirSync(compiled, {recursive: true});
fs.copyFileSync(
  fileURLToPath(import.meta.resolve('@lilcaddie/ui/LICENSE-shadcn-ui.txt')),
  path.join(out, 'LICENSE-shadcn-ui.txt')
);
const iconName = writeIcon();
compileStyles();

if (watching) {
  const styles = spawn(process.execPath, [...tailwindArgs, '--watch'], {
    cwd: packageDir,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  process.on('exit', () => styles.kill());
  writeDocument({script: 'app.js', styles: 'app.css', icon: iconName});
  const bundling = await context({...options, logLevel: 'info'});
  await bundling.watch();
} else {
  // The server has a browser keep a file for a year, so each name holds a
  // hash of what is in it.
  const {metafile} = await build({
    ...options,
    minify: true,
    entryNames: '[name]-[hash]',
    metafile: true,
  });
  const files = Object.keys(metafile.outputs).map(file => path.basename(file));
  const named = ending => {
    const found = files.find(file => file.endsWith(ending));
    if (found === undefined) throw new Error(`The build left no ${ending}.`);
    return found;
  };
  writeDocument({
    script: named('.js'),
    styles: named('.css'),
    icon: iconName,
  });
  writeThirdPartyNotices(
    Object.keys(metafile.inputs).map(file => path.join(packageDir, file)),
    out,
    'The Clubhouse page bundles code from these packages, each used under the\nlicence given with it. The shadcn/ui components have their own LICENSE file\nbeside this one.'
  );
}
