/**
 * Collects the tree-sitter WebAssembly files the code map loads into
 * `grammars/`, beside `drizzle/`, where `src/codemap/grammars.ts` looks.
 *
 * WHY: each grammar ships inside its own npm package, and the parser runtime
 * inside another. Finding them at run time would mean resolving packages from
 * wherever looprig happens to be installed, and would not work at all once
 * the CLI is bundled into one file. One directory of plain files does.
 *
 * Kotlin has no official package with a prebuilt .wasm. Its grammar is built
 * from fwcd/tree-sitter-kotlin and committed in `vendor/`; `vendor/README.md`
 * says from what and how.
 */
import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import {createRequire} from 'node:module';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(packageDir, 'grammars');
const vendor = path.join(packageDir, 'vendor');
const require = createRequire(path.join(packageDir, 'package.json'));

/** [package, file inside it]. The file name is also the name in `grammars/`. */
const FROM_PACKAGES = [
  ['web-tree-sitter', 'web-tree-sitter.wasm'],
  ['tree-sitter-typescript', 'tree-sitter-typescript.wasm'],
  ['tree-sitter-typescript', 'tree-sitter-tsx.wasm'],
  ['tree-sitter-javascript', 'tree-sitter-javascript.wasm'],
  ['tree-sitter-java', 'tree-sitter-java.wasm'],
  ['tree-sitter-c-sharp', 'tree-sitter-c_sharp.wasm'],
  ['tree-sitter-html', 'tree-sitter-html.wasm'],
  ['tree-sitter-rust', 'tree-sitter-rust.wasm'],
  ['@tree-sitter-grammars/tree-sitter-zig', 'tree-sitter-zig.wasm'],
];
/**
 * Built by us and committed, because nothing publishes them prebuilt: each
 * with the sha256 `vendor/README.md` records for it. A committed binary is
 * code nobody reads in a diff, so one that is not the file that was built
 * stops the build instead of being loaded into every code map.
 */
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
    // Reported below: the package is absent or no longer ships the file.
    source = null;
  }
  if (source === null) {
    console.error(
      `grammars: ${name} does not contain ${file}. Its pinned version in package.json may have changed what it ships.`
    );
    process.exit(1);
  }
  fs.copyFileSync(source, path.join(out, file));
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
  } else {
    console.warn(
      `grammars: vendor/${file} is missing; that language will be recorded but not parsed.`
    );
  }
}
