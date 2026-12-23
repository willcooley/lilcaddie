import * as fs from 'node:fs';

import {describe, expect, it} from 'vitest';

const PAGES = new URL('./', import.meta.url);
const SHELL = new URL('./app.tsx', import.meta.url);
const STYLES = new URL('./app.css', import.meta.url);

describe('the size of the text of the page', () => {
  it('is a share of the one the browser is set to, smaller in a window of 1,024 pixels or more', () => {
    // Arrange
    const styles = fs.readFileSync(STYLES, 'utf8').replaceAll(/\s+/g, ' ');

    // Act
    const sizes = [
      ...styles.matchAll(
        /(@media \([^)]*\) \{ )?html \{ font-size: ([^;]+); \}/g
      ),
    ].map(([, media, size]) => [media?.slice(0, -3) ?? 'any window', size]);

    // Assert: 16 and 15 of the 16 pixels of a browser nobody set.
    expect(sizes).toEqual([
      ['any window', '100%'],
      ['@media (min-width: 1024px)', '93.75%'],
    ]);
  });

  it('sets the size of the words and counts in the bar at the bottom too', () => {
    // Arrange
    const shell = fs.readFileSync(SHELL, 'utf8');

    // Act
    const sizes = [...shell.matchAll(/\btext-\[([\d.]+)([a-z]+)\]/g)].map(
      ([, size, unit]) => [Number(size), unit]
    );

    // Assert: 11 and 10 of the 16 pixels of a browser nobody set.
    expect(sizes).toEqual([
      [0.6875, 'rem'],
      [0.625, 'rem'],
    ]);
  });

  it('is 13 pixels for a block of code at both sizes, in a browser nobody set', () => {
    // Arrange
    const styles = fs.readFileSync(STYLES, 'utf8').replaceAll(/\s+/g, ' ');

    // Act
    const [, narrow, wide] =
      /@utility code-size \{ font-size: ([^;]+); @media \(min-width: 1024px\) \{ font-size: ([^;]+); \} \}/.exec(
        styles
      ) ?? [];

    // Assert: 13 of 16 pixels, and 13 of 15.
    expect(narrow).toBe('0.8125rem');
    expect(wide).toBe('calc(13rem / 15)');
  });

  it('is set in pixels by no style sheet', () => {
    // Arrange
    const sheets = fs
      .readdirSync(PAGES)
      .filter(file => file.endsWith('.css'))
      .sort();

    // Act
    const inPixels = sheets.flatMap(file =>
      [
        ...fs
          .readFileSync(new URL(file, PAGES), 'utf8')
          .matchAll(/\b(?:font|font-size|--text-[a-z0-9]+):[^;]*?[\d.]+px/g),
      ].map(([size]) => `${file}: ${size}`)
    );

    // Assert
    expect(sheets).toContain('app.css');
    expect(sheets).toContain('drawings_e.css');
    expect(inPixels).toEqual([]);
  });

  it('is set in pixels by no class of any page', () => {
    // Arrange
    const files = fs
      .readdirSync(PAGES, {recursive: true, encoding: 'utf8'})
      .map(file => file.replaceAll('\\', '/'))
      .filter(file => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
      .sort();

    // Act
    const inPixels = files.flatMap(file =>
      [
        ...fs
          .readFileSync(new URL(file, PAGES), 'utf8')
          .matchAll(/\btext-\[(?:length:)?[\d.]+px\]/g),
      ].map(([size]) => `${file}: ${size}`)
    );

    // Assert
    expect(files).toContain('app.tsx');
    expect(files).toContain('ui/button.tsx');
    expect(inPixels).toEqual([]);
  });
});
