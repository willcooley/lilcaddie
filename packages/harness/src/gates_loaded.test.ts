import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

allowLongTests();

const SHIPPED = fileURLToPath(
  new URL('../flows/shared/gates', import.meta.url)
);

// Vitest reads what `import()` names from the disk itself, so how a gate is loaded is seen only in a process
// without it. It has no PATH, so that no gate reaches git, gh or another machine.
const BUILT = new URL('../../core/dist/index.js', import.meta.url).href;
const JUDGE = `
const [built, root] = process.argv.slice(1);
const {openProject, recordTrust} = await import(built);
recordTrust(root);
const session = openProject(root, {actor: 'mcp:test', requireTrust: true});
session.engine.startRun('work', {goal: 'Try it.'});
const results = await session.engine.checkGates();
session.close();
console.log(JSON.stringify(results));
`;
const resultsSchema = z.array(
  z.object({gate: z.string(), message: z.string()})
);

/** What a gate that could not be loaded is said to be; each is judged with no options, so none has to pass. */
const NOT_LOADED =
  /which is not among the files|could not be evaluated: .*(?:Cannot find|does not provide an export|SyntaxError)|does not export a default function/;

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-shipped-gates-'));
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

describe('the gates lilcaddie ships', () => {
  it('are each loaded from what a person agreed to', () => {
    // Arrange
    fs.cpSync(SHIPPED, path.join(root, '.lilcaddie/gates'), {recursive: true});
    const names = fs
      .readdirSync(SHIPPED)
      .filter(file => file.endsWith('.mjs'))
      .map(file => file.slice(0, -'.mjs'.length))
      .sort();
    writeFixture(root, '.lilcaddie/loops/work.json', {
      name: 'work',
      phases: [{id: 'do', gates: names.map(name => ({type: 'custom', name}))}],
    });
    vi.stubEnv('PATH', path.join(root, 'no-programs'));

    // Act
    const printed = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', JUDGE, BUILT, root],
      {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}
    );

    // Assert
    const results = resultsSchema.parse(JSON.parse(printed));
    expect(results.map(result => result.gate)).toEqual(
      names.map(name => `custom:${name}`)
    );
    expect(names).toContain('tests-run');
    expect(results.filter(result => NOT_LOADED.test(result.message))).toEqual(
      []
    );
  });
});
