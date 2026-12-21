import * as fs from 'node:fs';
import {describe, expect, it} from 'vitest';

import {bundledLibrary, exampleBindings, libraryMarkdown} from './library.js';

const library = bundledLibrary().library;

describe('the library page', () => {
  it('is the committed docs/standards/library.md', () => {
    // Arrange
    const committed = fs.readFileSync(
      new URL('../../../../docs/standards/library.md', import.meta.url),
      'utf8'
    );

    // Act
    const rendered = libraryMarkdown(library, exampleBindings());

    // Assert
    expect(
      committed.replaceAll('\r\n', '\n'),
      'docs/standards/library.md is out of date. Run: pnpm --filter @lilcaddie/core build && pnpm --filter @lilcaddie/core standards:page'
    ).toBe(rendered);
  });

  it('says when each pattern applies, by the signals it goes by', () => {
    // Act
    const markdown = libraryMarkdown(library);

    // Assert
    expect(markdown).toContain(
      '**Applies** to every project with a front end, scale medium or large.'
    );
    expect(markdown).toContain(
      '**Applies** only when a specification tags `pattern:api-gateway`, and the project has services at least 3.'
    );
  });

  it('names the example bindings that define each concept, and says where there is none', () => {
    // Act
    const markdown = libraryMarkdown(library, exampleBindings());

    // Assert
    expect(markdown).toContain('| Concept | Means | Example bindings |');
    expect(markdown).toMatch(
      /\| `state-store` \| [^|]+ \| angular, ionic, react, vue \|/
    );
    expect(markdown).toMatch(/\| `auth-at-edge` \| [^|]+ \| none yet \|/);
  });

  it('leaves the bindings column out when it is given none', () => {
    // Act
    const markdown = libraryMarkdown(library);

    // Assert
    expect(markdown).toContain('| Concept | Means |\n| --- | --- |');
    expect(markdown).not.toContain('Example bindings');
  });
});

describe('the example bindings', () => {
  it('include one for a front end, which defines the state store and the interface component', () => {
    // Act
    const react = exampleBindings()['react'];

    // Assert
    expect(react?.concepts['state-store']).toBeDefined();
    expect(react?.concepts['ui-component']).toBeDefined();
  });
});
