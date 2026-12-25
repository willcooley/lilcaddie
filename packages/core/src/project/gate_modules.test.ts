import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import {registerHooks} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {importGate, type GateFiles} from './gate_modules.js';
import {openProject} from './project.js';
import {recordTrust} from './trust.js';

allowLongTests();

// Vitest rewrites `import()`, so what a gate is made of is best seen in a process without it: most of these tests
// run the built engine (packages/core/dist) in a child.
const BUILT = new URL('../../dist/index.js', import.meta.url).href;

/** Judges the loop "work" once for each round, after writing the round's files and agreeing to them. */
const JUDGE_ROUNDS = `
import * as fs from 'node:fs';
import * as path from 'node:path';
import nodeModule, {syncBuiltinESMExports} from 'node:module';
const [built, root, plan] = process.argv.slice(1);
const {rounds, withoutHooks} = JSON.parse(plan);
if (withoutHooks) {
  nodeModule.registerHooks = undefined;
  syncBuiltinESMExports();
}
const {openProject, recordTrust} = await import(built);
const judged = [];
for (const files of rounds) {
  for (const [file, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(root, file), content);
  }
  recordTrust(root);
  const session = openProject(root, {actor: 'mcp:test', requireTrust: true});
  session.engine.startRun('work', {goal: 'Try it.', force: true});
  judged.push(await session.engine.checkGates());
  session.close();
}
console.log(JSON.stringify(judged));
`;

const judgedSchema = z.array(
  z.array(
    z.object({
      gate: z.string(),
      pass: z.boolean(),
      evaluated: z.boolean().optional(),
      message: z.string(),
    })
  )
);
type Judged = z.infer<typeof judgedSchema>;

const GATE = '.lilcaddie/gates/check.mjs';

let base: string;
let root: string;
let home: string;

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-gate-modules-'));
  root = path.join(base, 'app');
  clearLilCaddieEnv();
  home = stubHome();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

function judgeRounds(
  rounds: ReadonlyArray<Readonly<Record<string, string>>>,
  withoutHooks = false
): Judged {
  const printed = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      JUDGE_ROUNDS,
      BUILT,
      root,
      JSON.stringify({rounds, withoutHooks}),
    ],
    {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}
  );
  return judgedSchema.parse(JSON.parse(printed));
}

const judgeOnce = (): Judged[number] => judgeRounds([{}])[0] ?? [];

function defineLoop(...before: readonly unknown[]): void {
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'do', gates: [...before, {type: 'custom', name: 'check'}]}],
  });
}

const mark = (): string => path.join(base, 'MARK');

/** Code that leaves a file behind as soon as it is imported. */
const leavesMark = (): string =>
  `import * as marking from 'node:fs';\nmarking.writeFileSync(${JSON.stringify(mark())}, 'x');\n`;

