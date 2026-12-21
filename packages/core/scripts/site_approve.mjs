import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  SIGNING_HTML,
  SIGNING_SCRIPT,
  SIGNING_STYLE,
} from '../dist/device/signing_page.js';

const site = fileURLToPath(new URL('../../../site', import.meta.url));
const files = [
  ['approve.html', SIGNING_HTML],
  ['approve.css', SIGNING_STYLE],
  ['approve.js', SIGNING_SCRIPT],
];
for (const [name, text] of files) {
  const target = path.join(site, name);
  fs.writeFileSync(target, text);
  process.stdout.write(`Wrote ${path.relative(process.cwd(), target)}\n`);
}
