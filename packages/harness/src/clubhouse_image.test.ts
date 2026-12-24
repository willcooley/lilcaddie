import {readFileSync} from 'node:fs';

import {describe, expect, it} from 'vitest';
import {z} from 'zod';

/**
 * The Clubhouse server's image is built from the files its
 * `Dockerfile.dockerignore` takes back, and Turborepo reruns the server's
 * tests, the install test that builds the image among them, only where one
 * of the inputs `turbo.json` gives them has changed. These tests hold the two
 * lists to each other, so that a change to any file the image copies runs
 * the server's tests again.
 */

const SERVER_TESTS = '@lilcaddie/clubhouse-api#test';
const SERVER_FOLDER = 'apps/clubhouse-api/';
const ROOT = '$TURBO_ROOT$/';
const PACKAGE_DEFAULT = '$TURBO_DEFAULT$';
const EVERYTHING_BELOW = '/**';

/** Read by the server's tests themselves, and not copied into the image. */
const READ_BY_THE_TESTS = ['packages/testing/records'];

const turboSchema = z.object({
  tasks: z.record(
    z.string(),
    z.object({inputs: z.array(z.string()).optional()})
  ),
});

function readRoot(name: string): string {
  return readFileSync(new URL(`../../../${name}`, import.meta.url), 'utf8');
}

/** A path of the repository, as both lists can write it: no root marker, no `/**` after a folder. */
function plainPath(written: string): string {
  const fromRoot = written.startsWith(ROOT)
    ? written.slice(ROOT.length)
    : written;
  return fromRoot.endsWith(EVERYTHING_BELOW)
    ? fromRoot.slice(0, -EVERYTHING_BELOW.length)
    : fromRoot;
}

const turbo = turboSchema.parse(JSON.parse(readRoot('turbo.json')));
const testInputs = turbo.tasks[SERVER_TESTS]?.inputs ?? [];

const ignoreLines = readRoot('apps/clubhouse-api/Dockerfile.dockerignore')
  .split('\n')
  .map(line => line.trim())
  .filter(line => line !== '' && !line.startsWith('#'));
const takenBack = ignoreLines
  .filter(line => line.startsWith('!'))
  .map(line => line.slice(1));
const ignoredAgain = ignoreLines.filter(
  line => line !== '*' && !line.startsWith('!')
);

describe("the Clubhouse server's tests and its image", () => {
  it("take the server's own folder whole, as Turborepo's default for the package", () => {
    expect(testInputs).toContain(PACKAGE_DEFAULT);
  });

  it('name the same files outside the server, besides those the tests read themselves', () => {
    const fromTurbo = testInputs
      .filter(input => input.startsWith(ROOT))
      .map(plainPath);
    const fromImage = takenBack.filter(path => !path.startsWith(SERVER_FOLDER));

    expect([...fromTurbo].sort()).toEqual(
      [...fromImage, ...READ_BY_THE_TESTS].sort()
    );
  });

  it('leave out the same files', () => {
    const leftOut = testInputs
      .filter(input => input.startsWith(`!${ROOT}`))
      .map(input => plainPath(input.slice(1)));

    expect([...leftOut].sort()).toEqual([...ignoredAgain].sort());
  });
});
