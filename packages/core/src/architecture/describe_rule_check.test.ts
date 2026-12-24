import {describe, expect, it} from 'vitest';

import {describeArchitecture, describeRuleCheck} from './describe.js';
import type {ArchitectureView, RuleCheck, RuleView} from './view.js';

function check(more: Partial<RuleCheck> = {}): RuleCheck {
  return {
    at: '2026-12-22T10:00:00.000Z',
    commands: [{kind: 'lint', run: 'pnpm run lint', code: 0}],
    broken: [],
    met: [],
    ...more,
  };
}

function rule(id: string, more: Partial<RuleView> = {}): RuleView {
  return {
    id,
    title: 'Parse it.',
    file: 'docs/STANDARDS.md',
    line: 3,
    state: 'not-checked',
    judgedBy: null,
    outdated: false,
    places: [],
    restates: [],
    reading: null,
    applies: true,
    ...more,
  };
}

function broken(id: string, more: Partial<RuleView> = {}): RuleView {
  return rule(id, {
    state: 'broken',
    judgedBy: 'lint',
    places: [{file: 'src/orders.ts', line: 4}],
    ...more,
  });
}

/** The application with only these rules on it. */
function mapOf(rules: readonly RuleView[]): ArchitectureView {
  return {
    state: 'part',
    application: 'shop',
    indexedAt: null,
    part: {
      id: 'app',
      kind: 'app',
      name: 'Application',
      files: 1,
      dependsOn: 0,
      dependedOnBy: 0,
      drawn: true,
      certain: true,
      broken: 0,
      brokenByReading: 0,
    },
    path: [{id: 'app', name: 'Application'}],
    parts: [],
    outside: [],
    connections: [],
    leftOut: 0,
    doubt: {imports: 0, languages: [], unread: []},
    outgoing: 0,
    notJudged: [],
    packaged: true,
    facts: [],
    explanation: null,
    writeWith: 'lilcaddie map propose explanation app',
    features: [],
    topics: [],
    walkthrough: null,
    advice: [],
    clear: [],
    rules,
    rulesFiles: {files: [], lookedFor: [], unread: []},
    checkedAt: null,
    waiting: 0,
  };
}

const lineOf = (text: string, id: string): string | undefined =>
  text.split('\n').find(line => line.startsWith(`- ${id} — `));

describe('a rule check as text', () => {
  it('gives what was run, the time and how many rules are in each state', () => {
    // Arrange
    const rules = [
      broken('D1'),
      rule('D2', {state: 'met', judgedBy: 'lint'}),
      rule('D3', {state: 'met', judgedBy: 'lint'}),
      rule('D4'),
    ];

    // Act
    const text = describeRuleCheck(check(), rules);

    // Assert
    expect(text).toContain('2026-12-22T10:00:00.000Z');
    expect(text).toContain('lint: `pnpm run lint` exited 0.');
    expect(text).toContain('2 met, 1 broken, 1 not checked');
  });

  it('says that no command was run where no rule names one', () => {
    // Arrange
    const nothingRun = check({commands: []});

    // Act
    const text = describeRuleCheck(nothingRun, [rule('D1')]);

    // Assert
    expect(text).toContain('No command was run');
    expect(text).toContain('0 met, 0 broken, 1 not checked');
  });

  it('counts a rule whose id is written twice once', () => {
    // Arrange
    const rules = [broken('D1', {line: 3}), broken('D1', {line: 9})];

    // Act
    const text = describeRuleCheck(check(), rules);

    // Assert
    expect(text).toContain('0 met, 1 broken, 0 not checked');
  });

  it.each([
    [
      'met',
      [rule('D1'), rule('D1', {state: 'met', judgedBy: 'lint'})],
      '1 met, 0 broken, 0 not checked',
    ],
    [
      'broken',
      [rule('D1', {state: 'met', judgedBy: 'lint'}), broken('D1')],
      '0 met, 1 broken, 0 not checked',
    ],
  ])('counts an id with two differing entries as %s', (_, rules, counts) => {
    // Arrange
    const passed = check();

    // Act
    const text = describeRuleCheck(passed, rules);

    // Assert
    expect(text).toContain(counts);
  });

  it.each([
    ['timed-out', 124, 'timed out after 10 minutes'],
    ['not-run', 1, 'could not be run'],
    ['cut', 0, 'wrote more than could be read, so no rule counts as met by it'],
  ] as const)(
    'says of a command with the problem %s (exit %i): %s',
    (problem, code, told) => {
      // Arrange
      const troubled = check({
        commands: [{kind: 'lint', run: 'pnpm run lint', code, problem}],
      });

      // Act
      const text = describeRuleCheck(troubled, []);

      // Assert
      expect(text).toContain('pnpm run lint');
      expect(text).toContain(told);
    }
  );
});

