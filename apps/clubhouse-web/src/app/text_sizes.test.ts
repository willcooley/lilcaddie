import * as path from 'node:path';
import {describe, expect, it} from 'vitest';

import {classesInPixels, componentsIn} from '@lilcaddie/testing';

/** The tests run in the folder of the package. */
const FOLDER = path.resolve('src/app');

describe('the size of the text of the page', () => {
  it('is set in pixels by no class, so that it follows the one the browser is set to', () => {
    // Arrange
    const files = componentsIn(FOLDER);

    // Act
    const inPixels = classesInPixels(FOLDER, files);

    // Assert
    expect(files).toEqual(
      expect.arrayContaining(['app.tsx', 'home_page.tsx', 'page_parts.tsx'])
    );
    expect(inPixels).toEqual([]);
  });
});
