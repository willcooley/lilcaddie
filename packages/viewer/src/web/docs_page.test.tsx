import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';

import {DocsPage} from './docs_page.js';

describe('the guide', () => {
  it('has its heading inside its one main part, so that the page has no second banner', () => {
    // Arrange
    const guide = <DocsPage section={null} topic={null} go={() => undefined} />;

    // Act
    const markup = renderToStaticMarkup(guide);

    // Assert
    expect(markup.match(/<\/?(?:main|header)\b/g)).toEqual([
      '<main',
      '<header',
      '</header',
      '</main',
    ]);
  });
});
