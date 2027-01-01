import * as fs from 'node:fs';
import * as path from 'node:path';
import {describe, expect, it} from 'vitest';

import {classesInPixels, componentsIn} from '@lilcaddie/testing';

/** The tests run in the folder of the package. */
const FOLDER = path.resolve('src');

/** A size of the theme or its line: the name of the step, and how many units of spacing it is. */
const STEP =
  /--text-(\w+)(?:--line-height)?: calc\(var\(--spacing\) \* ([\d.]+)\)/g;

describe('the size of the text of the kit', () => {
  it('is set in pixels by no class, so that it follows the one the browser is set to', () => {
    // Arrange
    const files = componentsIn(FOLDER);

    // Act
    const inPixels = classesInPixels(FOLDER, files);

    // Assert
    expect(files).toEqual(
      expect.arrayContaining(['button.tsx', 'layout.tsx', 'nav.tsx'])
    );
    expect(inPixels).toEqual([]);
  });

  // Running text is `sm`: 16 pixels, on a line of 1.5 times its size.
  it.each([
    ['xs', [13, 20]],
    ['sm', [16, 24]],
    ['md', [18, 27]],
    ['lg', [20, 30]],
    ['xl', [22, 33]],
  ])(
    'has, for "%s", this size and line in a browser nobody set: %j',
    (name, sizeAndLine) => {
      // Arrange
      const theme = fs.readFileSync(path.join(FOLDER, 'theme.css'), 'utf8');

      // Act: a unit of spacing is a quarter of the 16 pixels.
      const given = [...theme.matchAll(STEP)]
        .filter(([, step]) => step === name)
        .map(([, , units]) => Number(units) * 4);

      // Assert
      expect(given).toEqual(sizeAndLine);
    }
  );
});
