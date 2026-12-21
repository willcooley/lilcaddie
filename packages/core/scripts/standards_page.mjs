// Writes docs/standards/library.md, the library as people read it, from the JSON in @lilcaddie/standards.
// Run after building core: pnpm --filter @lilcaddie/core build && pnpm --filter @lilcaddie/core standards:page
// A test in src/standards holds the committed page to what this writes.
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  bundledLibrary,
  exampleBindings,
  libraryMarkdown,
} from '../dist/index.js';

const repository = fileURLToPath(new URL('../../..', import.meta.url));
const page = path.join(repository, 'docs', 'standards', 'library.md');

fs.mkdirSync(path.dirname(page), {recursive: true});
fs.writeFileSync(
  page,
  libraryMarkdown(bundledLibrary().library, exampleBindings())
);
process.stdout.write(`Wrote ${path.relative(repository, page)}\n`);
