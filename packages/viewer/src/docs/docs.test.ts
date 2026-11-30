import * as fs from 'node:fs';
import {describe, expect, it} from 'vitest';

import {parseLoop, parseOrchestrator, type Loop} from '@looprig/core';
import {lf} from '@looprig/shared';

import {
  DOCS,
  GLOSSARY,
  blockTexts,
  findDoc,
  plain,
  searchDocs,
  spans,
  type DocCode,
} from './index.js';
import {renderSiteDocs} from './site.js';

const topics = DOCS.flatMap(section => section.topics);
const blocks = topics.flatMap(found => found.blocks);

describe('marked text', () => {
  it('splits into plain, code, strong and link spans', () => {
    expect(
      spans(
        'Run `looprig view`, **once**; see [Setup](#setup) or [the site](https://example.com/a).'
      )
    ).toEqual([
      {kind: 'plain', text: 'Run '},
      {kind: 'code', text: 'looprig view'},
      {kind: 'plain', text: ', '},
      {kind: 'strong', text: 'once'},
      {kind: 'plain', text: '; see '},
      {kind: 'link', text: 'Setup', topic: 'setup'},
      {kind: 'plain', text: ' or '},
      {kind: 'link', text: 'the site', href: 'https://example.com/a'},
      {kind: 'plain', text: '.'},
    ]);
    expect(plain('Run `looprig view`, **once**.')).toBe(
      'Run looprig view, once.'
    );
  });

  it('leaves text with no marks as it is', () => {
    expect(spans('Nothing here.')).toEqual([
      {kind: 'plain', text: 'Nothing here.'},
    ]);
    expect(spans('')).toEqual([]);
  });
});

describe('the guide', () => {
  it('has its eight sections, each with a lead and topics', () => {
    expect(DOCS.map(section => section.id)).toEqual([
      'setup',
      'use',
      'terms',
      'commands',
      'howto',
      'examples',
      'security',
      'faq',
    ]);
    for (const section of DOCS) {
      expect(section.lead.length, section.id).toBeGreaterThan(40);
      expect(section.topics.length, section.id).toBeGreaterThanOrEqual(5);
    }
  });

  it('gives every section and topic an address of its own', () => {
    const ids = [...DOCS.map(section => section.id), ...topics.map(t => t.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it('leaves no topic empty, and no table row short or long', () => {
    for (const found of topics) {
      expect(found.blocks.length, found.id).toBeGreaterThan(0);
      for (const block of found.blocks) {
        if (block.kind !== 'table') continue;
        for (const row of block.rows) {
          expect(row.length, `${found.id}: ${row[0]}`).toBe(block.head.length);
        }
      }
    }
  });

  it('links only to topics that exist, and outside only over https', () => {
    for (const found of topics) {
      for (const span of found.blocks.flatMap(blockTexts).flatMap(spans)) {
        if (span.kind !== 'link') continue;
        if ('topic' in span) {
          expect(
            findDoc(DOCS, span.topic),
            `${found.id} → #${span.topic}`
          ).not.toBeNull();
        } else {
          expect(span.href, found.id).toMatch(/^https:\/\//);
        }
      }
    }
  });

  it('writes every JSON example as JSON', () => {
    for (const block of blocks) {
      if (block.kind !== 'code' || block.language !== 'json') continue;
      expect(() => {
        JSON.parse(block.code);
      }, block.code).not.toThrow();
    }
  });

  it('shows only loops and routes the engine accepts', () => {
    const whole = blocks.filter(
      (block): block is DocCode =>
        block.kind === 'code' && block.definition !== null
    );
    const loops = new Map<string, Loop>();
    for (const block of whole) {
      if (block.definition !== 'loop') continue;
      const loop = parseLoop(JSON.parse(block.code), block.label ?? 'a loop');
      // An example is saved under its loop's name.
      expect(block.label).toBe(`.looprig/loops/${loop.name}.json`);
      loops.set(loop.name, loop);
    }
    expect(loops.size).toBeGreaterThanOrEqual(7);
    // The routing example goes to the feature flow, which `setup` installs.
    const bugfix = loops.get('bugfix');
    if (bugfix !== undefined)
      loops.set('feature', {...bugfix, name: 'feature'});
    const routed = whole.filter(block => block.definition === 'orchestrator');
    expect(routed.length).toBeGreaterThan(0);
    for (const block of routed) {
      expect(
        parseOrchestrator(JSON.parse(block.code), loops, 'orchestrator.json')
          .routes.length
      ).toBeGreaterThan(0);
    }
  });

  it('opens with the glossary the viewer shows', () => {
    const first = findDoc(DOCS, 'terms-dashboard')?.topic?.blocks[0];
    expect(first?.kind).toBe('table');
    if (first?.kind !== 'table') return;
    expect(first.rows.map(row => plain(row[0] ?? ''))).toEqual(
      GLOSSARY.map(([term]) => term)
    );
  });

  it('is searched by every word typed, in titles, text and code', () => {
    expect(searchDocs(DOCS, '')).toEqual(DOCS);
    const found = searchDocs(DOCS, 'break-glass invariant');
    expect(found.length).toBeGreaterThan(0);
    expect(
      found.flatMap(section => section.topics).map(found => found.id)
    ).toContain('howto-invariants');
    expect(searchDocs(DOCS, 'kubernetes ingress')).toEqual([]);
    // What is only in a code block is found too.
    expect(
      searchDocs(DOCS, 'coverage-above.mjs').flatMap(section =>
        section.topics.map(found => found.id)
      )
    ).toContain('howto-custom-gate');
  });
});

describe("the web page's guide", () => {
  const page = renderSiteDocs(DOCS);

  it('is the committed site/docs.html', () => {
    const committed = fs.readFileSync(
      new URL('../../../../site/docs.html', import.meta.url),
      'utf8'
    );
    // A checkout on Windows may hold CRLF; what is compared is the text.
    expect(
      lf(committed) === page,
      'site/docs.html is out of date. Run: pnpm --filter @looprig/viewer build && pnpm --filter @looprig/viewer docs:site'
    ).toBe(true);
  });

  it('holds every section and topic, addressed by its id', () => {
    for (const id of [...DOCS.map(s => s.id), ...topics.map(t => t.id)]) {
      expect(page).toContain(`id="${id}"`);
    }
  });

  it('escapes what it is given', () => {
    const made = renderSiteDocs([
      {
        id: 's',
        title: 'A <b> & "c"',
        lead: 'Uses `<run-id>` & more.',
        topics: [
          {
            id: 't',
            title: 'T',
            blocks: [
              {
                kind: 'code',
                language: 'sh',
                code: 'a <b> && c',
                label: null,
                definition: null,
              },
            ],
          },
        ],
      },
    ]);
    expect(made).toContain('<h2>A &lt;b&gt; &amp; &quot;c&quot;</h2>');
    expect(made).toContain('<code>&lt;run-id&gt;</code> &amp; more.');
    expect(made).toContain('a &lt;b&gt; &amp;&amp; c');
  });

  it('says what looprig is: a loop-engineering framework', () => {
    expect(page).toContain(
      '<title>Docs – looprig, a loop-engineering framework</title>'
    );
  });
});
