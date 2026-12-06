import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {LilCaddieError} from './errors.js';
import {
  licenceFilesIn,
  packageDirsOf,
  readBundledPackage,
  thirdPartyNotices,
  writeThirdPartyNotices,
} from './notices.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-notices-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

function makePackage(
  relative: string,
  manifest: object | string,
  files: Readonly<Record<string, string>> = {}
): string {
  const dir = path.join(root, relative);
  fs.mkdirSync(path.join(dir, 'dist'), {recursive: true});
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    typeof manifest === 'string' ? manifest : JSON.stringify(manifest)
  );
  fs.writeFileSync(path.join(dir, 'dist', 'index.js'), 'export {};');
  for (const [name, text] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

describe('packageDirsOf', () => {
  it('names the innermost package of each input, with its scope, and leaves out the workspace', () => {
    const inputs = [
      path.join(root, 'node_modules/.pnpm/a@1/node_modules/a/dist/x.js'),
      path.join(root, 'node_modules/.pnpm/a@1/node_modules/a/dist/y.js'),
      path.join(root, 'node_modules/@scope/b/lib/index.js'),
      path.join(root, 'node_modules/c/node_modules/d/index.js'),
      path.join(root, 'packages/shared/dist/index.js'),
    ];
    expect([...packageDirsOf(inputs)].sort()).toEqual(
      [
        path.join(root, 'node_modules/.pnpm/a@1/node_modules/a'),
        path.join(root, 'node_modules/@scope/b'),
        path.join(root, 'node_modules/c/node_modules/d'),
      ].sort()
    );
  });
});

describe('readBundledPackage', () => {
  it('reads the name, version, licence and every licence file', () => {
    const dir = makePackage(
      'node_modules/a',
      {name: 'a', version: '1.0.0', license: 'MIT'},
      {'LICENSE.md': ' MIT text \n', NOTICE: 'notice text', 'README.md': 'no'}
    );
    expect(licenceFilesIn(dir)).toEqual(['LICENSE.md', 'NOTICE']);
    expect(readBundledPackage(dir)).toEqual({
      name: 'a',
      version: '1.0.0',
      license: 'MIT',
      licenceTexts: ['MIT text', 'notice text'],
    });
  });

  it('refuses a package with no readable manifest, saying what to do', () => {
    const dir = path.join(root, 'node_modules', 'gone');
    fs.mkdirSync(dir, {recursive: true});
    const failure = (() => {
      try {
        readBundledPackage(dir);
      } catch (error) {
        return error;
      }
      return undefined;
    })();
    expect(failure).toBeInstanceOf(LilCaddieError);
    expect(failure).toMatchObject({code: 'E_INVALID_INPUT'});
    expect(String(failure)).toContain('Reinstall the dependencies');
  });

  it('refuses a manifest with no version, since the package cannot be credited', () => {
    const dir = makePackage('node_modules/b', {name: 'b'});
    expect(() => readBundledPackage(dir)).toThrow(/has no "version"/);
  });

  it('refuses a manifest that is not an object', () => {
    const dir = makePackage('node_modules/c', '"just a string"');
    expect(() => readBundledPackage(dir)).toThrow(/not a JSON object/);
  });
});

describe('thirdPartyNotices', () => {
  it('lists each package once, in name order, and says when it ships no licence file', () => {
    const text = thirdPartyNotices(
      [
        {name: 'zeta', version: '2.0.0', license: 'ISC', licenceTexts: ['ISC']},
        {name: 'alpha', version: '1.0.0', license: undefined, licenceTexts: []},
        {name: 'zeta', version: '2.0.0', license: 'ISC', licenceTexts: ['ISC']},
      ],
      'Intro.\n'
    );
    expect(text.startsWith('Intro.\n')).toBe(true);
    expect(text.indexOf('alpha 1.0.0')).toBeLessThan(
      text.indexOf('zeta 2.0.0')
    );
    expect(text.match(/zeta 2\.0\.0/g)).toHaveLength(1);
    expect(text).toContain('License: not stated in its package.json');
    expect(text).toContain('ships no licence file');
    expect(text).toContain('See its own repository for its terms.');
  });

  it('points a package with no licence file to its licence text, when it names one', () => {
    const named = thirdPartyNotices(
      [{name: 'a', version: '1.0.0', license: 'Apache-2.0', licenceTexts: []}],
      ''
    );
    expect(named).toContain('https://spdx.org/licenses/Apache-2.0.html');
    const compound = thirdPartyNotices(
      [{name: 'b', version: '1.0.0', license: '(MIT OR X)', licenceTexts: []}],
      ''
    );
    expect(compound).not.toContain('spdx.org');
  });
});

describe('writeThirdPartyNotices', () => {
  it('writes the file for the packages a build read, and counts them', () => {
    const dir = makePackage(
      'node_modules/a',
      {name: 'a', version: '1.0.0', license: 'MIT'},
      {LICENSE: 'MIT text'}
    );
    const out = path.join(root, 'out');
    fs.mkdirSync(out);
    expect(
      writeThirdPartyNotices([path.join(dir, 'dist', 'index.js')], out, 'Hi.')
    ).toBe(1);
    const written = fs.readFileSync(
      path.join(out, 'THIRD_PARTY_LICENSES.txt'),
      'utf8'
    );
    expect(written).toContain('a 1.0.0');
    expect(written).toContain('MIT text');
  });
});
