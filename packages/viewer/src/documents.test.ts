import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {appendEvent, openProject, openStore} from '@lilcaddie/core';
import {parseId} from '@lilcaddie/shared';
import {
  allowLongTests,
  stubFetchHeaders,
  writeFixture,
} from '@lilcaddie/testing';

import {
  API,
  DOCUMENT_PARAM,
  documentTextSchema,
  problemSchema,
  runDetailSchema,
} from './api.js';
import {MAX_DOCUMENT_BYTES} from './documents.js';
import {startViewer, type Viewer} from './server.js';

allowLongTests();

let root: string;
let outside: string;
let viewer: Viewer | undefined;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-documents-'));
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-outside-'));
  writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(root, '.lilcaddie/loops/feature.json', {
    name: 'feature',
    phases: [
      {
        id: 'write',
        outputs: {slug: {type: 'string'}},
        gates: [{type: 'custom', name: 'doc', options: {area: 'features'}}],
        artifacts: ['report'],
      },
    ],
  });
  writeFixture(
    root,
    '.lilcaddie/gates/doc.mjs',
    "export default () => ({pass: true, message: 'ok'});\n"
  );
  writeFixture(root, '.lilcaddie/artifacts/report.json', {
    output: 'docs/reports/{{run.id}}.md',
    template: 'report.md',
  });
  writeFixture(root, '.lilcaddie/artifacts/report.md', '# {{loop.name}}\n');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await viewer?.close();
  viewer = undefined;
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(outside, {recursive: true, force: true});
});

interface Started {
  readonly slug?: string;
  readonly render?: boolean;
}

function started({slug, render = false}: Started = {}): string {
  const session = openProject(root, {actor: 'test'});
  try {
    const run = session.engine.startRun('feature', {goal: 'Add an export'});
    if (slug !== undefined) session.engine.setOutput('slug', slug);
    if (render) session.engine.renderArtifact('report');
    return run.id;
  } finally {
    session.close();
  }
}

async function open(): Promise<string> {
  viewer = await startViewer({
    cwd: root,
    port: 0,
    assetsDir: path.join(root, 'page'),
  });
  stubFetchHeaders({authorization: `Bearer ${viewer.key}`});
  return viewer.url;
}

async function documentsOf(url: string, runId: string) {
  const response = await fetch(`${url}${API.run.slice(1)}${runId}`);
  expect(response.status).toBe(200);
  return runDetailSchema.parse(await response.json()).documents;
}

const textAt = (url: string, runId: string, file: string): Promise<Response> =>
  fetch(
    `${url}${API.document.slice(1)}${runId}?${new URLSearchParams({
      [DOCUMENT_PARAM]: file,
    }).toString()}`
  );

