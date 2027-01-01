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

describe('lilcaddie design build', () => {
  const settle = (design: unknown): void => {
    fs.mkdirSync(path.join(root, '.lilcaddie'), {recursive: true});
    fs.writeFileSync(
      path.join(root, '.lilcaddie', 'config.json'),
      JSON.stringify({design})
    );
  };

  it('writes the file the settings name, and says when it is built already', async () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'DESIGN.md'), THEME);
    settle({file: 'src/theme.css', format: 'tailwind'});

    // Act
    const first = await runIn(root, ['design', 'build']);
    const second = await runIn(root, ['design', 'build', '--json']);

    // Assert
    expect(first).toMatchObject({
      code: EXIT_OK,
      out: 'Wrote src/theme.css from DESIGN.md.',
    });
    expect(
      fs.readFileSync(path.join(root, 'src', 'theme.css'), 'utf8')
    ).toContain('@theme static {');
    expect(JSON.parse(second.out)).toMatchObject({
      schema: 'lilcaddie.design-build/1',
      file: 'src/theme.css',
      format: 'tailwind',
      state: 'unchanged',
      pass: true,
    });
  });

  it('writes nothing from a theme with a problem, says the problem, and ends with 2', async () => {
    // Arrange
    fs.writeFileSync(
      path.join(root, 'DESIGN.md'),
      THEME.replace('"#1c1b1f"', '"#dddddd"')
    );
    settle({file: 'theme.css'});

    // Act
    const {code, out} = await runIn(root, ['design', 'build']);

    // Assert
    expect(code).toBe(EXIT_NOT_YET);
    expect(out).toContain('design/contrast');
    expect(out).toContain('theme.css was not written.');
    expect(fs.existsSync(path.join(root, 'theme.css'))).toBe(false);
  });

  it('shows the setting to add where there is none', async () => {
    // Arrange
    fs.mkdirSync(path.join(root, '.lilcaddie'));

    // Act
    const {code, err} = await runIn(root, ['design', 'build']);

    // Assert
    expect(code).toBe(EXIT_ERROR);
    expect(err).toContain('"design": {"file": "src/theme.css"');
  });

  it.each(['../theme.css', '/theme.css', 'src/theme.ts', 'src/.css'])(
    'refuses to be told to write %s',
    async file => {
      // Arrange
      fs.writeFileSync(path.join(root, 'DESIGN.md'), THEME);
      settle({file});

      // Act
      const {code, err} = await runIn(root, ['design', 'build']);

      // Assert
      expect(code).toBe(EXIT_ERROR);
      expect(err).toContain('Name a .css file inside the repository');
    }
  );

  it('has the check refuse what Tailwind has another use for, before a build is tried', async () => {
    // Arrange
    fs.writeFileSync(
      path.join(root, 'DESIGN.md'),
      THEME.replace('typography:', 'spacing:\n  full: 8px\ntypography:')
    );
    settle({file: 'theme.css', format: 'tailwind'});

    // Act
    const {code, out} = await runIn(root, ['design', 'check']);

    // Assert
    expect(code).toBe(EXIT_NOT_YET);
    expect(out).toContain('design/tailwind');
  });
});
