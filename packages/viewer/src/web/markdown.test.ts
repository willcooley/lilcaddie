import {describe, expect, it} from 'vitest';

import {markdownBlocks, markdownSpans} from './markdown.js';

const LONG_LINE_LIMIT_MS = 1_000;

describe('markdownBlocks', () => {
  it('reads headings, paragraphs, rules and quotes', () => {
    expect(
      markdownBlocks(
        '# Spec\r\n\r\nFirst line\nsecond line.\n\n## Problem ##\n---\n> said\n> twice\n'
      )
    ).toEqual([
      {kind: 'heading', level: 1, text: 'Spec'},
      {kind: 'paragraph', text: 'First line second line.'},
      {kind: 'heading', level: 2, text: 'Problem'},
      {kind: 'rule'},
      {kind: 'quote', text: 'said twice'},
    ]);
  });

  it('takes the closing number signs off a heading, and keeps those inside it', () => {
    expect(markdownBlocks('## Issue #12 fixed  ##  \n# ##')).toEqual([
      {kind: 'heading', level: 2, text: 'Issue #12 fixed'},
      {kind: 'heading', level: 1, text: ''},
    ]);
  });

  it('reads a heading with a long gap in it at once', () => {
    const began = performance.now();
    markdownBlocks(`# a${' '.repeat(3_000)}b`);
    expect(performance.now() - began).toBeLessThan(2_000);
  });

  it('keeps a fenced block as written, Markdown inside it included', () => {
    expect(
      markdownBlocks(
        'Before\n```ts\n# not a heading\n  const a = 1;\n```\nAfter'
      )
    ).toEqual([
      {kind: 'paragraph', text: 'Before'},
      {kind: 'code', language: 'ts', code: '# not a heading\n  const a = 1;'},
      {kind: 'paragraph', text: 'After'},
    ]);
  });

  it('keeps a fence that is never closed to the end of the document', () => {
    expect(markdownBlocks('~~~\nleft open')).toEqual([
      {kind: 'code', language: '', code: 'left open'},
    ]);
  });

  it('reads a list with nesting, numbers, tasks and wrapped lines', () => {
    expect(
      markdownBlocks(
        '- AC-1 one\n  wrapped\n  - nested\n\n- [x] done\n- [ ] open\n\n1. first\n2) second\n\nAfter'
      )
    ).toEqual([
      {
        kind: 'list',
        items: [
          {marker: '•', depth: 0, text: 'AC-1 one wrapped'},
          {marker: '•', depth: 1, text: 'nested'},
          {marker: '☑', depth: 0, text: 'done'},
          {marker: '☐', depth: 0, text: 'open'},
          {marker: '1.', depth: 0, text: 'first'},
          {marker: '2)', depth: 0, text: 'second'},
        ],
      },
      {kind: 'paragraph', text: 'After'},
    ]);
  });

  it('reads a table, with or without its outer bars', () => {
    expect(
      markdownBlocks(
        '| Id | What |\n|---|:--|\n| T-1 | a \\| b |\nc | d\n\nEnd'
      )
    ).toEqual([
      {
        kind: 'table',
        head: ['Id', 'What'],
        rows: [
          ['T-1', 'a | b'],
          ['c', 'd'],
        ],
      },
      {kind: 'paragraph', text: 'End'},
    ]);
  });

  it('reads a line with a bar and no rule under it as a paragraph', () => {
    expect(markdownBlocks('a | b')).toEqual([
      {kind: 'paragraph', text: 'a | b'},
    ]);
  });

  it('gives nothing for an empty document', () => {
    expect(markdownBlocks('\n \n')).toEqual([]);
  });

  it.each([
    ['of spaces', `${' '.repeat(60_000)}x`],
    ['of a mark and spaces', `-${' '.repeat(60_000)}x`],
  ])('reads a line %s below one with a bar at once', (_, line) => {
    // Arrange
    const text = `a | b\n${line}`;
    const began = performance.now();

    // Act
    const blocks = markdownBlocks(text);

    // Assert
    expect(performance.now() - began).toBeLessThan(LONG_LINE_LIMIT_MS);
    expect(blocks[0]).toMatchObject({kind: 'paragraph'});
  });

  it.each([
    '---|---',
    '|---|---|',
    '  |  ---  |  :-:  |  ',
    ':--|--:',
    '\t| - | - |\t',
    '---',
  ])('takes %j below a line with a bar for the rule of a table', line => {
    // Arrange
    const text = `a | b\n${line}\nc | d`;

    // Act
    const blocks = markdownBlocks(text);

    // Assert
    expect(blocks).toEqual([
      {kind: 'table', head: ['a', 'b'], rows: [['c', 'd']]},
    ]);
  });

  it.each(['|', '||', '--- x', '|---|x|', '--- ---', ': - : | -'])(
    'takes %j below a line with a bar for no rule of a table',
    line => {
      // Arrange
      const text = `a | b\n${line}`;

      // Act
      const [first] = markdownBlocks(text);

      // Assert
      expect(first?.kind).toBe('paragraph');
    }
  );
});

