import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {themeStylesheet} from '@lilcaddie/shared/theme';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const target = path.join(packageDir, 'src', 'theme.css');

fs.writeFileSync(
  target,
  `/* Written by scripts/write_theme.mjs from the shared theme; never edit it by hand. */\n${themeStylesheet()}\n`
);
process.stdout.write(`Wrote ${path.relative(process.cwd(), target)}\n`);
