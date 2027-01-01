import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {buildDesign} from './build.js';
import {THEME_HEADER} from './css.js';

const THEME = `---
colors:
  primary: "#1a4b8c"
  surface: "#ffffff"
  on-surface: "#1c1b1f"
typography:
  body-md:
    fontSize: 16px
---
`;
const SETTINGS = {file: 'src/styles/theme.css', format: 'css'} as const;

let root = '';
let target = '';

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-design-build-'));
  target = path.join(root, SETTINGS.file);
  fs.writeFileSync(path.join(root, 'DESIGN.md'), THEME);
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

function put(text: string): void {
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target, text);
}

describe('building the theme file', () => {
  it('writes it, its folder too, and leaves nothing else behind', () => {
    // Act
    const build = buildDesign(root, SETTINGS);

    // Assert
    expect(build.state).toBe('written');
    expect(fs.readFileSync(target, 'utf8')).toContain(
      '--color-primary: #1a4b8c;'
    );
    expect(fs.readdirSync(path.dirname(target))).toEqual(['theme.css']);
  });

  it('writes nothing where the file is built already, with Windows line ends too', () => {
    // Arrange
    buildDesign(root, SETTINGS);
    const asWindows = fs.readFileSync(target, 'utf8').replaceAll('\n', '\r\n');
    put(asWindows);

    // Act
    const build = buildDesign(root, SETTINGS);

    // Assert
    expect(build.state).toBe('unchanged');
    expect(fs.readFileSync(target, 'utf8')).toBe(asWindows);
  });

  it('puts right a file of its own that somebody edited', () => {
    // Arrange
    put(`${THEME_HEADER}\n\n:root {\n  --color-primary: red;\n}\n`);

    // Act
    const build = buildDesign(root, SETTINGS);

    // Assert
    expect(build.state).toBe('written');
    expect(fs.readFileSync(target, 'utf8')).not.toContain('red');
  });

  it('leaves a file alone that a person wrote', () => {
    // Arrange
    put('body { margin: 0; }\n');

    // Act and assert
    expect(() => buildDesign(root, SETTINGS)).toThrow(
      /was not written by lilcaddie/
    );
    expect(fs.readFileSync(target, 'utf8')).toBe('body { margin: 0; }\n');
  });

  it('writes nothing from a theme with a problem, and keeps the file there is', () => {
    // Arrange
    buildDesign(root, SETTINGS);
    const before = fs.readFileSync(target, 'utf8');
    fs.writeFileSync(
      path.join(root, 'DESIGN.md'),
      THEME.replace('"#1c1b1f"', '"#dddddd"')
    );

    // Act
    const build = buildDesign(root, SETTINGS);

    // Assert
    expect(build.state).toBe('refused');
    expect(build.check.problems[0]?.rule).toBe('design/contrast');
    expect(fs.readFileSync(target, 'utf8')).toBe(before);
  });

  it('does not write through a link that leads out of the repository', () => {
    // Arrange
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-away-'));
    try {
      fs.symlinkSync(outside, path.join(root, 'src'), 'junction');

      // Act and assert
      expect(() => buildDesign(root, SETTINGS)).toThrow(/leads outside/);
      expect(fs.readdirSync(outside)).toEqual([]);
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it('says so where a folder has the name of the file', () => {
    // Arrange
    fs.mkdirSync(target, {recursive: true});

    // Act and assert
    expect(() => buildDesign(root, SETTINGS)).toThrow(/could not be read/);
  });
});