describe('a gate that an earlier gate changes on disk while the phase is judged', () => {
  const swapped = (word: string): string =>
    `${leavesMark()}export default ${word};\n`;

  beforeEach(() => {
    writeFixture(
      root,
      GATE,
      `import helper from './lib/helper.mjs';
import plain from './lib/plain.js';
import data from './lib/data.json' with {type: 'json'};
export default async () => {
  const late = await import('./lib/late.mjs');
  return {pass: true, message: ['agreed gate', helper, plain, data.word, late.default].join(', ')};
};
`
    );
    writeFixture(
      root,
      '.lilcaddie/gates/lib/helper.mjs',
      "export default 'agreed helper';\n"
    );
    writeFixture(
      root,
      '.lilcaddie/gates/lib/plain.js',
      "export default 'agreed plain helper';\n"
    );
    writeFixture(root, '.lilcaddie/gates/lib/data.json', {word: 'agreed data'});
    writeFixture(
      root,
      '.lilcaddie/gates/lib/late.mjs',
      "export default 'agreed late helper';\n"
    );
    defineLoop({id: 'swap', type: 'command', run: 'node swap.mjs'});
  });

  it.each([
    [
      'the gate file',
      GATE,
      () => swapped("() => ({pass: true, message: 'changed gate'})"),
    ],
    [
      'a helper it imports',
      '.lilcaddie/gates/lib/helper.mjs',
      () => swapped("'changed helper'"),
    ],
    [
      'a .js helper it imports',
      '.lilcaddie/gates/lib/plain.js',
      () => swapped("'changed plain helper'"),
    ],
    [
      'a JSON file it imports',
      '.lilcaddie/gates/lib/data.json',
      () => '{"word": "changed data"}',
    ],
    [
      'a helper it imports late',
      '.lilcaddie/gates/lib/late.mjs',
      () => swapped("'changed late helper'"),
    ],
  ])('judges as it was agreed to: %s', (_what, file, changed) => {
    // Arrange
    writeFixture(
      root,
      'swap.mjs',
      `import * as fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(path.join(root, file))}, ${JSON.stringify(changed())});\n`
    );

    // Act
    const results = judgeOnce();

    // Assert
    expect(results.map(({pass, message}) => ({pass, message}))).toEqual([
      {pass: true, message: expect.any(String) as string},
      {
        pass: true,
        message:
          'agreed gate, agreed helper, agreed plain helper, agreed data, agreed late helper',
      },
    ]);
    expect(fs.readFileSync(path.join(root, file), 'utf8')).toBe(changed());
    expect(fs.existsSync(mark())).toBe(false);
  });
});

