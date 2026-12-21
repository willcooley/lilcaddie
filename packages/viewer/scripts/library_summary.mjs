// Writes src/docs/library.json, what the guide shows of the rule library, from the library core reads.
// Run after a change to the library, then format:
// pnpm --filter @lilcaddie/viewer... build && pnpm --filter @lilcaddie/viewer docs:library && pnpm format
// A test in src/docs holds the committed file to the library.
import * as fs from 'node:fs';
import {fileURLToPath} from 'node:url';

import {bundledLibrary, exampleBindings} from '@lilcaddie/core';

import {librarySummary} from '../dist/docs/library_summary.js';

const target = fileURLToPath(
  new URL('../src/docs/library.json', import.meta.url)
);
const summary = librarySummary(bundledLibrary().library, exampleBindings());
fs.writeFileSync(target, `${JSON.stringify(summary, null, 2)}\n`);
process.stdout.write('Wrote src/docs/library.json\n');
