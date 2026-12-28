import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';

import {
  classesInPixels,
  componentsIn,
  pixelSizesIn,
  stylesInPixels,
} from '@lilcaddie/testing';

const PAGES = new URL('./', import.meta.url);
/** The components both of lilcaddie's pages are built from, with the styles they share. */
const KIT = new URL('../../../ui/src/', import.meta.url);
const BAR = new URL('nav.tsx', KIT);
const STYLES = new URL('styles.css', KIT);
/** The styles that only the dashboard has. */
const OWN_STYLES = new URL('app.css', PAGES);

const nameOf = (file: URL): string => path.posix.basename(file.pathname);

/** The style sheets of the page and of the kit it is built from. */
function styleSheets(): URL[] {
  return [PAGES, KIT].flatMap(folder =>
    fs
      .readdirSync(folder, {recursive: true, encoding: 'utf8'})
      .map(file => file.replaceAll('\\', '/'))
      .filter(file => file.endsWith('.css'))
      .sort()
      .map(file => new URL(file, folder))
  );
}

describe('the size of the text of the page', () => {
  it('is a share of the one the browser is set to, the same in a window of any width', () => {
    // Arrange
    const styles = fs.readFileSync(STYLES, 'utf8').replaceAll(/\s+/g, ' ');

    // Act
    const sizes = [
      ...styles.matchAll(
        /(@media \([^)]*\) \{ )?html \{ font-size: ([^;]+); \}/g
      ),
    ].map(([, media, size]) => [media?.slice(0, -3) ?? 'any window', size]);

    // Assert: the 16 pixels of a browser nobody set.
    expect(sizes).toEqual([['any window', '100%']]);
  });

  it('sets the size of the words and counts in the bar at the bottom too', () => {
    // Arrange
    const bar = fs.readFileSync(BAR, 'utf8');

    // Act
    const sizes = [...bar.matchAll(/\btext-\[([\d.]+)([a-z]+)\]/g)].map(
      ([, size, unit]) => [Number(size), unit]
    );

    // Assert: 11 of the 16 pixels of a browser nobody set.
    expect(sizes).toEqual([
      [0.6875, 'rem'],
      [0.6875, 'rem'],
    ]);
  });

  it('is 13 pixels for a block of code, in a browser nobody set', () => {
    // Arrange
    const styles = fs.readFileSync(OWN_STYLES, 'utf8').replaceAll(/\s+/g, ' ');

    // Act
    const [, size] =
      /@utility code-size \{ font-size: ([^;]+); \}/.exec(styles) ?? [];

    // Assert: 13 of 16 pixels.
    expect(size).toBe('0.8125rem');
  });

  it('is 11 pixels for the name of the library on a drawing, in a browser nobody set', () => {
    // Arrange
    const styles = fs
      .readFileSync(new URL('drawings_e.css', PAGES), 'utf8')
      .replaceAll(/\s+/g, ' ');

    // Act
    const [, size] =
      /\.react-flow__attribution \{ font-size: ([^;]+); \}/.exec(styles) ?? [];

    // Assert: 11 of 16 pixels.
    expect(size).toBe('0.6875rem');
  });

  it('is set in pixels by no style sheet', () => {
    // Arrange
    const sheets = styleSheets();

    // Act
    const inPixels = sheets.flatMap(file =>
      stylesInPixels(fs.readFileSync(file, 'utf8')).map(
        size => `${nameOf(file)}: ${size}`
      )
    );

    // Assert
    expect(sheets.map(nameOf)).toEqual(
      expect.arrayContaining(['app.css', 'drawings_e.css', 'styles.css'])
    );
    expect(inPixels).toEqual([]);
  });

  it.each([
    ['--text-xs: 12px;', ['--text-xs: 12px']],
    ['--text-display-md: 14px;', ['--text-display-md: 14px']],
    ['--spacing: 4px;', ['--spacing: 4px']],
    ['font-size: 12px;', ['font-size: 12px']],
    ['font: 600 12.5px/1 mono;', ['font: 600 12.5px']],
    ['--text-display-md--letter-spacing: -0.72px;', []],
    ['--text-xs: 0.75rem;\n  border: 1px solid;', []],
  ])('is found in pixels where a style sets it so: %s', (sheet, expected) => {
    // Arrange
    const styles = `.page {\n  ${sheet}\n}\n`;

    // Act
    const inPixels = stylesInPixels(styles);

    // Assert
    expect(inPixels).toEqual(expected);
  });

  it.each([
    ['text-[12px]', ['text-[12px]']],
    ['md:text-[.5px]', ['text-[.5px]']],
    ['text-[length:12px]', ['text-[length:12px]']],
    ['text-[calc(12px+1rem)]', ['text-[calc(12px+1rem)]']],
    ['text-[max(12px,1rem)]', ['text-[max(12px,1rem)]']],
    ['[font-size:12px]', ['[font-size:12px]']],
    ['[--text-xs:12px]', ['[--text-xs:12px]']],
    ['[font:12px_mono]', ['[font:12px_mono]']],
    ['text-[color:var(--ink,12px)]', []],
    ['text-[calc(11rem/15)] indent-[12px]', []],
    ['text-[0.8rem] h-[12px]', []],
    ['text-shadow-[0_1px_2px_black]', []],
  ])('is found in pixels where a class sets it so: %s', (classes, expected) => {
    // Arrange
    const component = `<p className="${classes}">Words</p>`;

    // Act
    const inPixels = pixelSizesIn(component);

    // Assert
    expect(inPixels).toEqual(expected);
  });

  it('is set in pixels by no class of any page', () => {
    // Arrange
    const folder = fileURLToPath(PAGES);
    const files = componentsIn(folder);

    // Act
    const inPixels = classesInPixels(folder, files);

    // Assert
    expect(files).toEqual(
      expect.arrayContaining(['app.tsx', 'architecture_page.tsx', 'kit.tsx'])
    );
    expect(inPixels).toEqual([]);
  });
});

describe('the tables of the pages', () => {
  it('each give the name that lets the keyboard reach them where they scroll', () => {
    // Arrange
    const folder = fileURLToPath(PAGES);

    // Act
    const tables = componentsIn(folder).flatMap(file =>
      [
        ...fs
          .readFileSync(path.join(folder, file), 'utf8')
          .matchAll(/<Table\s+([a-z-]+)=/g),
      ].map(([, first]) => first)
    );

    // Assert
    expect(tables).toEqual(Array.from({length: 10}, () => 'label'));
  });
});
