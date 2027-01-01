import * as fs from 'node:fs';
import {describe, expect, it} from 'vitest';

import {
  TICKET_KEY_FORM,
  parseLoop,
  parseOrchestrator,
  type Loop,
} from '@lilcaddie/core';
import {lf} from '@lilcaddie/shared';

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
import {SITE_URL, renderSiteDocs} from './site.js';

const topics = DOCS.flatMap(section => section.topics);
const blocks = topics.flatMap(found => found.blocks);

describe('marked text', () => {
  it('splits into plain, code, strong and link spans', () => {
    expect(
      spans(
        'Run `lilcaddie view`, **once**; see [Setup](#setup) or [the site](https://example.com/a).'
      )
    ).toEqual([
      {kind: 'plain', text: 'Run '},
      {kind: 'code', text: 'lilcaddie view'},
      {kind: 'plain', text: ', '},
      {kind: 'strong', text: 'once'},
      {kind: 'plain', text: '; see '},
      {kind: 'link', text: 'Setup', topic: 'setup'},
      {kind: 'plain', text: ' or '},
      {kind: 'link', text: 'the site', href: 'https://example.com/a'},
      {kind: 'plain', text: '.'},
    ]);
    expect(plain('Run `lilcaddie view`, **once**.')).toBe(
      'Run lilcaddie view, once.'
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
  it('has its nine sections, each with a lead and topics', () => {
    expect(DOCS.map(section => section.id)).toEqual([
      'setup',
      'use',
      'standards',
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
      expect(block.label).toBe(`.lilcaddie/loops/${loop.name}.json`);
      loops.set(loop.name, loop);
    }
    expect(loops.size).toBeGreaterThanOrEqual(7);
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
    expect(
      searchDocs(DOCS, 'coverage-above.mjs').flatMap(section =>
        section.topics.map(found => found.id)
      )
    ).toContain('howto-custom-gate');
  });
});

describe('the flows the guide offers', () => {
  const flows = topics.find(found => found.id === 'use-flows');
  const rows = (flows?.blocks ?? []).flatMap(block =>
    block.kind === 'table' ? block.rows : []
  );

  it('lists quick, task and feature before the others (AC-39)', () => {
    expect(rows.slice(0, 3).map(row => row[0])).toEqual([
      '`quick`',
      '`task`',
      '`feature`',
    ]);
  });

  it('says of each of the first two the size of change it is for (AC-39)', () => {
    expect(rows[0]?.[2]).toContain('ten files');
    expect(rows[1]?.[2]).toContain('25 files');
  });

  it('begins a first run with a goal and no flow named (AC-38)', () => {
    const commands = blocks
      .flatMap(block => (block.kind === 'code' ? block.code.split('\n') : []))
      .filter(line => line.startsWith('lilcaddie start '));

    expect(commands[0]).toMatch(/^lilcaddie start --goal "/);
  });
});

describe('what the guide says of a ticket’s key', () => {
  const texts = blocks.flatMap(blockTexts);
  const rows = blocks.flatMap(block =>
    block.kind === 'table' ? block.rows : []
  );
  const COUNTS: Readonly<Record<string, number>> = {
    Two: 2,
    Three: 3,
    Four: 4,
    Five: 5,
    Six: 6,
  };

  it('names `--ticket <key>` in the usage of `start`', () => {
    // Arrange
    const start = '`lilcaddie start ';

    // Act
    const usages = rows
      .map(cells => cells[0] ?? '')
      .filter(cell => cell.startsWith(start) && cell.includes('<loop>'));

    // Assert
    expect(usages).toEqual([
      '`lilcaddie start [<loop>] [--goal <text>] [--ticket <key>] [--force] [--worktree <name>]`',
    ]);
  });

  it('says in the row for `start` what `--ticket` does', () => {
    // Arrange
    const row = rows.find(cells =>
      cells[0]?.startsWith('`lilcaddie start [<loop>]')
    );

    // Act
    const said = row?.[1];

    // Assert
    expect(said).toContain(
      ' `--ticket <key>` records with the run’s start the key of the ticket it is work on, such as `T-12`, and the status shows it under the goal; a key is '
    );
  });

  it('says in the row for `loop_start` what `ticket` does', () => {
    // Arrange
    const row = rows.find(cells => cells[0] === '`loop_start`');

    // Act
    const said = row?.[1];

    // Assert
    expect(said).toContain(
      '; with `ticket`, the run names the ticket it is work on, such as `T-12`; '
    );
  });

  it('says in the row for `start` that a linked checkout reads the ticket, and what happens where it cannot', () => {
    // Arrange
    const row = rows.find(cells =>
      cells[0]?.startsWith('`lilcaddie start [<loop>]')
    );

    // Act
    const said = row?.[1];

    // Assert
    expect(said).toContain(
      ' A linked checkout whose level is not `off` reads the ticket from its Clubhouse server first: its title is the goal where none is given, and its words are kept with the run. Where it cannot be read, a run with a goal starts with a warning, and one without is refused.'
    );
  });

  it('says in the rows for `status` and `loop_status` how the whole ticket is read', () => {
    // Arrange
    const names = ['`lilcaddie status [--ticket]`', '`loop_status`'];

    // Act
    const said = names.map(name => rows.find(cells => cells[0] === name)?.[1]);

    // Assert
    expect(said[0]).toContain(
      '; with `--ticket`, the whole ticket the run was started on, as it was read then'
    );
    expect(said[1]).toContain(
      '; with `ticket`, the whole ticket the run was started on, as it was read then'
    );
  });

  it('counts the things that leave at `results` as many as the list under it holds', () => {
    // Arrange
    const counted = /(\w+) things leave at `results` that you may not expect:$/;
    const at = blocks.findIndex(
      block => block.kind === 'text' && counted.test(block.text)
    );
    const lead = blocks[at];
    const list = blocks[at + 1];

    // Act
    const word =
      lead?.kind === 'text' ? (counted.exec(lead.text)?.[1] ?? '') : '';
    const items = list?.kind === 'list' ? list.items.length : 0;

    // Assert
    expect(COUNTS[word]).toBe(items);
  });

  it('says in the row for `start` what a key looks like, in the sentence the engine holds', () => {
    // Arrange
    const row = blocks
      .flatMap(block => (block.kind === 'table' ? block.rows : []))
      .find(cells => cells[0]?.startsWith('`lilcaddie start [<loop>]'));

    // Act
    const said = row?.[1];

    // Assert
    expect(said).toContain(
      `; a key is ${TICKET_KEY_FORM}, and a text of any other form is refused and nothing is started.`
    );
  });

  it('says in the list of what leaves at `results` whose `ticket` named the key', () => {
    // Arrange
    const start = 'the key of the ticket a run was started with';

    // Act
    const items = texts.filter(text => text.startsWith(start));

    // Assert
    expect(items).toEqual([
      'the key of the ticket a run was started with, such as `T-12`: what `--ticket`, or `ticket` of `loop_start`, named;',
    ]);
  });
});

describe("the web page's guide", () => {
  const page = renderSiteDocs(DOCS);

  it('is the committed site/docs.html', () => {
    const committed = fs.readFileSync(
      new URL('../../../../site/docs.html', import.meta.url),
      'utf8'
    );
    expect(
      lf(committed) === page,
      'site/docs.html is out of date. Run: pnpm --filter @lilcaddie/viewer build && pnpm --filter @lilcaddie/viewer docs:site'
    ).toBe(true);
  });

  it('names its own address, and the sitemap and front page name the same site', () => {
    const site = (name: string): string =>
      lf(
        fs.readFileSync(
          new URL(`../../../../site/${name}`, import.meta.url),
          'utf8'
        )
      );
    const sitemap = site('sitemap.xml');

    expect(page).toContain(
      `<link rel="canonical" href="${SITE_URL}docs.html" />`
    );
    expect(site('index.html')).toContain(
      `<link rel="canonical" href="${SITE_URL}" />`
    );
    expect(sitemap).toContain(`<loc>${SITE_URL}</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_URL}docs.html</loc>`);
    expect(sitemap.match(/<loc>/g)).toHaveLength(2);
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

  it('says what lilcaddie is: the control plane for coding agents', () => {
    expect(page).toContain(
      '<title>Docs – LilCaddie, the control plane for coding agents</title>'
    );
  });
});
