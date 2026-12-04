import {THEME, THEME_COLORS} from '@lilcaddie/shared/theme';
import {describe, expect, it} from 'vitest';

import {diagramColours} from './diagram.js';

describe('diagramColours', () => {
  it.each(['light', 'dark'] as const)(
    'draws a diagram only in the %s palette’s own colours',
    theme => {
      const palette = THEME[theme];
      const own = new Set(THEME_COLORS.map(name => palette[name]));

      const colours = diagramColours(palette);

      expect(Object.values(colours).filter(colour => !own.has(colour))).toEqual(
        []
      );
      expect(colours).toMatchObject({
        background: palette.panel,
        primaryTextColor: palette.ink,
        lineColor: palette.soft,
      });
    }
  );
});