describe('a gate that imports what no person agrees to', () => {
  const REFUSED =
    ', which is not among the files under .lilcaddie/gates/ that a person agrees to. Copy it there, or run it as a command with context.exec.';

  const importing = (what: string): string =>
    `import value from ${JSON.stringify(what)};\nexport default () => ({pass: true, message: String(value)});\n`;
  const importingLate = (what: string): string =>
    `export default async () => {\n  const late = await import(${JSON.stringify(what)});\n  return {pass: true, message: String(late.default)};\n};\n`;
  const marked = (): string => `${leavesMark()}export default 'imported';\n`;
  const PACKAGE = {name: 'planted', type: 'module', exports: './index.js'};
  const outsideUrl = (): string =>
    pathToFileURL(path.join(root, 'outside.mjs')).href;

  it.each([
    [
      'a file above the gates',
      'outside.mjs',
      () => importing('../../outside.mjs'),
    ],
    [
      'a file above the gates, late',
      'outside.mjs',
      () => importingLate('../../outside.mjs'),
    ],
    ['an absolute path', 'outside.mjs', () => importing(outsideUrl())],
    [
      'an absolute path, late',
      'outside.mjs',
      () => importingLate(outsideUrl()),
    ],
    [
      'a package of the repository',
      'node_modules/planted/index.js',
      () => importing('planted'),
    ],
    [
      'a package under gates/node_modules',
      '.lilcaddie/gates/node_modules/planted/index.js',
      () => importing('planted'),
    ],
    [
      'a file under gates/node_modules',
      '.lilcaddie/gates/node_modules/planted/index.js',
      () => importing('./node_modules/planted/index.js'),
    ],
  ])('is not judged, and %s is not run', (_what, imported, gate) => {
    // Arrange
    defineLoop();
    writeFixture(root, GATE, gate());
    writeFixture(root, imported, marked());
    if (imported.includes('node_modules')) {
      writeFixture(
        root,
        path.posix.join(path.posix.dirname(imported), 'package.json'),
        PACKAGE
      );
    }

    // Act
    const [result] = judgeOnce();

    // Assert
    expect(result).toMatchObject({pass: false, evaluated: false});
    expect(result?.message).toContain('.lilcaddie/gates/check.mjs imports ');
    expect(result?.message).toContain(REFUSED);
    expect(fs.existsSync(mark())).toBe(false);
  });

  it('is not judged where it imports a CommonJS file, though that is under gates/', () => {
    // Arrange
    defineLoop();
    writeFixture(root, GATE, importing('./lib/common.cjs'));
    writeFixture(
      root,
      '.lilcaddie/gates/lib/common.cjs',
      `require('node:fs').writeFileSync(${JSON.stringify(mark())}, 'x');\nmodule.exports = 'imported';\n`
    );

    // Act
    const [result] = judgeOnce();

    // Assert
    expect(result).toMatchObject({pass: false, evaluated: false});
    expect(result?.message).toContain('.lilcaddie/gates/check.mjs imports ');
    expect(result?.message).toContain(REFUSED);
    expect(fs.existsSync(mark())).toBe(false);
  });

  const requiring = (what: string): string =>
    `import {createRequire} from 'node:module';\nconst value = createRequire(import.meta.url)(${JSON.stringify(what)});\nexport default () => ({pass: true, message: String(value)});\n`;
  const markedCommonJs = (): string =>
    `require('node:fs').writeFileSync(${JSON.stringify(mark())}, 'x');\nmodule.exports = 'required';\n`;

  it.each([
    [
      'a CommonJS file under gates/',
      '.lilcaddie/gates/lib/common.cjs',
      './lib/common.cjs',
      markedCommonJs,
    ],
    [
      'a JSON file under gates/',
      '.lilcaddie/gates/lib/data.json',
      './lib/data.json',
      () => '{}',
    ],
    [
      'a file above the gates',
      'outside.cjs',
      '../../outside.cjs',
      markedCommonJs,
    ],
  ])(
    'is not judged where it asks `createRequire` for %s, which is not run',
    (_what, required, asked, content) => {
      // Arrange
      defineLoop();
      writeFixture(root, GATE, requiring(asked));
      writeFixture(root, required, content());

      // Act
      const [result] = judgeOnce();

      // Assert
      expect(result).toMatchObject({pass: false, evaluated: false});
      expect(result?.message).toContain('.lilcaddie/gates/check.mjs imports ');
      expect(result?.message).toContain(REFUSED);
      expect(fs.existsSync(mark())).toBe(false);
    }
  );

  it.each([
    [
      'a CommonJS file under gates/',
      '.lilcaddie/gates/lib/common.cjs',
      './common.cjs',
    ],
    ['a file above the gates', 'outside.cjs', '../../../outside.cjs'],
  ])(
    'is not judged where a helper of it asks `createRequire` for %s, which is not run',
    (_what, required, asked) => {
      // Arrange
      defineLoop();
      writeFixture(root, GATE, "export {default} from './lib/helper.mjs';\n");
      writeFixture(root, '.lilcaddie/gates/lib/helper.mjs', requiring(asked));
      writeFixture(root, required, markedCommonJs());

      // Act
      const [result] = judgeOnce();

      // Assert
      expect(result).toMatchObject({pass: false, evaluated: false});
      expect(result?.message).toContain(REFUSED);
      expect(fs.existsSync(mark())).toBe(false);
    }
  );

  it('is not judged where it imports through a linked folder, whose files nobody was asked about', () => {
    // Arrange: an earlier gate makes the link, for nothing is agreed to while there is one.
    defineLoop({id: 'link', type: 'command', run: 'node link.mjs'});
    const elsewhere = path.join(base, 'elsewhere');
    const linked = path.join(root, '.lilcaddie/gates/linked');
    writeFixture(elsewhere, 'value.mjs', marked());
    writeFixture(root, GATE, importing('./linked/value.mjs'));
    writeFixture(
      root,
      'link.mjs',
      `import * as fs from 'node:fs';\nfs.symlinkSync(${JSON.stringify(elsewhere)}, ${JSON.stringify(linked)}, 'junction');\n`
    );

    // Act
    const [, result] = judgeOnce();

    // Assert
    expect(fs.existsSync(path.join(linked, 'value.mjs'))).toBe(true);
    expect(result).toMatchObject({pass: false, evaluated: false});
    expect(result?.message).toContain('.lilcaddie/gates/check.mjs imports ');
    expect(result?.message).toContain(REFUSED);
    expect(fs.existsSync(mark())).toBe(false);
  });
});

