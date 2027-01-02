import axe from 'axe-core';
import {act, type ReactNode} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ClubhouseApi} from '../../api/clubhouse_api.js';
import {CLUBHOUSE} from '../../hooks/clubhouse.js';
import {Router} from '../../routing/router.js';
import {done, settled} from '../../testing/page.js';
import {textOf, textsOf} from '../../testing/page_parts.js';
import {type Asking, StandInServer} from '../../testing/server.js';

import {
  LatestRuns,
  RunPhases,
  RunRows,
  RunState,
  TrustMark,
  WrittenText,
} from './run_parts.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';
const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};

let element: HTMLElement;
let root: Root;
let server: StandInServer;
let clubhouse: {readonly api: ClubhouseApi; readonly router: Router};

beforeEach(() => {
  server = new StandInServer(() => null);
  clubhouse = {
    api: new ClubhouseApi(() => undefined),
    router: new Router(() => true),
  };
  element = document.createElement('div');
  document.body.append(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  element.remove();
  server.verify();
});

const show = async (part: ReactNode): Promise<void> =>
  done(() => {
    root.render(<CLUBHOUSE value={clubhouse}>{part}</CLUBHOUSE>);
  });

describe('the table of runs', () => {
  it('gives each run its control to change it in a column "Change", where the table names no repository', async () => {
    // Arrange
    const runs = [
      {
        id: 'r_1',
        checkout: 'c1',
        loop: 'ship',
        state: 'completed',
        mark: 'signed',
        receivedAt: RECEIVED,
      },
    ] as const;

    // Act
    await show(
      <RunRows
        runs={runs}
        last={[
          {
            name: 'Change',
            cell: run => <button type="button">Take {run.id}</button>,
          },
        ]}
      />
    );

    // Assert
    expect(textsOf(element, 'th')).toEqual([
      'Run',
      'Kind of work',
      'Outcome',
      'Mark',
      'Received',
      'Change',
    ]);
    expect(textsOf(element, 'tbody td[data-label="Change"]')).toEqual([
      'Take r_1',
    ]);
  });
});

describe('a project’s latest runs', () => {
  it('are a list, each run linking to its page beside its repository, outcome and mark', async () => {
    // Arrange
    const run = {
      id: 'r_1',
      checkout: 'c1',
      repository: 'shop',
      loop: 'ship',
      state: 'escalated',
      mark: 'signed',
      receivedAt: RECEIVED,
      checkedAt: RECEIVED,
    } as const;

    // Act
    await show(<LatestRuns runs={[run]} />);

    // Assert
    expect(element.querySelector('ul')?.getAttribute('role')).toBe('list');
    expect(textsOf(element, 'li')).toEqual([
      'r_1 shop: Waiting for a person, marked signed.',
    ]);
    expect(element.querySelector('li a')?.getAttribute('href')).toBe(
      '/checkouts/c1/runs/r_1'
    );
  });
});

describe('a mark', () => {
  it.each([
    [
      'verified',
      'The linked checkout sealed this record and every event agrees with its content; it does not show that the checkout left nothing out.',
    ],
    [
      'signed',
      'The linked checkout sealed this record and its events follow one another; the text held back was not checked, nor does it show that nothing else was left out.',
    ],
    [
      'not verified',
      'What is stored no longer agrees with itself, so it proves nothing.',
    ],
  ] as const)(
    'says beside "%s" what it proves and does not',
    async (mark, says) => {
      // Arrange
      const part = <TrustMark mark={mark} />;

      // Act
      await show(part);

      // Assert
      expect(textOf(element)).toBe(`${mark} ${says}`);
    }
  );
});

describe('text somebody wrote', () => {
  it.each([
    '<script>window.ran = true</script>',
    '<img src=x onerror="window.ran = true">',
    '<a href="javascript:window.ran = true">Read this</a>',
    '</p></div><iframe srcdoc="<b>x</b>"></iframe>',
    '{{ constructor.constructor("window.ran = true")() }}',
  ])('is shown as plain text set apart: %s', async written => {
    // Arrange
    const part = <WrittenText text={written} />;

    // Act
    await show(part);

    // Assert
    expect(element.querySelector('blockquote')?.textContent).toBe(written);
    expect(element.querySelectorAll('script, img, a, iframe')).toHaveLength(0);
    expect('ran' in window).toBe(false);
  });

  it('shows a whole file in letters of one width, its line breaks and spacing as they are', async () => {
    // Arrange
    const written = '# Plan\n\n  - <b>one</b>\n\ttwo';

    // Act
    await show(<WrittenText text={written} file />);

    // Assert
    const shown = element.querySelector('blockquote');
    expect(shown?.textContent).toBe(written);
    expect(shown?.querySelectorAll('*')).toHaveLength(0);
    expect(shown?.classList.contains('font-mono')).toBe(true);
    expect(shown?.classList.contains('whitespace-pre-wrap')).toBe(true);
  });

  it('has a caption that the agent or developer wrote it, where it is not told who did', async () => {
    // Arrange
    const part = <WrittenText text="Ship the till." />;

    // Act
    await show(part);

    // Assert
    expect(textsOf(element, 'figcaption')).toEqual([
      'written by the agent or developer',
    ]);
  });

  it('has a caption saying who wrote it, where it is told', async () => {
    // Arrange
    const part = (
      <WrittenText text="It adds wrongly." writer="an editor of the ticket" />
    );

    // Act
    await show(part);

    // Assert
    expect(textsOf(element, 'figcaption')).toEqual([
      'written by an editor of the ticket',
    ]);
    expect(element.querySelector('blockquote')?.textContent).toBe(
      'It adds wrongly.'
    );
  });
});

/** A run's record as the server gives it, with the phases it has entered. */
const recordOf = (phases: readonly object[]): object => ({
  id: 'r_1',
  loop: 'feature',
  state: 'active',
  mark: 'verified',
  receivedAt: RECEIVED,
  checkedAt: RECEIVED,
  level: 'results',
  goal: 'Fix the till',
  phases,
  tickets: [],
});

const passed = (name: string): object => ({name, passed: true});
const failed = (name: string): object => ({name, passed: false});

/** Shows the bar of a run, and gives the request it makes for the run's record. */
async function barFor(checkout: string, run: string): Promise<Asking> {
  await show(<RunPhases run={{checkout, id: run, receivedAt: RECEIVED}} />);
  return server.expectOne({
    method: 'GET',
    url: `/api/checkouts/${checkout}/runs/${run}`,
  });
}

/** Shows the bar of the run whose record names `phases`. */
async function barOf(phases: readonly object[]): Promise<void> {
  const asked = await barFor('c_1', 'r_1');
  asked.flush(recordOf(phases));
  await settled();
}

/** What each part of the bar says, in order. */
const parts = (): string[] => textsOf(element, 'ol > li');

describe('the bar of the phases of a run', () => {
  it('reads the record of the run it is given, in the checkout it is given', async () => {
    // Arrange
    const checkout = 'c_7';
    const run = 'r_42';

    // Act
    const asked = await barFor(checkout, run);

    // Assert
    expect(asked.url).toBe('/api/checkouts/c_7/runs/r_42');
  });

  it('shows a part for each phase the run has entered, in the order it entered them', async () => {
    // Arrange
    const phases = [
      {name: 'idea', checks: [passed('doc-complete')]},
      {name: 'plan', checks: [passed('doc-complete')]},
      {name: 'build', checks: [passed('tests-run')]},
    ];

    // Act
    await barOf(phases);

    // Assert
    expect(parts()).toEqual(['idea: passed', 'plan: passed', 'build: passed']);
  });

  it.each([
    [
      'passed where every check of its latest judging passed',
      [passed('doc-complete'), passed('tests-run')],
      'passed',
    ],
    [
      'failed where one check of its latest judging failed, whatever the others',
      [passed('doc-complete'), failed('tests-run'), passed('lint')],
      'failed',
    ],
    [
      'passed where the only failed check of its latest judging is advisory',
      [passed('doc-complete'), {...failed('slop'), required: false}],
      'passed',
    ],
    [
      'failed where a required check failed and an advisory one passed',
      [{...passed('slop'), required: false}, failed('tests-run')],
      'failed',
    ],
    ['under way where it has not been judged yet', [], 'under way'],
  ])('says in words that a phase %s', async (_kind, checks, standing) => {
    // Arrange
    const phases = [{name: 'build', checks}];

    // Act
    await barOf(phases);

    // Assert
    expect(parts()).toEqual([`build: ${standing}`]);
    expect(element.querySelector('ol > li')?.getAttribute('title')).toBe(
      `build: ${standing}`
    );
  });

  it('says under the bar how many phases the run has entered, which is the latest, and how that one stands', async () => {
    // Arrange
    const phases = [
      {name: 'idea', checks: [passed('doc-complete')]},
      {name: 'plan', checks: [passed('doc-complete')]},
      {name: 'build', checks: [failed('tests-run')]},
    ];

    // Act
    await barOf(phases);

    // Assert
    expect(textsOf(element, 'p')).toEqual(['Phase 3, build: failed.']);
  });

  it('names the bar "Phases so far" as a list in order', async () => {
    // Arrange
    const phases = [{name: 'plan', checks: []}];

    // Act
    await barOf(phases);

    // Assert
    expect(
      [...element.querySelectorAll('ol')].map(list =>
        list.getAttribute('aria-label')
      )
    ).toEqual(['Phases so far']);
  });

  it('shows nothing until the record has come', async () => {
    // Arrange
    const asked = await barFor('c_1', 'r_1');
    const shownMeanwhile = textOf(element);

    // Act
    asked.flush(recordOf([{name: 'plan', checks: []}]));

    // Assert
    await settled();
    expect(shownMeanwhile).toBe('');
    expect(parts()).toEqual(['plan: under way']);
  });

  it('shows no bar and says nothing where the run has entered no phase', async () => {
    // Arrange
    const phases: object[] = [];

    // Act
    await barOf(phases);

    // Assert
    expect(element.querySelectorAll('ol, p')).toHaveLength(0);
    expect(textOf(element)).toBe('');
  });

  it('shows no bar and says nothing where the record of the run cannot be read', async () => {
    // Arrange
    const asked = await barFor('c_1', 'r_1');

    // Act
    asked.flush(null, SERVER_FAILED);

    // Assert
    await settled();
    expect(element.querySelectorAll('ol, p')).toHaveLength(0);
    expect(textOf(element)).toBe('');
  });

  it('shows no bar where the server gives a record of another shape than agreed', async () => {
    // Arrange
    const asked = await barFor('c_1', 'r_1');

    // Act
    asked.flush({phases: [{name: 'plan'}]});

    // Assert
    await settled();
    expect(element.querySelectorAll('ol, p')).toHaveLength(0);
  });

  it('reads the record of the next run, and shows its phases, where it is given another run', async () => {
    // Arrange
    await barOf([{name: 'plan', checks: [passed('doc-complete')]}]);

    // Act
    const asked = await barFor('c_1', 'r_2');

    // Assert
    asked.flush(recordOf([{name: 'idea', checks: []}]));
    await settled();
    expect(parts()).toEqual(['idea: under way']);
  });

  it('passes the accessibility check with a bar of three phases shown', async () => {
    // Arrange
    await barOf([
      {name: 'idea', checks: [passed('doc-complete')]},
      {name: 'plan', checks: [failed('doc-complete')]},
      {name: 'build', checks: []},
    ]);

    // Act
    const report = await axe.run(element, {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(parts()).toHaveLength(3);
  });
});

describe('a run that is read again', () => {
  it('has its phases read again where a later record of it was received, the bar staying meanwhile', async () => {
    // Arrange
    await barOf([{name: 'plan', checks: []}]);
    await show(
      <RunPhases
        run={{
          checkout: 'c_1',
          id: 'r_1',
          receivedAt: '2026-03-01T11:30:00.000Z',
        }}
      />
    );
    const meanwhile = parts();

    // Act
    const asked = server.expectOne('/api/checkouts/c_1/runs/r_1');
    asked.flush(
      recordOf([
        {name: 'plan', checks: [passed('doc-complete')]},
        {name: 'build', checks: []},
      ])
    );
    await settled();

    // Assert
    expect(meanwhile).toEqual(['plan: under way']);
    expect(parts()).toEqual(['plan: passed', 'build: under way']);
  });
});

describe('the state of a run', () => {
  const FIVE_HOURS_BEFORE = '2026-03-01T07:00:00.000Z';

  /** Has the server answer once, which says what time it is. */
  const timeTold = async (): Promise<void> => {
    await barOf([]);
  };

  it('says since when an active run is not heard from', async () => {
    // Arrange
    vi.stubEnv('TZ', 'UTC');
    await timeTold();

    // Act
    await show(<RunState state="active" receivedAt={FIVE_HOURS_BEFORE} />);

    // Assert
    expect(textOf(element)).toContain('Not heard from since 1 Mar 2026, 07:00');
    expect(element.querySelector('time')?.getAttribute('datetime')).toBe(
      FIVE_HOURS_BEFORE
    );
    vi.unstubAllEnvs();
  });

  it('says it in a project’s latest runs', async () => {
    // Arrange
    vi.stubEnv('TZ', 'UTC');
    await timeTold();

    // Act
    await show(
      <LatestRuns
        runs={[
          {
            id: 'r_1',
            checkout: 'c1',
            repository: 'acme/shop',
            loop: 'ship',
            state: 'active',
            mark: 'signed',
            receivedAt: FIVE_HOURS_BEFORE,
            checkedAt: FIVE_HOURS_BEFORE,
          },
        ]}
      />
    );

    // Assert
    expect(textOf(element)).toContain('Not heard from since 1 Mar 2026, 07:00');
  });

  it.each([
    ['an active run heard from an hour ago', 'active', RECEIVED],
    ['a run that waits for a person', 'escalated', FIVE_HOURS_BEFORE],
    ['a run that completed', 'completed', FIVE_HOURS_BEFORE],
  ] as const)('does not say it of %s', async (_kind, state, receivedAt) => {
    // Arrange
    await timeTold();

    // Act
    await show(<RunState state={state} receivedAt={receivedAt} />);

    // Assert
    expect(textOf(element)).not.toContain('Not heard from');
    expect(element.querySelectorAll('time')).toHaveLength(0);
  });
});
