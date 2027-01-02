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
/** When every file of these tests was changed last, so that their names alone order them. */
const CHANGED = new Date('2026-03-01T10:00:00.000Z');

let home: string;
let root: string;
let outside: string;
let session: OpenProject;

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-documents-'));
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-outside-'));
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
});

afterEach(() => {
  session.close();
  vi.unstubAllEnvs();
  for (const folder of [root, outside, home]) {
    fs.rmSync(folder, {recursive: true, force: true});
  }
});

function file(name: string, text: string): void {
  writeFixture(root, name, text);
  fs.utimesSync(path.join(root, name), CHANGED, CHANGED);
}

/** A run whose documents are under {@link FOLDER}. */
function startedRun(): RunId {
  const run = session.engine.startRun('work', {goal: 'Add an export'});
  session.engine.setOutput('slug', 'export');
  return run.id;
}

/** Writes in the ledger that the run rendered an artifact to `written`, whatever that is. */
function rendered(runId: RunId, written: string): void {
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

const filesOf = (runId: RunId): string[] =>
  session.engine.runDocuments(runId).documents.map(document => document.file);

describe('the documents of a run', () => {
  it('are the files it rendered, first, and the text files in its own folder', () => {
    // Arrange
    file(`${FOLDER}/spec.md`, '# Spec\n');
    file(`${FOLDER}/proof/tests.json`, '{}\n');
    file(`${FOLDER}/shot.png`, 'a picture');
    file('docs/features/another/spec.md', '# Not this run\n');
    file('docs/reports/r.md', '# Report\n');
    const runId = startedRun();
    rendered(runId, 'docs/reports/r.md');

    // Act
    const found = session.engine.runDocuments(runId);

    // Assert
    expect(found).toEqual({
      folders: [FOLDER],
      documents: [
        {
          file: 'docs/reports/r.md',
          source: 'rendered',
          artifact: 'report',
          bytes: 9,
          changedAt: '2026-03-01T10:00:00.000Z',
        },
        {
          file: `${FOLDER}/proof/tests.json`,
          source: 'folder',
          artifact: null,
          bytes: 3,
          changedAt: '2026-03-01T10:00:00.000Z',
        },
        {
          file: `${FOLDER}/spec.md`,
          source: 'folder',
          artifact: null,
          bytes: 7,
          changedAt: '2026-03-01T10:00:00.000Z',
        },
      ],
    });
  });

  it.each([
    ['climbs out of the repository', '../secret.md'],
    ['climbs out from inside it', 'docs/../../secret.md'],
    ['is absolute', '/etc/passwd'],
    ['names a drive', 'C:\\Users\\someone\\secret.md'],
  ])('hold no file whose recorded name %s', (_what, written) => {
    // Arrange
    file(`${FOLDER}/spec.md`, '# Spec\n');
    const runId = startedRun();
    rendered(runId, written);

    // Act
    const files = filesOf(runId);

    // Assert
    expect(files).toEqual([`${FOLDER}/spec.md`]);
  });

  it('hold nothing of a folder that is a link to one outside the repository', () => {
    // Arrange
    fs.writeFileSync(path.join(outside, 'secret.md'), 'A secret plan');
    fs.mkdirSync(path.join(root, 'docs', 'features'), {recursive: true});
    fs.symlinkSync(outside, path.join(root, FOLDER), 'junction');
    const runId = startedRun();

    // Act
    const files = filesOf(runId);

    // Assert
    expect(files).toEqual([]);
  });

  it('give no size for a recorded file that is reached only through a link out of the repository', () => {
    // Arrange
    fs.writeFileSync(path.join(outside, 'secret.md'), 'A secret plan');
    fs.mkdirSync(path.join(root, 'docs'), {recursive: true});
    fs.symlinkSync(outside, path.join(root, 'docs', 'link'), 'junction');
    const runId = startedRun();
    rendered(runId, 'docs/link/secret.md');

    // Act
    const {documents} = session.engine.runDocuments(runId);

    // Assert
    expect(documents.map(({file: name, bytes}) => [name, bytes])).toEqual([
      ['docs/link/secret.md', null],
    ]);
  });

  it('name a file once, without the slash its recorded name ends in', () => {
    // Arrange
    file(`${FOLDER}/spec.md`, '# Spec\n');
    const runId = startedRun();
    rendered(runId, `${FOLDER}/spec.md/`);

    // Act
    const files = filesOf(runId);

    // Assert
    expect(files).toEqual(['docs/features/export/spec.md']);
  });

  it('are none for a run that wrote none', () => {
    // Arrange
    const runId = startedRun();

    // Act
    const files = filesOf(runId);

    // Assert
    expect(files).toEqual([]);
  });
});
