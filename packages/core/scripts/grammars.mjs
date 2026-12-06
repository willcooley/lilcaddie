import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import {createRequire} from 'node:module';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {licenceFilesIn} from '@lilcaddie/shared';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(packageDir, 'grammars');
const vendor = path.join(packageDir, 'vendor');
const require = createRequire(path.join(packageDir, 'package.json'));

const FROM_PACKAGES = [
  ['web-tree-sitter', 'web-tree-sitter.wasm'],
  ['tree-sitter-typescript', 'tree-sitter-typescript.wasm'],
  ['tree-sitter-typescript', 'tree-sitter-tsx.wasm'],
  ['tree-sitter-javascript', 'tree-sitter-javascript.wasm'],
  ['tree-sitter-java', 'tree-sitter-java.wasm'],
  ['tree-sitter-c-sharp', 'tree-sitter-c_sharp.wasm'],
  ['tree-sitter-html', 'tree-sitter-html.wasm'],
  ['tree-sitter-rust', 'tree-sitter-rust.wasm'],
  ['tree-sitter-python', 'tree-sitter-python.wasm'],
  ['tree-sitter-go', 'tree-sitter-go.wasm'],
  ['@tree-sitter-grammars/tree-sitter-zig', 'tree-sitter-zig.wasm'],
];
const FROM_VENDOR = [
  [
    'tree-sitter-kotlin.wasm',
    '8b1bf3ae5ebb462697ffc54c9c80465aa3f9636e3404778f3c373dd5266994f8',
  ],
];

fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});

for (const [name, file] of FROM_PACKAGES) {
  let source;
  try {
    source = require.resolve(`${name}/${file}`);
  } catch {
    source = null;
  }
  if (source === null) {
    console.error(
      `grammars: ${name} does not contain ${file}. Its pinned version in package.json may have changed what it ships.`
    );
    process.exit(1);
  }
  fs.copyFileSync(source, path.join(out, file));
  // Each grammar is shipped with its licence, which travels beside it.
  const licences = licenceFilesIn(path.dirname(source));
  if (licences.length === 0) {
    console.error(
      `grammars: ${name} ships ${file} but no licence file beside it, so it cannot be passed on with its notice.`
    );
    process.exit(1);
  }
  for (const licence of licences) {
    fs.copyFileSync(
      path.join(path.dirname(source), licence),
      path.join(out, `${path.basename(name)}.${licence}`)
    );
  }
}

for (const [file, expected] of FROM_VENDOR) {
  const source = path.join(vendor, file);
  if (fs.existsSync(source)) {
    const actual = createHash('sha256')
      .update(fs.readFileSync(source))
      .digest('hex');
    if (actual !== expected) {
      console.error(
        `grammars: vendor/${file} is not the file vendor/README.md records (sha256 ${actual}, expected ${expected}). If you rebuilt it, update the hash there and in scripts/grammars.mjs; if you did not, do not use it.`
      );
      process.exit(1);
    }
    fs.copyFileSync(source, path.join(out, file));
    const licence = `${path.basename(file, '.wasm')}.LICENSE`;
    fs.copyFileSync(path.join(vendor, licence), path.join(out, licence));
  } else {
    console.warn(
      `grammars: vendor/${file} is missing; that language will be recorded but not parsed.`
    );
  }
}
