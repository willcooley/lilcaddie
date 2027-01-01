import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  MAX_DESIGN_FINDINGS,
  checkDesign,
  checkDesignFile,
  checkProjectDesign,
} from './check.js';

/** The least theme that passes; `extra` is more YAML, at the top level. */
function theme(extra = '', colours = ''): string {
  return `---
name: Harbour
colors:
  primary: "#1a4b8c"
  surface: "#ffffff"
  on-surface: "#1c1b1f"
${colours}typography:
  body-md:
    fontFamily: Inter, sans-serif
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  title:
    fontFamily: Inter
    fontSize: 24px
${extra}---

## Overview

Calm.
`;
}

const DUAL = `---
colors:
  light:
    primary: "#1a4b8c"
    on-primary: "#ffffff"
    surface: "#ffffff"
    on-surface: "#1c1b1f"
  dark:
    primary: "#a8c7fa"
    on-primary: "#062e6f"
    surface: "#1c1b1f"
    on-surface: "#e6e1e5"
typography:
  body-md:
    fontFamily: Inter
    fontSize: 16px
components:
  button:
    backgroundColor: "{colors.light.primary}"
    textColor: "{colors.light.on-primary}"
---
`;

/** Each problem as `rule about`, which is what a test is about; the wording is asked for only where it matters. */
function problems(text: string): readonly string[] {
  return checkDesign(text).problems.map(one =>
    `${one.rule} ${one.about}`.trim()
  );
}

function notes(text: string): readonly string[] {
  return checkDesign(text).notes.map(one => `${one.rule} ${one.about}`.trim());
}

describe('a theme in order', () => {
  it('passes with nothing to say', () => {
    // Act
    const check = checkDesign(theme());

    // Assert
    expect(check).toMatchObject({pass: true, problems: [], notes: []});
  });

  it('passes in light and dark, a component named in light read in dark too', () => {
    // Act
    const check = checkDesign(DUAL);

    // Assert
    expect(check.problems).toEqual([]);
    const button = check.design?.components.get('button');
    expect(button?.background?.light.written).toBe('#1a4b8c');
    expect(button?.background?.dark.written).toBe('#a8c7fa');
  });

  it('may keep its tokens in fenced blocks, and in front matter as well', () => {
    // Arrange
    const text = `${theme()}
## Shapes

\`\`\`yaml
rounded:
  md: 8px
\`\`\`
`;

    // Act
    const check = checkDesign(text);

    // Assert
    expect(check.pass).toBe(true);
    expect(check.design?.rounded.get('md')?.value).toBe('8px');
  });

  it('is read the same with a byte order mark and Windows line ends', () => {
    // Act
    const check = checkDesign(`\uFEFF${theme().replaceAll('\n', '\r\n')}`);

    // Assert
    expect(check.pass).toBe(true);
  });

  it('follows references through one another, whichever is written first', () => {
    // Arrange
    const text = theme(
      '',
      '  link: "{colors.brand}"\n  brand: "{colors.primary}"\n'
    );

    // Act
    const check = checkDesign(text);

    // Assert
    expect(check.design?.colours.get('link')?.shades.light.written).toBe(
      '#1a4b8c'
    );
  });

  it('lets spacing hold a count, as of columns', () => {
    // Act
    const check = checkDesign(theme('spacing:\n  columns: 12\n  md: 1rem\n'));

    // Assert
    expect(check.pass).toBe(true);
  });
});

describe('what cannot be read', () => {
  it.each([
    ['broken YAML', '---\ncolors: [\n---\n'],
    ['no tokens', '# A theme\n\nWarm and round.\n'],
    ['front matter that never ends', '---\ncolors:\n  primary: "#fff"\n'],
    ['a block that never ends', '```yaml\ncolors:\n  primary: "#fff"\n'],
    ['a block other tools would miss', '```yml\ncolors:\n  a: "#fff"\n```\n'],
    ['a block that is only text', '```yaml\nhello\n```\n'],
    ['two documents in one block', '```yaml\na: 1\n---\nb: 2\n```\n'],
    ['nesting past all use', `---\na: ${'['.repeat(100_000)}\n---\n`],
  ])('refuses %s', (_, text) => {
    // Act
    const found = problems(text);

    // Assert
    expect(found).toContain('design/unreadable');
  });

  it('gives the line of the file, not of the block', () => {
    // Arrange
    const text = `${theme()}\n\`\`\`yaml\nrounded:\n  md: 8\n\`\`\`\n`;

    // Act
    const [problem] = checkDesign(text).problems;

    // Assert
    expect(problem?.line).toBe(text.split('\n').indexOf('  md: 8') + 1);
  });

  it('counts what it does not list', () => {
    // Arrange
    const colours = Array.from(
      {length: MAX_DESIGN_FINDINGS + 5},
      (_, index) => `  c${index}: nope\n`
    ).join('');

    // Act
    const check = checkDesign(theme('', colours));

    // Assert
    expect(check.problems).toHaveLength(MAX_DESIGN_FINDINGS);
    expect(check.moreProblems).toBe(5);
  });
});

