import * as fs from 'node:fs';
import * as path from 'node:path';

import {describe, expect, it} from 'vitest';

/** The tests run in the folder of the package. */
const FOLDER = path.resolve('src/app');

describe('the size of the text of the page', () => {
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
          .readFileSync(path.join(FOLDER, file), 'utf8')
          .matchAll(/\btext-\[(?:length:)?[\d.]+px\]/g),
      ].map(([size]) => `${file}: ${size}`)
    );

    // Assert
    expect(files).toEqual(
      expect.arrayContaining(['app.tsx', 'home_page.tsx', 'page_parts.tsx'])
    );
    expect(inPixels).toEqual([]);
  });
});
