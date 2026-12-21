import * as fs from 'node:fs';
import * as path from 'node:path';
import {describe, expect, it} from 'vitest';

/**
 * The threat-model page and the links to it, as the repository's own documents
 * hold them. The page is `docs/THREAT_MODEL.md`. Under its "Known holes"
 * heading every hole is one list entry, whatever its marker, that opens with
 * its status in bold brackets: `**(open)**` or `**(closed)**`.
 */

const PAGE = 'docs/THREAT_MODEL.md';

/** A document of this repository by its path from the root, or null where there is none. */
function readDocument(name: string): string | null {
  const file = new URL(`../../../../${name}`, import.meta.url);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

const linesOf = (text: string | null): string[] => (text ?? '').split(/\r?\n/);

/** The text of every `##` heading of a document. */
function headingsOf(text: string | null): string[] {
  return linesOf(text).flatMap(line => {
    const heading = /^## (.+?)\s*$/.exec(line);
    return heading?.[1] === undefined ? [] : [heading[1]];
  });
}

/** The lines under one `##` heading, up to the next `##` heading; none where the heading is absent. */
function sectionOf(text: string | null, heading: string): string[] {
  const lines = linesOf(text);
  const start = lines.findIndex(line => line.trimEnd() === `## ${heading}`);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => line.startsWith('## '));
  return end === -1 ? rest : rest.slice(0, end);
}

/** The files the markdown links of some text point at, as paths from the repository's root. */
function linkedFrom(document: string, text: readonly string[]): string[] {
  return [...text.join('\n').matchAll(/\]\(([^)\s]+)\)/g)].flatMap(match => {
    const target = (match[1] ?? '').replace(/#.*$/, '');
    if (target === '' || /^[a-z][a-z0-9+.-]*:/i.test(target)) return [];
    return [path.posix.join(path.posix.dirname(document), target)];
  });
}

/** The list entries directly under "Known holes": each line that starts with `- `. */
function knownHoles(text: string | null): string[] {
  return sectionOf(text, 'Known holes').filter(line => line.startsWith('- '));
}

/** A line that starts a list entry, whatever its marker (`-`, `*`, `+`, `1.`, `1)`) and however far it is indented; group 1 is the entry's text. */
const LIST_ENTRY = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;

/**
 * Every entry under "Known holes", whatever its list marker: the text after
 * the marker, with the lines that continue it joined by one space. An entry
 * ends at the next entry or at a blank line.
 */
function holeEntries(text: string | null): string[] {
  const entries: string[] = [];
  let open = false;
  for (const line of sectionOf(text, 'Known holes')) {
    const started = LIST_ENTRY.exec(line);
    if (started !== null) {
      entries.push((started[1] ?? '').trim());
      open = true;
    } else if (line.trim() === '') {
      open = false;
    } else if (open) {
      entries.push(`${entries.pop() ?? ''} ${line.trim()}`);
    }
  }
  return entries;
}

/** The status an entry opens with: `**(open)**` or `**(closed)**` straight after its marker; null where it opens with anything else. */
function statusOf(entry: string): 'open' | 'closed' | null {
  const status = /^\*\*\((open|closed)\)\*\*\s/.exec(entry)?.[1];
  return status === 'open' || status === 'closed' ? status : null;
}

/**
 * The lines under a heading of any level, up to the next heading of the same
 * level or a higher one; none where no heading starts with `title`.
 */
