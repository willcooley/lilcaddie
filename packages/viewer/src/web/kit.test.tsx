import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';

import {Loading} from './kit.js';

describe('what stands where a page will be', () => {
  it('is a status, so that a screen reader says what is being read', () => {
    // Arrange
    const loading = <Loading text="Reading the architecture…" />;

    // Act
    const markup = renderToStaticMarkup(loading);

    // Assert
    expect(markup.match(/role="[^"]*"/g)).toEqual(['role="status"']);
    expect(markup.replaceAll(/<[^>]*>/g, '')).toBe('Reading the architecture…');
  });
});
