import {describe, expect, it} from 'vitest';

import {
  parseGuide,
  readGuide,
  searchGuide,
  subjectWords,
  type GuideCommand,
} from './guide.js';

const GUIDE = `# looprig

A framework.

## Setup

Run \`looprig setup\` in the repository you want to work in.

## Writing loops

A loop is one JSON file.

### Gates

A phase ends only when its gates pass.

\`\`\`sh
# not a heading: it is inside a code block
looprig check
\`\`\`

#### Custom gates

When no built-in gate fits, write one: a file under \`.looprig/gates/\`.

## Empty

## Hooks

Hooks make the harness call looprig. Install them with \`looprig hooks install\`.
`;

const COMMANDS: readonly GuideCommand[] = [
  {
    name: 'hooks install',
    usage: 'looprig hooks install <harness>',
    summary: "Human only. Merge looprig's hooks into a harness's settings.",
  },
  {
    name: 'validate',
    usage: 'looprig validate',
    summary: 'Check every definition without starting or changing anything.',
  },
  {
    name: 'check',
    usage: 'looprig check',
    summary: "Evaluate the current phase's gates without moving the run.",
  },
];

describe('parseGuide', () => {
  it('cuts a document at its headings, each with the headings above it', () => {
    const sections = parseGuide(GUIDE);
    expect(sections.map(section => section.title)).toEqual([
      'looprig',
      'Setup',
      'Writing loops',
      'Gates',
      'Custom gates',
      'Hooks',
    ]);
    expect(
      sections.find(section => section.title === 'Custom gates')?.trail
    ).toEqual(['looprig', 'Writing loops', 'Gates']);
    expect(sections.find(section => section.title === 'Hooks')?.trail).toEqual([
      'looprig',
    ]);
  });

  it('keeps a code block whole, and leaves out a heading with nothing under it', () => {
    const sections = parseGuide(GUIDE);
    expect(sections.find(section => section.title === 'Gates')?.body).toContain(
      '# not a heading'
    );
    expect(sections.some(section => section.title === 'Empty')).toBe(false);
  });
});

describe('subjectWords', () => {
  it('drops the words every question has, and treats the forms of a word as one', () => {
    expect(subjectWords('How do I write custom gates?')).toHaveLength(3);
    expect(subjectWords('gates')).toEqual(subjectWords('gate'));
    expect(subjectWords('installing hooks')).toEqual(
      subjectWords('install hook')
    );
    expect(subjectWords('merged phases')).toEqual(subjectWords('merge phase'));
    expect(subjectWords('What is the looprig?')).toEqual([]);
  });
});

describe('searchGuide', () => {
  const sections = parseGuide(GUIDE);

  it('finds the section a question is about, whatever form its words take', () => {
    expect(
      searchGuide(sections, COMMANDS, 'how do I write a custom gate?')
        .sections[0]?.title
    ).toBe('Custom gates');
    expect(
      searchGuide(sections, COMMANDS, 'setting up a repository').sections[0]
        ?.title
    ).toBe('Setup');
  });

  it('finds the commands that go with a question', () => {
    const answer = searchGuide(sections, COMMANDS, 'how do I install hooks');
    expect(answer.sections[0]?.title).toBe('Hooks');
    expect(answer.commands[0]?.name).toBe('hooks install');
  });

  it('offers nothing for a question the guide does not cover, or one with no subject', () => {
    expect(
      searchGuide(sections, COMMANDS, 'kubernetes ingress certificates')
    ).toEqual({sections: [], commands: []});
    expect(searchGuide(sections, COMMANDS, 'how do I')).toEqual({
      sections: [],
      commands: [],
    });
  });

  it('does not offer a section for sharing one word of several', () => {
    // "gates" alone is in several sections; the rest of the question is not.
    expect(
      searchGuide(sections, COMMANDS, 'gates for kubernetes ingress billing')
        .sections
    ).toEqual([]);
  });
});

describe('the guide looprig ships', () => {
  const text = readGuide();
  const sections = text === null ? [] : parseGuide(text);
  const ask = (question: string): string | undefined =>
    searchGuide(sections, [], question).sections[0]?.title;

  it('is found, and answers the questions a newcomer asks', () => {
    expect(text).not.toBeNull();
    expect(sections.length).toBeGreaterThan(20);
    expect(ask('how do I write a custom gate?')).toBe('Custom gates');
    expect(ask('how do I install the hooks')).toMatch(/Hooks/);
    expect(ask('what environment variables are there')).toBe(
      'Environment variables'
    );
    expect(ask('teach a cheaper model')).toBe('Teaching a cheaper model');
  });

  it('says there is none where there is none', () => {
    expect(readGuide('/')).toBeNull();
  });
});
