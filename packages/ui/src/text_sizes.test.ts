import * as fs from 'node:fs';

import {describe, expect, it} from 'vitest';

const FOLDER = new URL('./', import.meta.url);

describe('the size of the text of the kit', () => {
  it('is set in pixels by no class, so that it follows the one the browser is set to', () => {
    // Arrange
    const files = fs
      .readdirSync(FOLDER, {recursive: true, encoding: 'utf8'})
      .map(file => file.replaceAll('\\', '/'))
      .filter(file => file.endsWith('.tsx') && !file.endsWith('.test.tsx'));

    // Act
    const inPixels = files.flatMap(file =>
      [
        ...fs
          .readFileSync(new URL(file, FOLDER), 'utf8')
          .matchAll(/\btext-\[(?:length:)?[\d.]+px\]/g),
      ].map(([size]) => `${file}: ${size}`)
    );

    // Assert
    expect(files).toEqual(
      expect.arrayContaining(['button.tsx', 'layout.tsx', 'nav.tsx'])
    );
    expect(inPixels).toEqual([]);
  });
});