it('names what it is about in few words, however long the file has it', () => {
  // Act
  const [note] = checkDesign(theme(`${'k'.repeat(1_000)}: 1\n`)).notes;

  // Assert
  expect(note?.about.length).toBeLessThan(300);
});

describe('what is there twice', () => {
  it.each([
    ['a token', theme('', '  primary: "#000"\n'), 'colors.primary'],
    ['a top-level key', theme('colors:\n  a: "#fff"\n'), 'colors'],
    [
      'a key in the front matter and a block',
      `${theme()}\n\`\`\`yaml\ncolors:\n  a: "#fff"\n\`\`\`\n`,
      'colors',
    ],
    ['a section', `${theme()}\n## Overview\n`, 'Overview'],
    [
      'a section under its other name',
      `${theme()}\n## Brand & Style\n`,
      'Brand & Style',
    ],
    [
      'a section with closing marks',
      `${theme()}\n## overview ##\n`,
      'overview',
    ],
    [
      'two names that are one in CSS',
      theme('', '  brand-soft: "#fff"\n  brand:\n    soft: "#eee"\n'),
      'colors.brand.soft',
    ],
  ])('refuses %s', (_, text, about) => {
    // Act
    const found = problems(text);

    // Assert
    expect(found).toEqual([`design/twice ${about}`]);
  });

  it('does not take a heading inside a fence for a section', () => {
    // Act
    const found = problems(`${theme()}\n\`\`\`markdown\n## Overview\n\`\`\`\n`);

    // Assert
    expect(found).toEqual([]);
  });
});

describe('what YAML can do and a theme may not', () => {
  it.each([
    ['an anchor', '  a: &x "#fff"\n', 'colors.a'],
    ['a tag', '  a: !!str "#fff"\n', 'colors.a'],
    ['a merge key', '  <<: {b: "#fff"}\n', 'colors'],
  ])('refuses %s', (_, colours, about) => {
    // Act
    const found = problems(theme('', colours));

    // Assert
    expect(found).toEqual([`design/yaml-feature ${about}`]);
  });

  it('refuses an alias', () => {
    // Act
    const found = problems(theme('', '  a: &x "#fff"\n  b: *x\n'));

    // Assert
    expect(found).toEqual([
      'design/yaml-feature colors.a',
      'design/yaml-feature colors.b',
    ]);
  });

  it('refuses another version of YAML', () => {
    // Act
    const found = problems(
      '```yaml\n%YAML 1.1\n---\ncolors:\n  a: "#fff"\n```\n'
    );

    // Assert
    expect(found).toEqual(['design/yaml-feature']);
  });
});

