import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {writeFixture} from '@lilcaddie/testing';

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/pr-threads.mjs', import.meta.url)
);
const VIEW = 'gh pr view --json number,url,state';
const PULL = 'https://github.com/acme/web/pull/7';
const SLUG = 'pr-7-login';
const SURVEY = `docs/pr-sync/${SLUG}/survey.md`;

const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  evaluated: z.boolean().optional(),
  evidence: z.unknown().optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

interface Said {
  readonly code: number;
  readonly timedOut: boolean;
  readonly output: string;
}

const says = (output: string, code = 0): Said => ({
  code,
  timedOut: false,
  output,
});

interface Thread {
  readonly id: number;
  readonly resolved?: boolean;
  readonly latestBy?: string;
}

const address = (id: number): string => `${PULL}#discussion_r${id}`;

const thread = ({id, resolved = false, latestBy = 'rae'}: Thread): unknown => ({
  isResolved: resolved,
  path: 'src/login.ts',
  line: id,
  opened: {nodes: [{url: address(id), author: {login: 'rae'}}]},
  latest: {nodes: [{author: {login: latestBy}}]},
});

const threads = (list: readonly Thread[], more = false): Said =>
  says(
    JSON.stringify({
      data: {
        viewer: {login: 'me'},
        repository: {
          pullRequest: {
            reviewThreads: {
              pageInfo: {hasNextPage: more},
              nodes: list.map(thread),
            },
          },
        },
      },
    })
  );

const OPEN_VIEW = says(JSON.stringify({number: 7, url: PULL, state: 'OPEN'}));

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-pr-threads-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

async function loadGate(): Promise<
  (context: unknown, gate: unknown) => unknown
> {
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('pr-threads.mjs has no default export to run.');
  }
  return gate as (context: unknown, gate: unknown) => unknown;
}

async function judge(
  asked: Said,
  options: Readonly<Record<string, unknown>> = {},
  view: Said = OPEN_VIEW,
  approvals: readonly unknown[] = []
): Promise<Outcome & {readonly ran: readonly string[]}> {
  const gate = await loadGate();
  const ran: string[] = [];
  const context = {
    root,
    exec: (command: string): Promise<Said> => {
      ran.push(command);
      return Promise.resolve(command === VIEW ? view : asked);
    },
    outputs: () => ({slug: SLUG}),
    approvals: () => approvals,
    memories: () => [],
  };
  const returned: unknown = await gate(context, {
    type: 'custom',
    name: 'pr-threads',
    id: 'pr-threads',
    options: {area: 'pr-sync', doc: 'survey', ...options},
  });
  return {...outcomeSchema.parse(returned), ran};
}

const survey = (...ids: readonly number[]): void => {
  writeFixture(
    root,
    SURVEY,
    [
      '## Comments',
      ...ids.map((id, at) => `- C-${at + 1} ${address(id)}`),
    ].join('\n')
  );
};

describe('the open review threads of a pull request, listed', () => {
  it('passes when the survey holds the address of every open thread', async () => {
    // Arrange
    survey(11, 12);

    // Act
    const outcome = await judge(threads([{id: 11}, {id: 12}]));

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('lists all 2 open review thread(s)');
    expect(outcome.evidence).toMatchObject({open: 2, listed: 2});
  });

  it('asks the code host with the query that ships beside it, for this pull request', async () => {
    // Arrange
    survey();

    // Act
    const outcome = await judge(threads([]));

    // Assert
    expect(outcome.ran[0]).toBe(VIEW);
    expect(outcome.ran[1]).toMatch(
      /^gh api graphql -F owner=\{owner\} -F name=\{repo\} -F number=7 -F query=@".*lib\/pr-threads\.graphql"$/
    );
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('no open review thread');
  });

  it('fails naming each open thread the survey leaves out, by file, line and address', async () => {
    // Arrange
    survey(11);

    // Act
    const outcome = await judge(threads([{id: 11}, {id: 12}]));

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('leaves out 1 of the 2');
    expect(outcome.message).toContain(`src/login.ts:12 (${address(12)})`);
    expect(outcome.message).not.toContain(address(11));
  });

  it('does not ask for a thread that is already resolved', async () => {
    // Arrange
    survey(11);

    // Act
    const outcome = await judge(threads([{id: 11}, {id: 12, resolved: true}]));

    // Assert
    expect(outcome.pass).toBe(true);
  });

  it('fails before asking anyone when the survey is not written', async () => {
    // Act
    const outcome = await judge(threads([]));

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(`${SURVEY} does not exist`);
    expect(outcome.ran).toEqual([]);
  });
});

describe('the review threads a run took on, answered', () => {
  it('passes when each is resolved or holds the last word from whoever is signed in', async () => {
    // Arrange
    survey(11, 12);
    const asked = threads([
      {id: 11, latestBy: 'me'},
      {id: 12, resolved: true},
    ]);

    // Act
    const outcome = await judge(asked, {stage: 'answered'});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toMatchObject({listed: 2, answered: 2});
  });

  it('fails naming the threads where the reviewer still has the last word', async () => {
    // Arrange
    survey(11, 12);
    const asked = threads([{id: 11, latestBy: 'me'}, {id: 12}]);

    // Act
    const outcome = await judge(asked, {stage: 'answered'});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('1 of the 2');
    expect(outcome.message).toContain(address(12));
    expect(outcome.message).not.toContain(address(11));
  });

  it('is not judged before a person has approved the phase, where the loop says it waits for that', async () => {
    // Arrange
    survey(11);
    const options = {stage: 'answered', afterApproval: true};
    const approved = [{id: 1, by: 'chris'}];

    // Act
    const before = await judge(threads([{id: 11}]), options);
    const after = await judge(
      threads([{id: 11}]),
      options,
      OPEN_VIEW,
      approved
    );

    // Assert
    expect(before.pass).toBe(true);
    expect(before.message).toContain('has not approved this phase');
    expect(before.ran).toEqual([]);
    expect(after.pass).toBe(false);
    expect(after.message).toContain('still wait for an answer');
  });

  it('passes over a thread that arrived after the survey, and says it is there', async () => {
    // Arrange
    survey(11);
    const asked = threads([{id: 11, latestBy: 'me'}, {id: 13}]);

    // Act
    const outcome = await judge(asked, {stage: 'answered'});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('arrived after this run took stock');
    expect(outcome.message).toContain(address(13));
  });
});

describe('review threads that cannot be read', () => {
  it('says there is no pull request, and asks nothing more', async () => {
    // Arrange
    survey();
    const none = says('no pull requests found for branch "feature"', 1);

    // Act
    const outcome = await judge(threads([]), {}, none);

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('has no pull request');
    expect(outcome.ran).toEqual([VIEW]);
  });

  it('is not judged when the tool is not signed in', async () => {
    // Arrange
    survey();
    const asked = says('To get started with GitHub CLI, run: gh auth login', 4);

    // Act
    const outcome = await judge(asked);

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('not signed in');
  });

  it('is not judged when there are more threads than it reads', async () => {
    // Arrange
    survey(11);

    // Act
    const outcome = await judge(threads([{id: 11}], true));

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('more than 100 review threads');
  });

  it('runs the command the loop gives it, with the number put in', async () => {
    // Arrange
    survey();
    const options = {threads: {command: 'x threads {number}'}};

    // Act
    const outcome = await judge(threads([]), options);

    // Assert
    expect(outcome.ran).toEqual([VIEW, 'x threads 7']);
  });

  it('refuses a stage it does not know', async () => {
    // Act
    const outcome = await judge(threads([]), {stage: 'done'});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('"listed" or "answered"');
  });
});