function sectionStartingWith(text: string | null, title: string): string[] {
  const lines = linesOf(text);
  const start = lines.findIndex(line => {
    const heading = /^(#{1,6}) (.+?)\s*$/.exec(line);
    return heading?.[2]?.startsWith(title) === true;
  });
  if (start === -1) return [];
  const level = /^(#+)/.exec(lines[start] ?? '')?.[1]?.length ?? 1;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => {
    const heading = /^(#{1,6}) /.exec(line);
    return heading?.[1] !== undefined && heading[1].length <= level;
  });
  return end === -1 ? rest : rest.slice(0, end);
}

/** A heading's anchor as GitHub makes it: lower case, marks and punctuation dropped, each space a hyphen. */
function slugOf(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

/** The anchors of every heading of a document, outside fenced code, a repeated one numbered as GitHub numbers it. */
function anchorsOf(text: string | null): string[] {
  const seen = new Map<string, number>();
  const anchors: string[] = [];
  let fenced = false;
  for (const line of linesOf(text)) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const heading = /^#{1,6} (.+?)\s*#*\s*$/.exec(line)?.[1];
    if (heading === undefined) continue;
    const slug = slugOf(heading);
    const times = seen.get(slug) ?? 0;
    seen.set(slug, times + 1);
    anchors.push(times === 0 ? slug : `${slug}-${times}`);
  }
  return anchors;
}

interface AnchoredLink {
  /** The linked document, as a path from the repository's root. */
  readonly file: string;
  readonly anchor: string;
}

/** The links of some text that name both a document of this repository and an anchor in it. */
function anchoredLinks(document: string, text: string | null): AnchoredLink[] {
  return [...(text ?? '').matchAll(/\]\(([^)\s]+)\)/g)].flatMap(match => {
    const target = match[1] ?? '';
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return [];
    const hash = target.indexOf('#');
    if (hash <= 0) return [];
    return [
      {
        file: path.posix.join(
          path.posix.dirname(document),
          target.slice(0, hash)
        ),
        anchor: target.slice(hash + 1),
      },
    ];
  });
}

/** The documents that link to the threat-model page. */
const LINKING_DOCUMENTS = [
  'SECURITY.md',
  'docs/GUIDE.md',
  'docs/ARCHITECTURE.md',
  'docs/README.md',
] as const;

/**
 * Holes the page must name, each by a phrase its entry holds, with the status
 * the entry must give. The forward `goto` hole is closed, since a loop can no
 * longer send a run forward on failure; a run with missing or unreadable pins,
 * the trust file anyone running as you can write, and the kept viewer key are
 * open.
 */