describe('references', () => {
  it.each([
    ['names nothing', '  a: "{colors.none-such}"\n', 'colors.a'],
    ['names itself', '  a: "{colors.a}"\n', 'colors.a'],
    ['names a group', '  g:\n    x: "#fff"\n  a: "{colors.g}"\n', 'colors.a'],
    ['names a text size', '  a: "{typography.title.fontSize}"\n', 'colors.a'],
  ])('refuses one that %s', (_, colours, about) => {
    // Act
    const found = problems(theme('', colours));

    // Assert
    expect(found).toEqual([`design/reference ${about}`]);
  });

  it('says which name was meant', () => {
    // Act
    const [problem] = checkDesign(
      theme('', '  a: "{colors.primry}"\n')
    ).problems;

    // Assert
    expect(problem?.message).toContain('Did you mean {colors.primary}?');
  });

  it('refuses a circle at each value in it, and not at what leads there', () => {
    // Act
    const found = problems(
      theme('', '  a: "{colors.b}"\n  b: "{colors.c}"\n  c: "{colors.b}"\n')
    );

    // Assert
    expect(found).toEqual([
      'design/reference colors.b',
      'design/reference colors.c',
    ]);
  });

  it('refuses a trail longer than the format allows', () => {
    // Arrange
    const chain = Array.from(
      {length: 11},
      (_, index) => `  c${index}: "{colors.c${index + 1}}"\n`
    ).join('');

    // Act
    const found = problems(theme('', `${chain}  c11: "#fff"\n`));

    // Assert
    expect(found).toEqual(['design/reference colors.c0']);
  });

  it('says once that a value is wrong, not again at each that names it', () => {
    // Act
    const found = problems(
      theme('', '  a: "{colors.b}"\n  b: nope\n  c: "{colors.a}"\n')
    );

    // Assert
    expect(found).toEqual(['design/value colors.b']);
  });

  it('refuses one in a component to a colour that is not there', () => {
    // Act
    const found = problems(
      theme('components:\n  button:\n    textColor: "{colors.primry}"\n')
    );

    // Assert
    expect(found).toEqual(['design/reference components.button.textColor']);
  });

  it('refuses one in a property the format does not list', () => {
    // Act
    const found = problems(
      theme('components:\n  button:\n    borderColor: "{colors.none-such}"\n')
    );

    // Assert
    expect(found).toEqual(['design/reference components.button.borderColor']);
  });

  it('says to quote one that YAML read as a group', () => {
    // Act
    const [problem] = checkDesign(
      theme('', '  a: {colors.primary}\n')
    ).problems;

    // Assert
    expect(problem?.rule).toBe('design/value');
    expect(problem?.message).toContain("'{colors.primary}'");
  });
});

describe('values', () => {
  it.each([
    ['a colour by name', theme('', '  a: red\n'), 'colors.a'],
    [
      'a mixed colour',
      theme('', '  a: color-mix(in srgb, red, blue)\n'),
      'colors.a',
    ],
    [
      'a colour YAML took for a comment',
      theme('', '  a: #ff0000\n'),
      'colors.a',
    ],
    ['a list for a colour', theme('', '  a: ["#fff"]\n'), 'colors.a'],
    ['a name with a dot', theme('', '  "a.b": "#fff"\n'), 'colors.a.b'],
    ['a corner with no unit', theme('rounded:\n  md: 8\n'), 'rounded.md'],
    ['a corner in another unit', theme('rounded:\n  md: 8pt\n'), 'rounded.md'],
    ['a corner below nothing', theme('rounded:\n  md: -8px\n'), 'rounded.md'],
    ['a section that is one value', theme('rounded: 8px\n'), 'rounded'],
    [
      'a weight past the last',
      theme().replace('fontWeight: 400', 'fontWeight: 4000'),
      'typography.body-md.fontWeight',
    ],
    [
      'a font that would end the CSS it stands in',
      theme().replace('Inter, sans-serif', '"Inter; } body { color: red"'),
      'typography.body-md.fontFamily',
    ],
    [
      'a font with a quote left open',
      theme().replace('Inter, sans-serif', "'Inter\", serif'"),
      'typography.body-md.fontFamily',
    ],
    [
      'a time in seconds',
      theme('motion:\n  enter:\n    duration: 1s\n'),
      'motion.enter.duration',
    ],
    [
      'an easing that is none',
      theme(
        'motion:\n  enter:\n    timingFunction: cubic-bezier(2, 0, 0, 1)\n'
      ),
      'motion.enter.timingFunction',
    ],
    [
      'a style written out in a component',
      theme('components:\n  button:\n    typography: 16px Inter\n'),
      'components.button.typography',
    ],
  ])('refuses %s', (_, text, about) => {
    // Act
    const found = problems(text);

    // Assert
    expect(found).toEqual([`design/value ${about}`]);
  });

  it('says to leave out a colour that is none', () => {
    // Act
    const [problem] = checkDesign(
      theme('components:\n  link:\n    backgroundColor: transparent\n')
    ).problems;

    // Assert
    expect(problem?.message).toContain('Leave this line out');
  });

  it('takes the easings and font settings CSS has', () => {
    // Arrange
    const text = theme(
      `motion:
  enter:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1.4)
  tick:
    timingFunction: steps(4, jump-end)
`
    ).replace('fontWeight: 400', `fontFeature: '"ss01" 1, "tnum"'`);

    // Act
    const check = checkDesign(text);

    // Assert
    expect(check.problems).toEqual([]);
  });
});

