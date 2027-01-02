import {Buffer} from 'node:buffer';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';
import {appendEvent} from '../store/ledger.js';
import {openStore} from '../store/store.js';

allowLongTests();

const FOLDER = 'docs/features/export';
const LARGEST_DOCUMENT = 512 * 1024;
/** When every file of these tests was changed last, so that their names alone order them. */
const CHANGED = new Date('2026-03-01T10:00:00.000Z');

let home: string;
let root: string;
let session: OpenProject;
let runId: RunId;

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-document-set-'));
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [
      {
        id: 'do',
        outputs: {slug: {type: 'string'}},
        gates: [{type: 'custom', name: 'doc', options: {area: 'features'}}],
      },
    ],
  });
  writeFixture(
    root,
    '.lilcaddie/gates/doc.mjs',
    "export default () => ({pass: true, message: 'ok'});\n"
  );
  session = openProject(root, {actor: 'cli:chris'});
  runId = session.engine.startRun('work', {goal: 'Add an export'}).id;
  session.engine.setOutput('slug', 'export');
});

afterEach(() => {
  session.close();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

/** Writes a file in the run's own folder. */
function document(name: string, content: string | Buffer): void {
  const at = path.join(root, FOLDER, name);
  fs.mkdirSync(path.dirname(at), {recursive: true});
  fs.writeFileSync(at, content);
  fs.utimesSync(at, CHANGED, CHANGED);
}

/** Writes in the ledger that the run rendered an artifact to `written`, whatever that is. */
function rendered(written: string): void {
  const store = openStore(session.project.storeFile);
  try {
    store.write(tx => {
      appendEvent(tx, {
        runId,
        kind: 'artifact.rendered',
        actor: 'cli:chris',
        payload: {name: 'report', path: written},
      });
    });
  } finally {
    store.close();
  }
}

/** A name of the run's folder with a number of two digits, so that names stand in the order of their numbers. */
const numbered = (index: number): string =>
  `d${String(index).padStart(2, '0')}.md`;

describe('what would be sent of the documents of a run', () => {
  it('is each with the size of its text, in the order the local viewer lists them', () => {
    // Arrange
    document('spec.md', '# Spec\n');
    document('idea.md', '# Idéa\n');

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    expect(shown).toEqual({
      documents: [
        {file: `${FOLDER}/idea.md`, bytes: 8},
        {file: `${FOLDER}/spec.md`, bytes: 7},
      ],
      leftOut: [],
    });
  });

  it('holds a document of 512 KiB and leaves out, for its size, one a byte larger', () => {
    // Arrange
    document('a.md', '漢'.repeat(174_762) + 'ab');
    document('b.md', '漢'.repeat(174_762) + 'abc');

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    expect(shown).toEqual({
      documents: [{file: `${FOLDER}/a.md`, bytes: LARGEST_DOCUMENT}],
      leftOut: [{file: `${FOLDER}/b.md`, why: 'size'}],
    });
  });

  it.each([
    ['holds a NUL byte', Buffer.from('a\u0000b')],
    ['is not UTF-8', Buffer.from([0x63, 0x61, 0x66, 0xe9])],
  ])('leaves out, for not being text, a file that %s', (_what, content) => {
    // Arrange
    document('odd.md', content);

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    expect(shown).toEqual({
      documents: [],
      leftOut: [{file: `${FOLDER}/odd.md`, why: 'not-text'}],
    });
  });

  it('holds the first 80 of 82 documents and leaves out the last two for their number', () => {
    // Arrange
    for (let index = 0; index < 82; index += 1) document(numbered(index), 'a');

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    expect(shown.documents).toHaveLength(80);
    expect(shown.documents[79]?.file).toBe(`${FOLDER}/d79.md`);
    expect(shown.leftOut).toEqual([
      {file: `${FOLDER}/d80.md`, why: 'number'},
      {file: `${FOLDER}/d81.md`, why: 'number'},
    ]);
  });

  it('leaves out, for being gone, a file the run rendered that is no longer there', () => {
    // Arrange
    rendered('docs/reports/gone.md');

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    expect(shown).toEqual({
      documents: [],
      leftOut: [{file: 'docs/reports/gone.md', why: 'gone'}],
    });
  });

  it('leaves out, for its name, a file whose name holds a character a reader would not see, and gives the name without it', () => {
    // Arrange
    document('sp\u200bec.md', '# Spec\n');

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    expect(shown).toEqual({
      documents: [],
      leftOut: [{file: `${FOLDER}/spec.md`, why: 'name'}],
    });
  });

  it('leaves out, for its name, a file the run rendered whose name is longer than 400 characters, and gives the name cut', () => {
    // Arrange
    const longest = `docs/${'n'.repeat(392)}.md`;
    rendered(longest);
    rendered(`docs/${'n'.repeat(393)}.md`);

    // Act
    const {leftOut} = session.engine.documentsPreview(runId);

    // Assert
    const cut = leftOut.find(({why}) => why === 'name')?.file ?? '';
    expect(leftOut).toHaveLength(2);
    expect(leftOut).toContainEqual({file: longest, why: 'gone'});
    expect(cut).toMatch(/^docs\/n{100}/);
    expect(cut.length).toBeLessThanOrEqual(400);
  });

  it('gives the size of a text of 200,001 characters as sent: the first 200,000 and the line that says one was not kept', () => {
    // Arrange
    document('long.md', 'a'.repeat(200_001));

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    const note =
      '\n… [1 chars not kept: too long to check for secrets]'.length + 2;
    expect(shown.documents).toEqual([
      {file: `${FOLDER}/long.md`, bytes: 200_000 + note},
    ]);
  });

  it('leaves out documents from the end, for the size of the set, until the set is at most 16 MiB', () => {
    // Arrange: 31 documents of 512 KiB fit in 16 MiB with their names, and 32 do not.
    for (let index = 0; index < 33; index += 1) {
      document(numbered(index), '漢'.repeat(174_762) + 'ab');
    }

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    expect(shown.documents).toHaveLength(31);
    expect(shown.leftOut).toEqual([
      {file: `${FOLDER}/d31.md`, why: 'set-size'},
      {file: `${FOLDER}/d32.md`, why: 'set-size'},
    ]);
  });

  it('is nothing where the run wrote no document', () => {
    // Arrange: a run with an empty folder.

    // Act
    const shown = session.engine.documentsPreview(runId);

    // Assert
    expect(shown).toEqual({documents: [], leftOut: []});
  });
});
