import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject} from '@looprig/core';
import {allowLongTests, stubFetchHeaders, writeFixture} from '@looprig/testing';

import {API, SCREENSHOT_PARAM, problemSchema, runDetailSchema} from './api.js';
import {startViewer, type Viewer} from './server.js';
import {VISUAL_REVIEW_KIND} from './visuals.js';

// Each test starts a server and reads a store it has just filled.
allowLongTests();

/** Enough of a PNG to be one: its signature, then anything. */
const PNG = Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  Buffer.from('the rest of a picture'),
]);

let root: string;
let outside: string;
let viewer: Viewer | undefined;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-visuals-'));
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-outside-'));
  writeFixture(root, 'page/index.html', '<!doctype html><title>page</title>');
  writeFixture(root, '.looprig/loops/look.json', {
    name: 'look',
    phases: [
      {id: 'verify', gates: [{type: 'custom', name: 'shots'}]},
      {id: 'after'},
    ],
  });
  // A check that reports the pictures it opened, as `visual-check` does.
  writeFixture(
    root,
    '.looprig/gates/shots.mjs',
    "export default () => ({pass: true, message: 'ok', evidence: {dir: 'docs/shots', images: [{name: 'by-check.png'}, {name: '../../../escape.png'}]}});\n"
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await viewer?.close();
  viewer = undefined;
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(outside, {recursive: true, force: true});
});

const picture = (relative: string, bytes: Buffer = PNG): void => {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, bytes);
};

/** Starts a run and records one visual review with `data` as written. */
async function reviewed(data: unknown, advance = false): Promise<string> {
  const session = openProject(root, {actor: 'test'});
  try {
    const run = session.engine.startRun('look', {goal: 'See the orders page'});
    session.engine.addEvidence({
      kind: VISUAL_REVIEW_KIND,
      summary: 'Visual review of the orders page',
      data: typeof data === 'string' ? data : JSON.stringify(data),
    });
    if (advance) await session.engine.advance();
    return run.id;
  } finally {
    session.close();
  }
}

/** Starts the viewer, with every `fetch` of the test carrying its key. */
async function open(): Promise<string> {
  viewer = await startViewer({
    cwd: root,
    port: 0,
    assetsDir: path.join(root, 'page'),
  });
  stubFetchHeaders({authorization: `Bearer ${viewer.key}`});
  return viewer.url;
}

async function visualsOf(url: string, runId: string) {
  const response = await fetch(`${url}${API.run.slice(1)}${runId}`);
  expect(response.status).toBe(200);
  return runDetailSchema.parse(await response.json()).visuals;
}

const imageAt = (url: string, runId: string, file: string): Promise<Response> =>
  fetch(
    `${url}${API.screenshot.slice(1)}${runId}?${new URLSearchParams({
      [SCREENSHOT_PARAM]: file,
    }).toString()}`
  );

