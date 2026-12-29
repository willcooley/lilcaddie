import {describe, expect, it} from 'vitest';

import {EVENT_KINDS} from '@lilcaddie/core';

import type {PhaseView} from '../api.js';
import {
  dayWords,
  familyWords,
  issueWords,
  plainCheck,
  plainFailing,
  producedBy,
  queueWords,
  runTitle,
  statusWords,
  whenWords,
} from './plain.js';

function phase(gates: PhaseView['gates']): PhaseView {
  return {
    id: 'implement',
    title: 'Implement',
    instructions: '',
    state: 'done',
    gates,
    retries: 3,
    onFail: 'escalate',
    goto: null,
    visits: [],
  };
}

describe('statusWords', () => {
  it('says a status as a person would, and leaves an unknown one alone', () => {
    expect(statusWords('active')).toBe('Working');
    expect(statusWords('escalated')).toBe('Waiting on you');
    expect(statusWords('aborted')).toBe('Ended early');
    expect(statusWords('something-new')).toBe('something-new');
    expect(statusWords('constructor')).toBe('constructor');
  });
});

describe('plainCheck', () => {
  it('says each kind of gate the engine describes, in ordinary words', () => {
    const said = (description: string): string => plainCheck(description).text;
    expect(said('command: `pnpm verify` exits 0')).toBe(
      'The command “pnpm verify” runs without an error'
    );
    expect(said('command: `npm test` exits 1')).toBe(
      'The command “npm test” ends with exit code 1'
    );
    expect(said('file: DONE exists')).toBe('The file “DONE” exists');
    expect(said('file: TODO.md absent')).toBe('There is no file “TODO.md”');
    expect(said('grep: /FIXME/ absent from src/**')).toBe(
      '“FIXME” does not appear in src/**'
    );
    expect(said('evidence: 1 "done" record(s) in this phase')).toBe(
      'The agent records a piece of “done” evidence'
    );
    expect(said('evidence: 5 "survey" record(s) in this phase')).toBe(
      'The agent records 5 pieces of “survey” evidence'
    );
    expect(
      said(
        'evidence: 1 "test-run" run(s) in this phase that lilcaddie observed exit 0, since your last edit (evidence_observe)'
      )
    ).toBe(
      'lilcaddie itself watches a “test-run” run succeed, after the last edit'
    );
    expect(said('output: "summary" is set')).toBe(
      'The agent writes down its “summary”'
    );
    expect(said('approval: a human approves this phase')).toBe(
      'A person approves this phase'
    );
    expect(said('artifact: "change-report" is rendered and unedited')).toBe(
      'The report “change-report” is produced, and nobody has edited it by hand'
    );
    expect(said('custom: context-written')).toBe(
      'The project’s own check “context-written” passes'
    );
    expect(said('scope: nothing changes in this phase outside src/**')).toBe(
      'Nothing changes outside src/**'
    );
    expect(said('unchanged: test/**')).toBe(
      'These files are left untouched: test/**'
    );
  });

  it('keeps the check as written, without the engine’s backticks', () => {
    expect(plainCheck('command: `pnpm verify` exits 0').written).toBe(
      'command: pnpm verify exits 0'
    );
  });

  it('shows a description it does not know as written', () => {
    expect(plainCheck('telepathy: the reviewer is happy')).toEqual({
      text: 'telepathy: the reviewer is happy',
      written: 'telepathy: the reviewer is happy',
    });
  });
});

describe('plainFailing', () => {
  const phases = [
    phase([
      {
        id: 'command:pnpm verify',
        description: 'command: `pnpm verify` exits 0',
        state: 'fail',
        message: '',
      },
    ]),
  ];

  it('names a failing gate by what it checks, or by its id when unknown', () => {
    expect(plainFailing(phases, 'implement', 'command:pnpm verify')).toBe(
      'The command “pnpm verify” runs without an error'
    );
    expect(plainFailing(phases, 'implement', 'file:GONE')).toBe('file:GONE');
    expect(plainFailing(phases, 'elsewhere', 'command:pnpm verify')).toBe(
      'command:pnpm verify'
    );
  });
});

