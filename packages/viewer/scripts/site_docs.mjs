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
