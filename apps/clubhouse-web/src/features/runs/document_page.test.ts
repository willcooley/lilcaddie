import axe from 'axe-core';
import {afterEach, describe, expect, it} from 'vitest';

import {openPage, type OpenPage} from '../../testing/page.js';
import {textOf, textsOf} from '../../testing/page_parts.js';

const NOT_FOUND = {status: 404, statusText: 'Not Found'};
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};
const FILE = 'docs/features/csv export/spec & plan.md';
const ADDRESS =
  '/checkouts/c1/runs/r_1/documents?file=docs%2Ffeatures%2Fcsv+export%2Fspec+%26+plan.md';
const TEXT =
  '/api/checkouts/c1/runs/r_1/documents/text?file=docs%2Ffeatures%2Fcsv+export%2Fspec+%26+plan.md';

const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};

let open: OpenPage;

afterEach(() => {
  open.server.verify();
});

function page(): HTMLElement {
  const found = open.root.querySelector('main');
  if (found === null) throw new Error('No page is shown.');
  return found;
}

async function visit(address = ADDRESS): Promise<void> {
  open = await openPage(address, {session: READER});
}

const wayBack = (): Array<[string, string | null]> =>
  [...page().querySelectorAll('nav[aria-label="Way back"] a')].map(link => [
    textOf(link),
    link.getAttribute('href'),
  ]);

const BACK_TO_THE_RUN = [
  ['Runs', '/runs'],
  ['Run r_1', '/checkouts/c1/runs/r_1'],
];

describe('the page of one document', () => {
  it('has the file’s name as its heading and its text as it was written, nothing in it being markup', async () => {
    // Arrange
    const text =
      '# Spec\n\n<script>window.ran = true</script>\n<img src=x onerror="window.ran = true">\n  - [one](https://example.com)\n';
    await visit();

    // Act
    await open.answer(TEXT, {file: FILE, text});

    // Assert
    const shown = page().querySelector('blockquote');
    expect(textsOf(page(), 'h1')).toEqual([FILE]);
    expect(shown?.textContent).toBe(text);
    expect(shown?.querySelectorAll('*')).toHaveLength(0);
    expect(page().querySelectorAll('script, img, iframe')).toHaveLength(0);
    expect('ran' in window).toBe(false);
  });

  it('leads the way back to its run', async () => {
    // Arrange
    await visit();

    // Act
    await open.answer(TEXT, {file: FILE, text: '# Spec'});

    // Assert
    expect(wayBack()).toEqual(BACK_TO_THE_RUN);
  });

  it('says that a document without a word in it is empty', async () => {
    // Arrange
    await visit();

    // Act
    await open.answer(TEXT, {file: FILE, text: ''});

    // Assert
    expect(textOf(page())).toContain('This document is empty.');
    expect(page().querySelector('blockquote')).toBeNull();
  });

  it('says, to whoever listens, that the server holds no such document, with the way back to the run', async () => {
    // Arrange
    await visit();

    // Act
    await open.answer(TEXT, null, NOT_FOUND);

    // Assert
    expect(textsOf(page(), '[role=alert]')).toEqual([
      'The server holds no such document of this run.',
    ]);
    expect(textsOf(page(), 'button')).toEqual([]);
    expect(wayBack()).toEqual(BACK_TO_THE_RUN);
  });

  it('says the same, asking nothing, where its address names no file', async () => {
    // Arrange
    const address = '/checkouts/c1/runs/r_1/documents';

    // Act
    await visit(address);

    // Assert
    expect(textsOf(page(), 'h1')).toEqual(['Document']);
    expect(textsOf(page(), '[role=alert]')).toEqual([
      'The server holds no such document of this run.',
    ]);
    expect(wayBack()).toEqual(BACK_TO_THE_RUN);
  });

  it('offers to try again where the server failed', async () => {
    // Arrange
    await visit();

    // Act
    await open.answer(TEXT, null, SERVER_FAILED);

    // Assert
    expect(textsOf(page(), '[role=alert]')).toHaveLength(1);
    expect(textsOf(page(), 'button')).toEqual(['Try again']);
  });

  it('names itself and its run in the window’s title', async () => {
    // Arrange
    await visit();

    // Act
    await open.answer(TEXT, {file: FILE, text: '# Spec'});

    // Assert
    expect(document.title).toBe('Document of run r_1 – Clubhouse');
  });

  it('breaks no rule of accessibility', async () => {
    // Arrange
    await visit();
    await open.answer(TEXT, {file: FILE, text: '# Spec\n\ntext'});

    // Act
    const report = await axe.run(page(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
  });
});
