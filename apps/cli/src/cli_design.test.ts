import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

const THEME = `---
colors:
  primary: "#1a4b8c"
  surface: "#ffffff"
  on-surface: "#1c1b1f"
typography:
  body-md:
    fontFamily: Inter
    fontSize: 16px
---
`;

let root = '';

beforeEach(() => {
  clearLilCaddieEnv();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-design-'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('lilcaddie design check', () => {
  it('passes a theme in order and says what it holds, in a folder lilcaddie is not set up in', async () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'DESIGN.md'), THEME);

    // Act
    const {code, out} = await runIn(root, ['design', 'check']);

    // Assert
    expect(code).toBe(EXIT_OK);
    expect(out).toContain(
      'DESIGN.md passes: 3 colours, 1 text style, 0 components.'
    );
    expect(fs.readdirSync(root)).toEqual(['DESIGN.md']);
  });

  it('reads the theme at the root from a folder below it', async () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'DESIGN.md'), THEME);
    fs.mkdirSync(path.join(root, '.lilcaddie'));
    const below = path.join(root, 'src');
    fs.mkdirSync(below);

    // Act
    const {code} = await runIn(below, ['design', 'check']);

    // Assert
    expect(code).toBe(EXIT_OK);
  });

  it('says each problem with its line and its rule, and ends with 2', async () => {
    // Arrange
    fs.writeFileSync(
      path.join(root, 'other.md'),
      THEME.replace('"#1c1b1f"', '"#dddddd"')
    );

    // Act
    const {code, out} = await runIn(root, ['design', 'check', 'other.md']);

    // Assert
    expect(code).toBe(EXIT_NOT_YET);
    expect(out).toContain('other.md has 1 problem.');
    expect(out).toContain('line 5, colors.on-surface: ');
    expect(out).toContain('design/contrast');
  });

  it('gives the same as JSON, the words of the file marked as such', async () => {
    // Arrange
    fs.writeFileSync(
      path.join(root, 'DESIGN.md'),
      THEME.replace('"#ffffff"', 'white')
    );

    // Act
    const {code, out} = await runIn(root, ['design', 'check', '--json']);

    // Assert
    expect(code).toBe(EXIT_NOT_YET);
    expect(JSON.parse(out)).toMatchObject({
      schema: 'lilcaddie.design/1',
      file: 'DESIGN.md',
      pass: false,
      problems: [
        {
          rule: 'design/value',
          line: 4,
          about: {untrusted: true, text: 'colors.surface'},
        },
      ],
      moreProblems: 0,
    });
  });

  it('says where the theme belongs when there is none', async () => {
    // Act
    const {code, err} = await runIn(root, ['design', 'check']);

    // Assert
    expect(code).toBe(EXIT_ERROR);
    expect(err).toContain('There is no DESIGN.md in');
    expect(err).toContain('at the root of its repository');
  });
});
