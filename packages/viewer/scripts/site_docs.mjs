/**
 * Writes the guide out as the project's web page, `site/docs.html`.
 *
 * WHY a written file: `site/` is published to GitHub Pages as it is, with no
 * build step, so the page has to be in git. It is made from the same
 * sections the viewer's Docs page draws (`src/docs/`), so the two cannot say
 * different things; `src/docs/docs.test.ts` fails when this was not run after
 * the guide changed.
 *
 * Run after `pnpm build`, which compiles what this imports:
 *   pnpm --filter @looprig/viewer docs:site
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {DOCS} from '../dist/docs/index.js';
import {renderSiteDocs} from '../dist/docs/site.js';

const target = path.join(
  fileURLToPath(new URL('..', import.meta.url)),
  '..',
  '..',
  'site',
  'docs.html'
);
fs.writeFileSync(target, renderSiteDocs(DOCS));
process.stdout.write(`Wrote ${path.relative(process.cwd(), target)}\n`);