describe('markdownSpans', () => {
  it.each([
    ['of opening brackets', '['.repeat(60_000)],
    ['of links that are never closed', '[a]('.repeat(35_000)],
  ])('reads a line %s at once, as it is written', (_, line) => {
    // Arrange
    const began = performance.now();

    // Act
    const spans = markdownSpans(line);

    // Assert
    expect(performance.now() - began).toBeLessThan(LONG_LINE_LIMIT_MS);
    expect(spans).toEqual([{kind: 'text', text: line, href: null}]);
  });

  it('begins the text of a link at the last bracket that opens before it', () => {
    // Arrange
    const line = 'see [a[b](https://example.com/g)';

    // Act
    const spans = markdownSpans(line);

    // Assert
    expect(spans).toEqual([
      {kind: 'text', text: 'see [a', href: null},
      {kind: 'link', text: 'b', href: 'https://example.com/g'},
    ]);
  });

  it('makes a link of an address of 2,000 characters', () => {
    // Arrange
    const address = 'https://example.com/'.padEnd(2_000, 'a');

    // Act
    const spans = markdownSpans(`[guide](${address})`);

    // Assert
    expect(spans).toEqual([{kind: 'link', text: 'guide', href: address}]);
  });

  it('leaves a link as it is written where its address is one character longer', () => {
    // Arrange
    const line = `[guide](${'https://example.com/'.padEnd(2_001, 'a')})`;

    // Act
    const spans = markdownSpans(line);

    // Assert
    expect(spans).toEqual([{kind: 'text', text: line, href: null}]);
  });

  it('draws two links, both forms of bold and of italic, and an address that is no web address', () => {
    // Arrange
    const line =
      '[a](https://a.example)[b c](http://b.example/?q=1) __d__ **e** _f_ *g* [h](../h.md) [i]';

    // Act
    const spans = markdownSpans(line);

    // Assert
    expect(spans).toEqual([
      {kind: 'link', text: 'a', href: 'https://a.example'},
      {kind: 'link', text: 'b c', href: 'http://b.example/?q=1'},
      {kind: 'text', text: ' ', href: null},
      {kind: 'strong', text: 'd', href: null},
      {kind: 'text', text: ' ', href: null},
      {kind: 'strong', text: 'e', href: null},
      {kind: 'text', text: ' ', href: null},
      {kind: 'emphasis', text: 'f', href: null},
      {kind: 'text', text: ' ', href: null},
      {kind: 'emphasis', text: 'g', href: null},
      {kind: 'text', text: ' ', href: null},
      {kind: 'text', text: 'h', href: null},
      {kind: 'text', text: ' [i]', href: null},
    ]);
  });

  it('splits code, bold, italic and links from the words around them', () => {
    expect(
      markdownSpans(
        'Run `pnpm verify`, **then** _stop_; see [the guide](https://example.com/g).'
      )
    ).toEqual([
      {kind: 'text', text: 'Run ', href: null},
      {kind: 'code', text: 'pnpm verify', href: null},
      {kind: 'text', text: ', ', href: null},
      {kind: 'strong', text: 'then', href: null},
      {kind: 'text', text: ' ', href: null},
      {kind: 'emphasis', text: 'stop', href: null},
      {kind: 'text', text: '; see ', href: null},
      {kind: 'link', text: 'the guide', href: 'https://example.com/g'},
      {kind: 'text', text: '.', href: null},
    ]);
  });

  it('makes a link only of a web address', () => {
    expect(
      markdownSpans('[run](javascript:alert(1)) [file](../spec.md)').filter(
        span => span.kind === 'link'
      )
    ).toEqual([]);
  });

  it('leaves names with underscores and stars in code alone', () => {
    expect(markdownSpans('would_be_refusals and `a * b * c`')).toEqual([
      {kind: 'text', text: 'would_be_refusals and ', href: null},
      {kind: 'code', text: 'a * b * c', href: null},
    ]);
  });
});
