import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy, writeFixture} from '@lilcaddie/testing';

import {SUPERSEDED_MARKER, buildIdentity, watchBuild} from './build.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-build-'));
  writeFixture(root, 'dist/bin.js', 'export const version = 1;\n');
  writeFixture(root, 'dist/engine/advance.js', 'export const rule = "old";\n');
  writeFixture(root, 'dist/bin.d.ts', 'export declare const version: 1;\n');
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const dist = (): string => path.join(root, 'dist');

function clock(): {now: () => number; pass: (ms: number) => void} {
  let at = 0;
  return {
    now: () => at,
    pass: ms => {
      at += ms;
    },
  };
}

describe('buildIdentity', () => {
  it('is the same for the same code, and changes when any code file does', () => {
    const before = buildIdentity([dist()]);
    expect(before).not.toBeNull();
    expect(buildIdentity([dist()])).toBe(before);

    writeFixture(
      root,
      'dist/engine/advance.js',
      'export const rule = "new";\n'
    );

    expect(buildIdentity([dist()])).not.toBe(before);
  });

  it('goes by what the files hold, not when they were written or what else is there', () => {
    const before = buildIdentity([dist()]);

    writeFixture(root, 'dist/bin.js', 'export const version = 1;\n');
    writeFixture(root, 'dist/bin.d.ts', 'export declare const version: 2;\n');
    writeFixture(root, 'dist/bin.js.map', '{}');

    expect(buildIdentity([dist()])).toBe(before);
  });

  it('notices a code file added or removed', () => {
    const before = buildIdentity([dist()]);
    writeFixture(root, 'dist/engine/trust.js', 'export const asked = true;\n');
    const added = buildIdentity([dist()]);
    fs.rmSync(path.join(root, 'dist/engine/advance.js'));

    expect(added).not.toBe(before);
    expect(buildIdentity([dist()])).not.toBe(added);
  });

  it('is null, never a value, where there is no code to read', () => {
    expect(buildIdentity([path.join(root, 'nowhere')])).toBeNull();
    expect(buildIdentity([])).toBeNull();
  });
});

describe('watchBuild', () => {
  it('refuses once another version of the plugin took this one’s place, at once and with what to type', () => {
    const marker = path.join(root, SUPERSEDED_MARKER);
    const build = watchBuild([dist()], clock().now, marker);
    build.assertCurrent();

    fs.writeFileSync(marker, '');

    const refusal = thrownBy(() => {
      build.assertCurrent();
    });
    expect(isLilCaddieError(refusal, 'E_STALE_SERVER')).toBe(true);
    expect(refusal).toMatchObject({
      hint: expect.stringContaining('/reload-plugins') as unknown,
    });
  });

  it('lets calls through while the code on disk is what was loaded', () => {
    const time = clock();
    const build = watchBuild([dist()], time.now);

    time.pass(60_000);

    expect(
      thrownBy(() => {
        build.assertCurrent();
      })
    ).toBeUndefined();
  });

  it('refuses once lilcaddie is rebuilt underneath it, and says how to get a current server', () => {
    const time = clock();
    const build = watchBuild([dist()], time.now);

    writeFixture(
      root,
      'dist/engine/advance.js',
      'export const rule = "new";\n'
    );
    time.pass(5_000);
    const refused = thrownBy(() => {
      build.assertCurrent();
    });

    expect(isLilCaddieError(refused, 'E_STALE_SERVER')).toBe(true);
    expect(String(refused)).toMatch(/older than the lilcaddie on disk/);
  });

  it('stays stale: the old files coming back do not make this process newer', () => {
    const time = clock();
    const build = watchBuild([dist()], time.now);
    writeFixture(
      root,
      'dist/engine/advance.js',
      'export const rule = "new";\n'
    );
    time.pass(5_000);
    thrownBy(() => {
      build.assertCurrent();
    });

    writeFixture(
      root,
      'dist/engine/advance.js',
      'export const rule = "old";\n'
    );
    time.pass(5_000);

    expect(
      isLilCaddieError(
        thrownBy(() => {
          build.assertCurrent();
        }),
        'E_STALE_SERVER'
      )
    ).toBe(true);
  });

  it('refuses from the start when what it loaded could not be read', () => {
    const build = watchBuild([path.join(root, 'nowhere')]);

    expect(
      isLilCaddieError(
        thrownBy(() => {
          build.assertCurrent();
        }),
        'E_STALE_SERVER'
      )
    ).toBe(true);
  });

  it('does not read the code again on every call in a burst', () => {
    const time = clock();
    const build = watchBuild([dist()], time.now);
    writeFixture(
      root,
      'dist/engine/advance.js',
      'export const rule = "new";\n'
    );

    time.pass(500);
    expect(
      thrownBy(() => {
        build.assertCurrent();
      })
    ).toBeUndefined();
    time.pass(2_000);
    expect(
      isLilCaddieError(
        thrownBy(() => {
          build.assertCurrent();
        }),
        'E_STALE_SERVER'
      )
    ).toBe(true);
  });
});