describe('runTitle', () => {
  it('takes a goal up to its first colon or full stop', () => {
    expect(
      runTitle(
        'Add a Teach page to the viewer: teacher and student scores per measurement',
        'change'
      )
    ).toBe('Add a Teach page to the viewer');
    expect(runTitle('Fix the login. Then tidy up.', 'bugfix')).toBe(
      'Fix the login'
    );
    expect(runTitle('Try lilcaddie by hand', 'example')).toBe(
      'Try lilcaddie by hand'
    );
  });

  it('cuts a long goal at a word, and names a run that was given none', () => {
    const title = runTitle(
      'Record what context each status showed an agent (surface hashes and memory ids) as an exposure activity record',
      'change'
    );
    expect(title.length).toBeLessThanOrEqual(73);
    expect(title.endsWith('…')).toBe(true);
    expect(title.startsWith('Record what context each status showed')).toBe(
      true
    );
    expect(runTitle(null, 'change')).toBe('A run of change');
    expect(runTitle('  ', 'change')).toBe('A run of change');
  });
});

describe('dayWords and whenWords', () => {
  const now = new Date(2026, 10, 29, 12, 0, 0).toISOString();
  const at = (day: number, hour: number): string =>
    new Date(2026, 10, day, hour, 5, 0).toISOString();

  it('says today and yesterday, and a date before that', () => {
    expect(dayWords(at(29, 9), now)).toBe('Today');
    expect(dayWords(at(28, 23), now)).toBe('Yesterday');
    expect(dayWords(at(20, 9), now)).not.toMatch(/Today|Yesterday/);
  });

  it('puts the time after the day', () => {
    expect(whenWords(at(29, 9), now)).toMatch(/^Today \d\d:05$/);
    expect(whenWords(at(28, 9), now)).toMatch(/^Yesterday \d\d:05$/);
  });

  it('shows what is not a time as it came', () => {
    expect(whenWords('soon', now)).toBe('soon');
    expect(dayWords('soon', now)).toBe('soon');
  });
});

describe('producedBy', () => {
  it('finds the outputs and the report among the gates that passed', () => {
    expect(
      producedBy([
        phase([
          {
            id: 'output:summary',
            description: 'output: "summary" is set',
            state: 'pass',
            message: 'summary = "A status now records what it showed."',
          },
          {
            id: 'artifact:change-report',
            description: 'artifact: "change-report" is rendered and unedited',
            state: 'pass',
            message:
              '.lilcaddie/reports/r_mx0abc.md matches its recorded hash.',
          },
          {
            id: 'output:notes',
            description: 'output: "notes" is set',
            state: 'unknown',
            message: '',
          },
        ]),
      ])
    ).toEqual([
      {
        kind: 'output',
        name: 'summary',
        text: 'A status now records what it showed.',
      },
      {
        kind: 'report',
        name: 'change-report',
        text: '.lilcaddie/reports/r_mx0abc.md',
      },
    ]);
  });
});

describe('familyWords', () => {
  it('names a family of events for a filter, and leaves an unknown one alone', () => {
    expect(familyWords('gates')).toBe('Checks');
    expect(familyWords('memory')).toBe('Notes kept');
    expect(familyWords('novel')).toBe('novel');
  });

  it.each([...new Set(EVENT_KINDS.map(kind => kind.split('.')[0] ?? kind))])(
    'has words of its own for the family "%s"',
    family => {
      expect(familyWords(family)).not.toBe(family);
    }
  );
});

describe('queueWords', () => {
  it('says a local proposed piece was proposed by an agent', () => {
    expect(queueWords('proposed', null)).toBe('Proposed by an agent');
  });

  it('says only that a piece taken in from an issue is proposed', () => {
    expect(queueWords('proposed', 'acme/app#12')).toBe('Proposed');
  });

  it('says the same of a linked piece as of a local one once it is ready', () => {
    expect(queueWords('ready', 'acme/app#12')).toBe('Ready to take');
    expect(queueWords('ready', null)).toBe('Ready to take');
  });
});

describe('issueWords', () => {
  it('names the issue a linked piece names (AC-18)', () => {
    expect(issueWords('acme/app#12')).toBe('from acme/app#12');
  });

  it('has nothing to say of a local piece (AC-19)', () => {
    expect(issueWords(null)).toBeNull();
  });
});