describe("a run's documents", () => {
  it('lists the report lilcaddie rendered and the files in the run’s folder, and serves the text of each', async () => {
    writeFixture(root, 'docs/features/export/spec.md', '﻿# Spec\n\nAC-1\n');
    writeFixture(root, 'docs/features/export/proof/before.json', '{"n": 1}\n');
    writeFixture(root, 'docs/features/export/proof/shot.png', 'a picture');
    writeFixture(root, 'docs/features/another/spec.md', '# Not this run\n');
    const runId = started({slug: 'export', render: true});
    const url = await open();

    const documents = await documentsOf(url, runId);

    expect(documents.folders).toEqual(['docs/features/export']);
    expect(documents.truncated).toBe(false);
    expect(documents.documents).toMatchObject([
      {
        file: `docs/reports/${runId}.md`,
        source: 'rendered',
        artifact: 'report',
        readable: true,
      },
      {source: 'folder', artifact: null, readable: true},
      {source: 'folder', artifact: null, readable: true},
    ]);
    expect(documents.documents.map(document => document.file).sort()).toEqual([
      'docs/features/export/proof/before.json',
      'docs/features/export/spec.md',
      `docs/reports/${runId}.md`,
    ]);

    const spec = await textAt(url, runId, 'docs/features/export/spec.md');
    expect(spec.status).toBe(200);
    expect(documentTextSchema.parse(await spec.json())).toMatchObject({
      file: 'docs/features/export/spec.md',
      text: '# Spec\n\nAC-1\n',
    });
    const report = await textAt(url, runId, `docs/reports/${runId}.md`);
    expect(documentTextSchema.parse(await report.json()).text).toContain(
      '# feature'
    );
  });

  it('lists a rendered report that was deleted since as no longer there, and does not serve it', async () => {
    const runId = started({render: true});
    fs.rmSync(path.join(root, 'docs/reports', `${runId}.md`));
    const url = await open();

    const documents = await documentsOf(url, runId);

    expect(documents.folders).toEqual([]);
    expect(documents.documents).toMatchObject([
      {source: 'rendered', bytes: null, changedAt: null, readable: false},
    ]);
    const response = await textAt(url, runId, `docs/reports/${runId}.md`);
    expect(response.status).toBe(404);
    expect(problemSchema.parse(await response.json()).error).toContain(
      'no document'
    );
  });

  it('lists no file whose recorded name is longer than 400 characters', async () => {
    const runId = started({render: true});
    const session = openProject(root, {actor: 'test'});
    const store = openStore(session.project.storeFile);
    try {
      store.write(tx => {
        appendEvent(tx, {
          runId: parseId('run', runId),
          kind: 'artifact.rendered',
          actor: 'test',
          payload: {name: 'report', path: `docs/${'n'.repeat(393)}.md`},
        });
      });
    } finally {
      store.close();
      session.close();
    }
    const url = await open();

    const {documents} = await documentsOf(url, runId);

    expect(documents.map(({file}) => file)).toEqual([
      `docs/reports/${runId}.md`,
    ]);
  });

  it('lists nothing for a run that named no folder and rendered nothing', async () => {
    writeFixture(root, 'docs/features/export/spec.md', '# Spec\n');
    const runId = started();
    const url = await open();

    expect(await documentsOf(url, runId)).toEqual({
      folders: [],
      documents: [],
      truncated: false,
    });
  });

  it('lists a file too large to show, or that is not text, without serving it', async () => {
    writeFixture(
      root,
      'docs/features/export/long.md',
      'x'.repeat(MAX_DOCUMENT_BYTES + 1)
    );
    fs.writeFileSync(
      path.join(root, 'docs/features/export/binary.txt'),
      Buffer.from([0x61, 0x00, 0x62])
    );
    const runId = started({slug: 'export'});
    const url = await open();

    const documents = await documentsOf(url, runId);

    expect(
      documents.documents.map(document => [document.file, document.readable])
    ).toEqual(
      expect.arrayContaining([
        ['docs/features/export/long.md', false],
        ['docs/features/export/binary.txt', true],
      ])
    );
    expect(
      (await textAt(url, runId, 'docs/features/export/long.md')).status
    ).toBe(404);
    expect(
      (await textAt(url, runId, 'docs/features/export/binary.txt')).status
    ).toBe(404);
  });

  it('never sends a file the run’s record and folder do not name', async () => {
    writeFixture(root, 'docs/features/export/spec.md', '# Spec\n');
    writeFixture(root, 'docs/features/export/.hidden.md', 'hidden\n');
    writeFixture(root, 'docs/private.md', 'not this run’s\n');
    fs.writeFileSync(path.join(outside, 'secret.md'), 'secret\n');
    const runId = started({slug: 'export'});
    const url = await open();
    const escape = path
      .relative(root, path.join(outside, 'secret.md'))
      .replaceAll('\\', '/');

    expect(
      (await documentsOf(url, runId)).documents.map(document => document.file)
    ).toEqual(['docs/features/export/spec.md']);
    for (const file of [
      'docs/private.md',
      'docs/features/export/.hidden.md',
      'docs/features/export/../../private.md',
      'docs/features/another/../export/spec.md',
      escape,
      path.join(outside, 'secret.md'),
      '.lilcaddie/loops/feature.json',
      '.lilcaddie/state/lilcaddie.db',
      '',
    ]) {
      const response = await textAt(url, runId, file);
      expect([file, response.status]).toEqual([file, 404]);
    }
    expect((await textAt(url, 'r_nonesuch00', 'x.md')).status).toBe(404);
    expect((await textAt(url, 'not a run', 'x.md')).status).toBe(400);
  });

  it('refuses a document to a caller without the key', async () => {
    writeFixture(root, 'docs/features/export/spec.md', '# Spec\n');
    const runId = started({slug: 'export'});
    const url = await open();
    vi.unstubAllGlobals();

    const response = await textAt(url, runId, 'docs/features/export/spec.md');

    expect(response.status).toBe(401);
  });
});
