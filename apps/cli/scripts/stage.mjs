// Lays out what is published to npm in npm/, which `pnpm pack` then packs
// (publishConfig.directory). The package is also lilcaddie's Claude Code
// plugin, so it carries a plugin's files and a lockfile, and none of the
// development dependencies: with them, Claude Code installs nothing.
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {claudePluginFiles} from '@lilcaddie/harness';
import {lockedPackages, publishedManifest, shrinkwrap} from '@lilcaddie/shared';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const lockfile = path.join(packageDir, '..', '..', 'pnpm-lock.yaml');
const manifest = JSON.parse(
  fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8')
);
const staged = path.join(packageDir, manifest.publishConfig.directory);
const SHRINKWRAP = 'npm-shrinkwrap.json';

const missing = manifest.files.filter(
  file => !fs.existsSync(path.join(packageDir, file))
);
if (missing.length > 0) {
  console.error(
    `stage: not built: ${missing.join(', ')}. Run pnpm build first.`
  );
  process.exit(1);
}

const plugin = claudePluginFiles(manifest);
const locked = lockedPackages(
  packageDir,
  Object.keys(manifest.dependencies),
  fs.readFileSync(lockfile, 'utf8')
);
const published = publishedManifest(manifest, locked, [
  ...manifest.files,
  ...new Set([...plugin.keys()].map(file => file.split('/')[0])),
  SHRINKWRAP,
]);
const json = value => `${JSON.stringify(value, null, 2)}\n`;

fs.rmSync(staged, {recursive: true, force: true});
fs.mkdirSync(staged, {recursive: true});
for (const file of [...manifest.files, 'README.md']) {
  fs.cpSync(path.join(packageDir, file), path.join(staged, file), {
    recursive: true,
  });
}
for (const [file, content] of [
  ...plugin,
  ['package.json', json(published)],
  [SHRINKWRAP, json(shrinkwrap(published, locked))],
]) {
  fs.mkdirSync(path.dirname(path.join(staged, file)), {recursive: true});
  fs.writeFileSync(path.join(staged, file), content);
}
console.log(
  `stage: ${staged}: ${plugin.size} plugin files, version ${manifest.version}`
);
