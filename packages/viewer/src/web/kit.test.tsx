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
    expect(markup.match(/>[^<]+/g)).toEqual(['>Reading the architecture…']);
  });

  it('is the main part of the page, and its one heading', () => {
    // Arrange
    const loading = <Loading text="Reading the architecture…" />;

    // Act
    const markup = renderToStaticMarkup(loading);

    // Assert
    expect(markup.match(/<(?:main|h[1-6])\b/g)).toEqual(['<main', '<h1']);
  });
});