describe('light and dark', () => {
  it('refuses a name one of them lacks, at the line that has it', () => {
    // Arrange
    const text = DUAL.replace('    on-surface: "#e6e1e5"\n', '');

    // Act
    const check = checkDesign(text);

    // Assert
    expect(check.problems).toMatchObject([
      {rule: 'design/modes', about: 'colors.light.on-surface', line: 7},
    ]);
  });

  it('refuses one without the other', () => {
    // Act
    const found = problems(DUAL.replace('  dark:\n', '  dim:\n'));

    // Assert
    expect(found).toEqual(['design/modes colors.light']);
  });

  it('shows the two groups to one who wrote both looks at each colour', () => {
    // Act
    const [problem] = checkDesign(
      theme('', '  link: {light: "#000", dark: "#fff"}\n')
    ).problems;

    // Assert
    expect(problem?.rule).toBe('design/modes');
    expect(problem?.message).toContain('colors.light.link');
  });

  it('checks the dark look of a component that names the light colours', () => {
    // Arrange
    const text = DUAL.replace('on-primary: "#062e6f"', 'on-primary: "#ffffff"');

    // Act
    const check = checkDesign(text);

    // Assert
    expect(check.problems.map(one => one.about)).toEqual([
      'colors.light.on-primary',
      'components.button',
    ]);
    expect(check.problems.every(one => one.message.includes('in dark'))).toBe(
      true
    );
  });

  it('turns a colour both looks share to the dark one it names, in a dark colour too', () => {
    // Arrange
    const text = DUAL.replace(
      '  light:\n',
      '  accent: "{colors.light.primary}"\n  light:\n    link: "{colors.accent}"\n'
    ).replace('  dark:\n', '  dark:\n    link: "{colors.accent}"\n');

    // Act
    const {design} = checkDesign(text);

    // Assert
    const link = design?.colours.get('light.link')?.shades;
    expect([link?.light.written, link?.dark.written]).toEqual([
      '#1a4b8c',
      '#a8c7fa',
    ]);
  });
});

describe('the least a theme has', () => {
  it('refuses one without its three colours or any text style', () => {
    // Act
    const check = checkDesign('---\ncolors:\n  surface: "#fff"\n---\n');

    // Assert
    expect(check.problems).toMatchObject([
      {rule: 'design/minimum', about: 'colors', line: null},
      {rule: 'design/minimum', about: 'typography', line: null},
    ]);
    expect(check.problems[0]?.message).toContain('primary, on-surface');
  });
});

describe('contrast', () => {
  const button = (text: string, typography = ''): string =>
    theme(
      `components:\n  button:\n    backgroundColor: "#ffffff"\n    textColor: "${text}"\n${typography}`
    );

  it('refuses text just under 4.5 to 1 and never rounds it up', () => {
    // Act
    const [problem] = checkDesign(button('#777777')).problems;

    // Assert
    expect(problem).toMatchObject({
      rule: 'design/contrast',
      about: 'components.button',
    });
    expect(problem?.message).toContain('4.47 to 1');
  });

  it('asks 3 to 1 of large text', () => {
    // Act
    const check = checkDesign(
      button('#777777', '    typography: "{typography.title}"\n')
    );

    // Assert
    expect(check.pass).toBe(true);
  });

  it.each([
    ['18.66px', 700, true],
    ['18.66px', 600, false],
    ['1.5rem', 400, true],
    ['3em', 400, false],
  ])('takes %s at %d as large: %s', (size, weight, large) => {
    // Arrange
    const text = button(
      '#777777',
      '    typography: "{typography.title}"\n'
    ).replace('fontSize: 24px', `fontSize: ${size}\n    fontWeight: ${weight}`);

    // Act
    const check = checkDesign(text);

    // Assert
    expect(check.pass).toBe(large);
  });

  it('refuses a colour named on- that is hard to read on its own', () => {
    // Act
    const found = problems(theme('', '  on-primary: "#1c1b1f"\n'));

    // Assert
    expect(found).toEqual(['design/contrast colors.on-primary']);
  });

  it('does not judge a see-through colour, and says so', () => {
    // Act
    const found = problems(button('rgba(0, 0, 0, 0.6)'));

    // Assert
    expect(found).toEqual(['design/see-through components.button']);
  });

  it('lets a see-through colour be where nothing is compared with it', () => {
    // Act
    const check = checkDesign(theme('', '  scrim: rgba(0, 0, 0, 0.6)\n'));

    // Assert
    expect(check.pass).toBe(true);
  });
});