const NAMED_HOLES: ReadonlyArray<{
  readonly hole: string;
  readonly phrase: RegExp;
  readonly status: 'open' | 'closed';
}> = [
  {hole: 'a forward goto', phrase: /\bgoto\b/i, status: 'closed'},
  {hole: 'missing or unreadable pins', phrase: /\bpins\b/i, status: 'open'},
  {hole: 'the trust file', phrase: /\btrust file\b/i, status: 'open'},
  {
    hole: 'the kept viewer key',
    phrase: /\bviewer(?:['’]s)? key\b/i,
    status: 'open',
  },
];

describe('the threat-model page', () => {
  it('has the headings "What a passed run guarantees", "What is trusted" and "Known holes"', () => {
    // Arrange
    const page = readDocument(PAGE);

    // Act
    const headings = headingsOf(page);

    // Assert
    expect(headings).toEqual(
      expect.arrayContaining([
        'What a passed run guarantees',
        'What is trusted',
        'Known holes',
      ])
    );
  });

  it('lists at least one entry under "Known holes"', () => {
    // Arrange
    const page = readDocument(PAGE);

    // Act
    const holes = knownHoles(page);

    // Assert
    expect(holes.length).toBeGreaterThanOrEqual(1);
  });

  it('gives every entry under "Known holes" a status of "open" or "closed"', () => {
    // Arrange
    const page = readDocument(PAGE);

    // Act
    const without = knownHoles(page).filter(
      hole => !/\((?:open|closed)\)/.test(hole)
    );

    // Assert
    expect(page).not.toBeNull();
    expect(without).toEqual([]);
  });

  it('opens every entry under "Known holes", whatever its list marker, with its status: **(open)** or **(closed)**', () => {
    // Arrange
    const page = readDocument(PAGE);

    // Act
    const entries = holeEntries(page);

    // Assert
    expect(entries.length).toBeGreaterThanOrEqual(1);
    expect(entries.filter(entry => statusOf(entry) === null)).toEqual([]);
  });

  it('collects an entry under "Known holes" whatever its list marker, and finds no status that does not open its entry', () => {
    // Arrange
    const sample = [
      '## Known holes',
      '',
      '- **(open)** A dash.',
      '* **(closed)** A star,',
      '  over two lines.',
      '1. A number. (open question)',
      '   + **(open)** Indented.',
      '',
      '## After',
      '- Not a hole.',
    ].join('\n');

    // Act
    const statuses = holeEntries(sample).map(entry => [entry, statusOf(entry)]);

    // Assert
    expect(statuses).toEqual([
      ['**(open)** A dash.', 'open'],
      ['**(closed)** A star, over two lines.', 'closed'],
      ['A number. (open question)', null],
      ['**(open)** Indented.', 'open'],
    ]);
  });

  for (const {hole, phrase, status} of NAMED_HOLES) {
    it(`marks the hole of ${hole} "${status}"`, () => {
      // Arrange
      const page = readDocument(PAGE);

      // Act
      const named = holeEntries(page).filter(entry => phrase.test(entry));

      // Assert
      expect(named.length).toBeGreaterThanOrEqual(1);
      expect(named.map(statusOf)).toEqual(named.map(() => status));
    });
  }

  it('links only to headings that exist where it links to an anchor in another document of this repository', () => {
    // Arrange
    const page = readDocument(PAGE);

    // Act
    const broken = anchoredLinks(PAGE, page).filter(
      ({file, anchor}) => !anchorsOf(readDocument(file)).includes(anchor)
    );

    // Assert
    expect(anchoredLinks(PAGE, page).length).toBeGreaterThanOrEqual(1);
    expect(broken).toEqual([]);
  });
});

describe('a heading’s anchor', () => {
  it('is made as GitHub makes it: lower case, punctuation dropped, spaces as hyphens, a repeat numbered', () => {
    // Arrange
    const text = [
      '# What lilcaddie defends, and what it does not',
      '### Measures against passing a gate without the work — BUILT',
      '## `lilcaddie residue`',
      '```',
      '# not a heading',
      '```',
      '## Notes',
      '## Notes',
    ].join('\n');

    // Act
    const anchors = anchorsOf(text);

    // Assert
    expect(anchors).toEqual([
      'what-lilcaddie-defends-and-what-it-does-not',
      'measures-against-passing-a-gate-without-the-work--built',
      'lilcaddie-residue',
      'notes',
      'notes-1',
    ]);
  });
});

describe('a link to the threat-model page', () => {
  it('is in the security policy', () => {
    // Arrange
    const policy = readDocument('SECURITY.md');

    // Act
    const linked = linkedFrom('SECURITY.md', linesOf(policy));

    // Assert
    expect(linked).toContain(PAGE);
  });

  it('is in the guide’s "Security at a glance" section', () => {
    // Arrange
    const guide = readDocument('docs/GUIDE.md');

    // Act
    const linked = linkedFrom(
      'docs/GUIDE.md',
      sectionOf(guide, 'Security at a glance')
    );

    // Assert
    expect(linked).toContain(PAGE);
  });

  it('is in the architecture document', () => {
    // Arrange
    const architecture = readDocument('docs/ARCHITECTURE.md');

    // Act
    const linked = linkedFrom('docs/ARCHITECTURE.md', linesOf(architecture));

    // Assert
    expect(linked).toContain(PAGE);
  });

  it('is in the index of documents', () => {
    // Arrange
    const index = readDocument('docs/README.md');

    // Act
    const linked = linkedFrom('docs/README.md', linesOf(index));

    // Assert
    expect(linked).toContain(PAGE);
  });

  it('is in the security policy’s section "What lilcaddie defends, and what it does not"', () => {
    // Arrange
    const policy = readDocument('SECURITY.md');

    // Act
    const linked = linkedFrom(
      'SECURITY.md',
      sectionStartingWith(
        policy,
        'What lilcaddie defends, and what it does not'
      )
    );

    // Assert
    expect(linked).toContain(PAGE);
  });

  it('is in the architecture document’s section "Measures against passing a gate without the work"', () => {
    // Arrange
    const architecture = readDocument('docs/ARCHITECTURE.md');

    // Act
    const linked = linkedFrom(
      'docs/ARCHITECTURE.md',
      sectionStartingWith(
        architecture,
        'Measures against passing a gate without the work'
      )
    );

    // Assert
    expect(linked).toContain(PAGE);
  });

  it('names only an anchor that is a heading of the threat-model page', () => {
    // Arrange
    const anchors = anchorsOf(readDocument(PAGE));

    // Act
    const broken = LINKING_DOCUMENTS.flatMap(document =>
      anchoredLinks(document, readDocument(document))
        .filter(link => link.file === PAGE && !anchors.includes(link.anchor))
        .map(link => `${document} → #${link.anchor}`)
    );

    // Assert
    expect(anchors).toEqual(
      expect.arrayContaining([
        'what-a-passed-run-guarantees',
        'what-is-trusted',
        'known-holes',
      ])
    );
    expect(broken).toEqual([]);
  });
});