describe("a run's screenshots", () => {
  it('lists what a review recorded, with its findings, and serves each picture', async () => {
    picture('docs/shots/orders-320.png');
    const runId = await reviewed({
      verdict: 'fail',
      screenshots: [
        {file: 'docs/shots/orders-320.png', shows: 'Orders, 320 wide'},
        {file: 'docs\\shots\\gone.png', shows: 'Deleted since'},
      ],
      findings: [
        {
          id: 'V-1',
          severity: 'important',
          file: 'docs/shots/orders-320.png',
          where: 'The Export button',
          rule: 'R18',
          problem: 'It is 20 by 20 pixels',
          fix: 'Give it 24 by 24',
        },
        // Not in the form expected: left out, and the rest still shown.
        'a finding that is only a sentence',
        {id: 'V-2', severity: 'catastrophic', problem: 'Unreadable'},
      ],
      notChecked: ['R31: cannot turn reduce-motion on', 7],
    });
    const url = await open();
    const visuals = await visualsOf(url, runId);

    expect(visuals.screenshots).toMatchObject([
      {
        file: 'docs/shots/gone.png',
        shows: 'Deleted since',
        source: 'review',
        phase: 'verify',
        present: false,
      },
      {file: 'docs/shots/orders-320.png', source: 'review', present: true},
    ]);
    expect(visuals.reviews).toHaveLength(1);
    expect(visuals.reviews[0]).toMatchObject({
      verdict: 'fail',
      screenshots: 2,
      summary: 'Visual review of the orders page',
      notChecked: ['R31: cannot turn reduce-motion on'],
    });
    expect(visuals.reviews[0]?.findings).toMatchObject([
      {id: 'V-1', severity: 'important', rule: 'R18'},
      // A severity that cannot be read is not passed off as slight.
      {id: 'V-2', severity: 'important', file: ''},
    ]);

    const image = await imageAt(url, runId, 'docs/shots/orders-320.png');
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/png');
    expect(image.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await image.arrayBuffer()).equals(PNG)).toBe(true);
    expect((await imageAt(url, runId, 'docs/shots/gone.png')).status).toBe(404);
  });

  it('shows the pictures a check opened as vouched for by looprig', async () => {
    picture('docs/shots/by-check.png');
    const runId = await reviewed(
      {screenshots: [{file: 'docs/shots/by-check.png', shows: 'The list'}]},
      true
    );
    const url = await open();
    const visuals = await visualsOf(url, runId);

    // Named by both: the check vouches for it, the review says what it shows.
    expect(visuals.screenshots).toMatchObject([
      {
        file: 'docs/shots/by-check.png',
        source: 'check',
        shows: 'The list',
        present: true,
      },
    ]);
    expect(visuals.reviews[0]?.verdict).toBe('unknown');
  });

  it('never sends a file the run did not record, or one that is not a picture inside the repository', async () => {
    picture('docs/shots/recorded.png');
    picture('docs/shots/unrecorded.png');
    picture('docs/shots/words.png', Buffer.from('not a picture at all'));
    fs.writeFileSync(path.join(outside, 'secret.png'), PNG);
    const escape = path
      .relative(root, path.join(outside, 'secret.png'))
      .replaceAll('\\', '/');
    const runId = await reviewed({
      screenshots: [
        {file: 'docs/shots/recorded.png'},
        {file: 'docs/shots/words.png'},
        {file: escape},
        {file: path.join(outside, 'secret.png')},
        {file: '.looprig/state/looprig.db'},
        {file: '.looprig/loops/look.json'},
      ],
    });
    const url = await open();
    const visuals = await visualsOf(url, runId);

    // Only paths that are an image's and stay inside are listed at all.
    expect(visuals.screenshots.map(shot => shot.file)).toEqual([
      'docs/shots/recorded.png',
      'docs/shots/words.png',
    ]);
    expect((await imageAt(url, runId, 'docs/shots/recorded.png')).status).toBe(
      200
    );
    for (const file of [
      'docs/shots/unrecorded.png',
      // Recorded, and a picture in name only.
      'docs/shots/words.png',
      escape,
      path.join(outside, 'secret.png'),
      '.looprig/state/looprig.db',
      '.looprig/loops/look.json',
      '',
    ]) {
      const refused = await imageAt(url, runId, file);
      expect(refused.status, file).toBe(404);
      expect(problemSchema.parse(await refused.json()).error).toMatch(
        /has no screenshot/
      );
    }
    expect((await imageAt(url, 'not-a-run', 'x.png')).status).toBe(400);
  });

  it('a review that cannot be read back is still shown as having happened', async () => {
    const runId = await reviewed('{"verdict": "pass", "screenshots": [');
    const url = await open();
    const visuals = await visualsOf(url, runId);

    expect(visuals.screenshots).toEqual([]);
    expect(visuals.reviews).toMatchObject([
      {verdict: 'unknown', screenshots: 0, findings: []},
    ]);
  });

  it('a run that recorded nothing to look at has nothing listed', async () => {
    const session = openProject(root, {actor: 'test'});
    let runId: string;
    try {
      runId = session.engine.startRun('look', {goal: 'Nothing seen'}).id;
      session.engine.addEvidence({kind: 'verification', summary: 'checked'});
    } finally {
      session.close();
    }
    const url = await open();
    expect(await visualsOf(url, runId)).toEqual({screenshots: [], reviews: []});
  });
});