describe('the line of a broken rule', () => {
  it.each([
    ['a tool', broken('D1')],
    ['a tool that named no place', broken('D1', {places: []})],
    [
      'an agent',
      broken('D1', {judgedBy: 'agent', reading: 'It casts the answer.'}),
    ],
  ])('is the same after a check as on the map, judged by %s', (_, one) => {
    // Arrange
    const onTheMap = lineOf(describeArchitecture(mapOf([one])), 'D1');

    // Act
    const afterCheck = lineOf(describeRuleCheck(check(), [one]), 'D1');

    // Assert
    expect(afterCheck).toContain('Parse it.');
    expect(afterCheck).toBe(onTheMap);
  });

  it('holds the file with the line where the rule is broken', () => {
    // Arrange
    const rules = [broken('D1')];

    // Act
    const text = describeRuleCheck(check(), rules);

    // Assert
    expect(
      lineOf(text, 'D1')?.startsWith(
        '- D1 — Parse it. (judged by: lint): at src/orders.ts:4'
      )
    ).toBe(true);
  });
});

describe('a note with a rule check', () => {
  it('follows it whole where no rule is broken', () => {
    // Arrange
    const alone = describeRuleCheck(check(), [rule('D1')]);

    // Act
    const text = describeRuleCheck(check(), [rule('D1')], ['A note.', 'Two.']);

    // Assert
    expect(text).toBe(`${alone}\n\nA note.\nTwo.`);
  });

  it('is never cut, and is within the 20,000 characters with the rules that are kept', () => {
    // Arrange
    const rules = Array.from({length: 200}, (_, index) =>
      broken(`D${index + 1}`, {title: 'x'.repeat(200)})
    );
    const note = `Note: ${'y'.repeat(3_000)} end.`;

    // Act
    const text = describeRuleCheck(check(), rules, [note]);

    // Assert
    const kept = [...text.matchAll(/^- D\d+ — x{200}/gm)].length;
    expect(text.length).toBeLessThanOrEqual(20_000);
    expect(text.endsWith(`\n\n${note}`)).toBe(true);
    expect(kept).toBeGreaterThan(0);
    expect(text).toContain(
      `left out, to keep this within 20,000 characters: ${200 - kept}.`
    );
  });
});

describe('a rule check with many broken rules', () => {
  it('is cut at a whole rule within 20,000 characters, stating how many are left out', () => {
    // Arrange
    const rules = Array.from({length: 200}, (_, index) =>
      broken(`D${index + 1}`, {title: 'x'.repeat(200)})
    );

    // Act
    const text = describeRuleCheck(check(), rules);

    // Assert
    const kept = [...text.matchAll(/^- D\d+ — x{200}/gm)].length;
    expect(text.length).toBeLessThanOrEqual(20_000);
    expect(kept).toBeGreaterThan(0);
    expect(text).toContain(
      `left out, to keep this within 20,000 characters: ${200 - kept}.`
    );
  });
});

describe('a character that nobody sees', () => {
  // U+202E turns the text after it round.
  const HIDDEN = '\u202e';

  it('is shown as its code in all that is said of a broken rule, on the map and after a check', () => {
    // Arrange
    const one = broken('D1', {
      title: `Parse${HIDDEN} it.`,
      file: `docs/ST${HIDDEN}ANDARDS.md`,
      judgedBy: 'agent',
      reading: `It ${HIDDEN}casts.`,
      places: [{file: `src/or${HIDDEN}ders.ts`, line: 4}],
    });

    // Act
    const texts = [
      describeArchitecture(mapOf([one])),
      describeRuleCheck(check(), [one]),
    ];

    // Assert
    for (const text of texts) {
      expect(text).toContain(
        '- D1 — Parse[U+202E] it. (judged by: agent): at src/or[U+202E]ders.ts:4 The agent wrote: It [U+202E]casts.\n  (written at docs/ST[U+202E]ANDARDS.md:3)'
      );
      expect(text).not.toContain(HIDDEN);
    }
  });

  it('is shown so in the name of who approved an explanation, and in the command that replaces it', () => {
    // Arrange
    const shown: ArchitectureView = {
      ...mapOf([]),
      writeWith: `lilcaddie map propose explanation module:a${HIDDEN}b`,
      explanation: {
        basis: 'written',
        text: 'It takes orders.',
        by: `ad${HIDDEN}a`,
        approvedAt: '2026-12-21T10:00:00.000Z',
        outdated: false,
      },
    };

    // Act
    const text = describeArchitecture(shown);

    // Assert
    expect(text).toContain(
      '(written, approved by ad[U+202E]a on 2026-12-21; to replace it: `lilcaddie map propose explanation module:a[U+202E]b`)'
    );
    expect(text).not.toContain(HIDDEN);
  });
});