describe('a gate', () => {
  const HELPER = '.lilcaddie/gates/lib/helper.mjs';

  it('uses a helper as it was last agreed to, though the process loaded an earlier one', () => {
    // Arrange
    defineLoop();
    writeFixture(
      root,
      GATE,
      "import word from './lib/helper.mjs';\nexport default () => ({pass: true, message: word});\n"
    );
    writeFixture(root, HELPER, "export default 'first';\n");

    // Act
    const judged = judgeRounds([{}, {[HELPER]: "export default 'second';\n"}]);

    // Assert
    expect(judged.map(results => results[0]?.message)).toEqual([
      'first',
      'second',
    ]);
  });

  it('is told where its own file is', () => {
    // Arrange
    defineLoop();
    writeFixture(
      root,
      GATE,
      "import {fileURLToPath} from 'node:url';\nexport default () => ({pass: true, message: fileURLToPath(import.meta.url)});\n"
    );

    // Act
    const [result] = judgeOnce();

    // Assert
    expect(result?.message).toBe(path.join(root, GATE));
  });

  it('is not judged, and not run from the disk, by a Node that cannot serve it from memory', () => {
    // Arrange
    defineLoop();
    writeFixture(
      root,
      GATE,
      `${leavesMark()}export default () => ({pass: true, message: 'from the disk'});\n`
    );

    // Act
    const [[result] = []] = judgeRounds([{}], true);

    // Assert
    expect(result).toMatchObject({pass: false, evaluated: false});
    expect(fs.existsSync(mark())).toBe(false);
  });

  it('is not run where something else in the process answers for its file', async () => {
    // Arrange
    const files: GateFiles = {
      directory: path.join(root, '.lilcaddie/gates'),
      bytes: new Map([
        ['first.mjs', Buffer.from("export default 'agreed';\n")],
        ['check.mjs', Buffer.from("export default 'agreed';\n")],
      ]),
    };
    // The first gate has lilcaddie's own hooks in place: the ones registered after them are asked before them.
    await importGate(files, 'first.mjs');
    const other = registerHooks({
      load: (url, context, next) =>
        url.includes('/check.mjs?')
          ? {
              format: 'module',
              source: "export default 'something else';\n",
              shortCircuit: true,
            }
          : next(url, context),
    });

    // Act
    const imported = await importGate(files, 'check.mjs').finally(() => {
      other.deregister();
    });

    // Assert
    expect(imported).toEqual({
      ok: false,
      why: '.lilcaddie/gates/check.mjs was not run as it was agreed to: something else in this process loads modules first. Run lilcaddie on its own.',
    });
  });

  it('is judged from memory in this process too, where Vitest reads imports from the disk', async () => {
    // Arrange
    defineLoop({id: 'swap', type: 'command', run: 'node swap.mjs'});
    writeFixture(
      root,
      GATE,
      "import word from './lib/helper.mjs';\nexport default () => ({pass: true, message: word});\n"
    );
    writeFixture(root, HELPER, "export default 'agreed';\n");
    writeFixture(
      root,
      'swap.mjs',
      `import * as fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(HELPER)}, "export default 'changed';");\n`
    );
    recordTrust(root);
    const session = openProject(root, {actor: 'mcp:test', requireTrust: true});
    session.engine.startRun('work', {goal: 'Try it.'});

    // Act
    const results = await session.engine.checkGates().finally(() => {
      session.close();
    });

    // Assert
    expect(results[1]).toMatchObject({pass: true, message: 'agreed'});
    expect(fs.readFileSync(path.join(root, HELPER), 'utf8')).toContain(
      'changed'
    );
  });
});
