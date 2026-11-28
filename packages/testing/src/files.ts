import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Writes a fixture file under `root`, creating its directories. A string is
 * written as it is; anything else is written as JSON.
 */
export function writeFixture(
  root: string,
  relative: string,
  content: unknown
): void {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(
    file,
    typeof content === 'string' ? content : JSON.stringify(content, null, 2)
  );
}