describe('notes', () => {
  it.each([
    [
      'a key the format has not',
      theme('shadows:\n  a: 1\n'),
      'design/unknown shadows',
    ],
    [
      'a component property the format has not',
      theme('components:\n  card:\n    borderColor: "#fff"\n'),
      'design/unknown components.card.borderColor',
    ],
    [
      'a text property the format has not',
      theme().replace('lineHeight: 1.5', 'textCase: upper'),
      'design/unknown typography.body-md.textCase',
    ],
    [
      'sections out of order',
      `${theme()}\n## Shapes\n\n## Colors\n`,
      'design/order Colors',
    ],
    [
      'a component whose text has no background',
      theme('components:\n  link:\n    textColor: "{colors.primary}"\n'),
      'design/unpaired components.link',
    ],
    [
      'a colour for text on one that is not there',
      theme('', '  on-accent: "#fff"\n'),
      'design/unpaired colors.on-accent',
    ],
    [
      'colours no component uses',
      theme('components:\n  card:\n    rounded: 8px\n'),
      'design/unused colors',
    ],
    [
      'a colour beyond a screen',
      theme('', '  neon: oklch(0.7 0.4 150)\n'),
      'design/beyond-screen colors.neon',
    ],
  ])('gives one for %s, and passes', (_, text, expected) => {
    // Act
    const check = checkDesign(text);

    // Assert
    expect(check.pass).toBe(true);
    expect(notes(text)).toContain(expected);
  });

  it('says which name a misspelt key was meant to be', () => {
    // Act
    const [note] = checkDesign(theme('componets:\n  a: 1\n')).notes;

    // Assert
    expect(note?.message).toContain('Did you mean components?');
  });
});

describe('the file', () => {
  let root = '';
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-design-'));
  });
  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('is read from the root of the repository', () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'DESIGN.md'), theme());

    // Act
    const check = checkProjectDesign(root);

    // Assert
    expect(check.pass).toBe(true);
  });

  it('is asked for by name where there is none', () => {
    // Act and assert
    expect(() => checkProjectDesign(root)).toThrow(
      expect.objectContaining({code: 'E_NOT_FOUND'})
    );
  });

  it('is refused under a name in other letters, which only some computers would find', () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'Design.md'), theme());

    // Act and assert
    expect(() => checkProjectDesign(root)).toThrow(/called Design\.md/);
  });

  it('is refused where it is a link out of the repository', () => {
    // Arrange
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-away-'));
    try {
      // A junction needs no rights on Windows, where a link to a file does.
      fs.symlinkSync(outside, path.join(root, 'DESIGN.md'), 'junction');

      // Act
      const [problem] = checkProjectDesign(root).problems;

      // Assert
      expect(problem?.message).toContain('leads outside the project');
    } finally {
      fs.rmSync(outside, {recursive: true, force: true});
    }
  });

  it.each([
    [
      'a folder',
      (file: string) => {
        fs.mkdirSync(file);
      },
      'not an ordinary file',
    ],
    [
      'too large',
      (file: string) => {
        fs.writeFileSync(file, 'x'.repeat(256 * 1024 + 1));
      },
      'larger than 256 KB',
    ],
    [
      'not UTF-8',
      (file: string) => {
        fs.writeFileSync(file, Buffer.from([0x23, 0xff, 0xfe]));
      },
      'not saved as UTF-8',
    ],
  ])('is refused where it is %s', (_, make, message) => {
    // Arrange
    const file = path.join(root, 'DESIGN.md');
    make(file);

    // Act
    const check = checkDesignFile(file);

    // Assert
    expect(check.pass).toBe(false);
    expect(check.problems[0]?.message).toContain(message);
  });
});
