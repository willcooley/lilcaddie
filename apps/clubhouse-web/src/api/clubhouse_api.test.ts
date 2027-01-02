import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';

import {StandInServer} from '../testing/server.js';

import {ClubhouseApi, problemText, type Standing} from './clubhouse_api.js';

const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const NOT_ALLOWED = {status: 403, statusText: 'Forbidden'};
const NO_CONTENT = {status: 204, statusText: 'No Content'};
const NOT_UNDERSTOOD =
  'The server gave an answer this page does not understand.';

/** What the server answers `GET /api/session` with once a member signed in with a company account. */
const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};

let api: ClubhouseApi;
let server: StandInServer;
/** Told each time the page is to show the sign-in page. */
let needSignIn: Mock<() => void>;

beforeEach(() => {
  needSignIn = vi.fn();
  api = new ClubhouseApi(needSignIn);
  server = new StandInServer(() => null);
});

afterEach(() => {
  vi.restoreAllMocks();
  server.verify();
});

describe('ClubhouseApi', () => {
  it('gives the repositories the server lists', async () => {
    // Arrange
    const list = {
      role: 'reader',
      repositories: [
        {
          name: 'shop',
          checkouts: [
            {
              id: 'c1',
              level: 'results',
              lastRecordAt: '2026-03-01T11:00:00.000Z',
              revoked: false,
            },
          ],
        },
      ],
      projects: null,
      next: null,
    };

    // Act
    const asked = api.checkouts();

    // Assert
    server.expectOne('/api/checkouts').flush(list);
    expect(await asked).toEqual(list);
  });

  it('gives a member the checkouts of their own projects, with the count of those projects', async () => {
    // Arrange
    const list = {
      role: 'member',
      repositories: [
        {
          name: 'shop',
          checkouts: [
            {
              id: 'c1',
              level: 'results',
              lastRecordAt: '2026-03-01T11:00:00.000Z',
              revoked: false,
            },
          ],
        },
      ],
      projects: 1,
      next: null,
    };

    // Act
    const asked = api.checkouts();

    // Assert
    server.expectOne('/api/checkouts').flush(list);
    expect(await asked).toEqual(list);
  });

  it('gives a member who is named in no project a count of 0 projects', async () => {
    // Arrange
    const list = {role: 'member', repositories: [], projects: 0, next: null};

    // Act
    const asked = api.checkouts();

    // Assert
    server.expectOne('/api/checkouts').flush(list);
    expect(await asked).toEqual(list);
  });

  it('refuses a count of projects that is no number', async () => {
    // Arrange
    const wrong = {
      role: 'reader',
      repositories: [],
      projects: 'none',
      next: null,
    };

    // Act
    const asked = api.checkouts();

    // Assert
    server.expectOne('/api/checkouts').flush(wrong);
    await expect(asked).rejects.toThrow(
      'The server gave an answer this page does not understand.'
    );
  });

  it('gives the server’s reason where a signed-in caller is refused with status 403, and keeps them signed in', async () => {
    // Arrange
    const reason = 'Only an administrator may make a link code.';
    const signedIn = api.checkouts();
    server
      .expectOne('/api/checkouts')
      .flush({role: 'reader', repositories: [], projects: null, next: null});
    await signedIn;

    // Act
    const asked = api.makeLinkCode('shop');

    // Assert
    server
      .expectOne('/api/link-codes')
      .flush({reason}, {status: 403, statusText: 'Forbidden'});
    await expect(asked).rejects.toThrow(reason);
    expect(api.stands().signedIn).toBe(true);
  });

  it('refuses an answer of another shape', async () => {
    // Arrange
    const wrong = {
      role: 'reader',
      repositories: 'none',
      projects: null,
      next: null,
    };

    // Act
    const asked = api.checkouts();

    // Assert
    server.expectOne('/api/checkouts').flush(wrong);
    await expect(asked).rejects.toThrow(
      'The server gave an answer this page does not understand.'
    );
  });

  it('refuses a mark it does not know', async () => {
    // Arrange
    const wrong = {mark: 'proven', checkedAt: '2026-03-01T11:00:00.000Z'};

    // Act
    const asked = api.checkAgain('c1', 'r_1');

    // Assert
    const request = server.expectOne('/api/checkouts/c1/runs/r_1/check');
    expect(request.method).toBe('POST');
    request.flush(wrong);
    await expect(asked).rejects.toThrow(
      'The server gave an answer this page does not understand.'
    );
  });

  it('refuses a run in a state it does not know', async () => {
    // Arrange
    const wrong = {
      runs: [
        {
          id: 'r_1',
          checkout: 'c1',
          repository: 'shop',
          loop: 'ship',
          state: 'resting',
          mark: 'verified',
          receivedAt: '2026-03-01T11:00:00.000Z',
          checkedAt: '2026-03-01T11:00:00.000Z',
        },
      ],
      next: null,
    };

    // Act
    const asked = api.runsEverywhere();

    // Assert
    server.expectOne('/api/runs').flush(wrong);
    await expect(asked).rejects.toThrow(
      'The server gave an answer this page does not understand.'
    );
  });

  it('refuses a list of the runs of every checkout that does not say whether a further page follows', async () => {
    // Arrange
    const wrong = {
      runs: [
        {
          id: 'r_1',
          checkout: 'c1',
          repository: 'shop',
          loop: 'ship',
          state: 'completed',
          mark: 'verified',
          receivedAt: '2026-03-01T11:00:00.000Z',
          checkedAt: '2026-03-01T11:00:00.000Z',
        },
      ],
    };

    // Act
    const asked = api.runsEverywhere();

    // Assert
    server.expectOne('/api/runs').flush(wrong);
    await expect(asked).rejects.toThrow(
      'The server gave an answer this page does not understand.'
    );
  });

  it('never puts a key in an address', async () => {
    // Arrange
    const key = 'a-key-made-for-a-test';

    // Act
    const asked = api.signIn(key);

    // Assert
    const request = server.expectOne('/api/session');
    expect(request.url).toBe('/api/session');
    expect(request.body).toEqual({key});
    request.flush({role: 'reader'});
    expect(await asked).toEqual({role: 'reader'});
  });
});

describe('ClubhouseApi, told to wait or that the server is busy', () => {
  it.each([
    [
      'the minutes to wait after too many wrong tries, with status 429',
      {status: 429, statusText: 'Too Many Requests'},
      'Too many wrong tries. Try again in 15 minutes.',
    ],
    [
      'that it is busy with other sign-ins, with status 503',
      {status: 503, statusText: 'Service Unavailable'},
      'The server is busy with other sign-ins. Try again in a moment.',
    ],
  ])(
    'gives the server’s own reason where the server says %s',
    async (_kind, status, reason) => {
      // Arrange
      const asked = api.signIn('a-key-made-for-a-test');

      // Act
      server.expectOne('/api/session').flush({reason}, status);

      // Assert
      await expect(asked).rejects.toThrow(reason);
    }
  );

  it('says to wait a minute where the server says to wait, with status 429, and gives no reason', async () => {
    // Arrange
    const asked = api.signIn('a-key-made-for-a-test');

    // Act
    server
      .expectOne('/api/session')
      .flush(null, {status: 429, statusText: 'Too Many Requests'});

    // Assert
    await expect(asked).rejects.toThrow(
      'The server was asked too often. Wait a minute, then try again.'
    );
  });
});

describe('ClubhouseApi, asked who is signed in', () => {
  it('gives how people sign in and who is signed in as the server says, and holds that caller', async () => {
    // Arrange
    const before = api.stands().caller;

    // Act
    const asked = api.session();

    // Assert
    const request = server.expectOne('/api/session');
    expect(request.method).toBe('GET');
    request.flush(MEMBER);
    expect(await asked).toEqual({
      way: 'company',
      caller: {role: 'member', name: 'Ada Lovelace', account: false},
    });
    expect(before).toBeNull();
    expect(api.stands().caller).toEqual({
      role: 'member',
      name: 'Ada Lovelace',
      account: false,
    });
  });

  it('holds whether an account of the server’s own is signed in, as the server says it', async () => {
    // Arrange
    const answer = {
      way: 'keys',
      caller: {role: 'member', name: 'Ada Example', account: true},
    };

    // Act
    const asked = api.session();

    // Assert
    server.expectOne('/api/session').flush(answer);
    await asked;
    expect(api.stands().caller).toEqual({
      role: 'member',
      name: 'Ada Example',
      account: true,
    });
  });

  it('holds nobody as the caller where the server says nobody is signed in', async () => {
    // Arrange
    const known = api.session();
    server.expectOne('/api/session').flush(MEMBER);
    await known;

    // Act
    const asked = api.session();

    // Assert
    server.expectOne('/api/session').flush({way: 'keys', caller: null});
    expect(await asked).toEqual({way: 'keys', caller: null});
    expect(api.stands().caller).toBeNull();
  });

  it('does not take a named caller as proof that a session is held', async () => {
    // Arrange
    const asked = api.session();

    // Act
    server.expectOne('/api/session').flush(MEMBER);

    // Assert
    await asked;
    expect(api.stands().signedIn).toBe(false);
  });

  it('makes one request for two calls made before the server answers, and gives both the same answer', async () => {
    // Arrange
    const first = api.session();

    // Act
    const second = api.session();

    // Assert
    const requests = server.match('/api/session');
    expect(requests).toHaveLength(1);
    for (const request of requests) request.flush(MEMBER);
    const answers = await Promise.all([first, second]);
    expect(answers).toEqual([
      {
        way: 'company',
        caller: {role: 'member', name: 'Ada Lovelace', account: false},
      },
      {
        way: 'company',
        caller: {role: 'member', name: 'Ada Lovelace', account: false},
      },
    ]);
  });

  it.each([
    ['a way of signing in it does not know', {way: 'other', caller: null}],
    [
      'a role it does not know',
      {
        way: 'company',
        caller: {role: 'owner', name: 'Ada Lovelace', account: false},
      },
    ],
    ['no word of who is signed in', {way: 'keys'}],
    [
      'no word of whether an account of the server’s own is signed in',
      {way: 'keys', caller: {role: 'member', name: 'Ada Example'}},
    ],
  ])('refuses an answer with %s, holding no caller', async (_kind, wrong) => {
    // Arrange
    const asked = api.session();

    // Act
    server.expectOne('/api/session').flush(wrong);

    // Assert
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
    expect(api.stands().caller).toBeNull();
  });

  it('forgets the caller, and shows the sign-in page in place of the page asked for, where a later call is refused with status 401', async () => {
    // Arrange
    const known = api.session();
    server.expectOne('/api/session').flush(MEMBER);
    await known;
    const held = api.checkouts();
    server
      .expectOne('/api/checkouts')
      .flush({role: 'member', repositories: [], projects: 0, next: null});
    await held;

    // Act
    const asked = api.checkouts();

    // Assert
    server.expectOne('/api/checkouts').flush(null, NOT_SIGNED_IN);
    await expect(asked).rejects.toThrow('You need to sign in to see this.');
    expect(api.stands().caller).toBeNull();
    expect(api.stands().signedIn).toBe(false);
    expect(needSignIn).toHaveBeenCalledTimes(1);
  });

  it('keeps the caller, and shows no sign-in page, where the very first call that needs a session is refused with status 403', async () => {
    // Arrange
    const reason = 'Only an administrator may see the projects.';
    const known = api.session();
    server.expectOne('/api/session').flush(MEMBER);
    await known;

    // Act
    const asked = api.projects();

    // Assert
    server.expectOne('/api/projects').flush({reason}, NOT_ALLOWED);
    await expect(asked).rejects.toThrow(reason);
    expect(api.stands().signedIn).toBe(true);
    expect(api.stands().caller).toEqual({
      role: 'member',
      name: 'Ada Lovelace',
      account: false,
    });
    expect(needSignIn).not.toHaveBeenCalled();
  });
});

describe('ClubhouseApi, asked for projects', () => {
  it('gives the projects the server lists, each with its repository names, its people, its latest runs and its reasons for attention', async () => {
    // Arrange
    const list = {
      projects: [
        {
          id: 'p_1',
          name: 'Shop',
          repositories: ['acme/shop', 'tools'],
          people: ['ada@example.com', 'grace@example.com'],
          latestRuns: [
            {
              id: 'r_1',
              checkout: 'c1',
              repository: 'acme/shop',
              loop: 'ship',
              state: 'failed',
              mark: 'verified',
              receivedAt: '2026-03-01T11:00:00.000Z',
              checkedAt: '2026-03-01T11:00:00.000Z',
            },
          ],
          attention: ['a run failed'],
        },
      ],
    };

    // Act
    const asked = api.projects();

    // Assert
    const request = server.expectOne('/api/projects');
    expect(request.method).toBe('GET');
    request.flush(list);
    expect(await asked).toEqual(list);
  });

  it('refuses a list of projects that counts a project’s repositories and people where it should name them', async () => {
    // Arrange
    const wrong = {
      projects: [
        {
          id: 'p_1',
          name: 'Shop',
          repositories: 2,
          people: 3,
          latestRuns: [],
          attention: [],
        },
      ],
    };

    // Act
    const asked = api.projects();

    // Assert
    server.expectOne('/api/projects').flush(wrong);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  it('refuses a list of projects that gives a reason for attention it does not know', async () => {
    // Arrange
    const wrong = {
      projects: [
        {
          id: 'p_1',
          name: 'Shop',
          repositories: ['shop'],
          people: ['ada@example.com'],
          latestRuns: [],
          attention: ['a run is late'],
        },
      ],
    };

    // Act
    const asked = api.projects();

    // Assert
    server.expectOne('/api/projects').flush(wrong);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  it('sends the name of the project to make, and gives the project the server made', async () => {
    // Arrange
    const name = 'Shop';

    // Act
    const asked = api.makeProject(name);

    // Assert
    const request = server.expectOne('/api/projects');
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({name: 'Shop'});
    request.flush({id: 'p_1', name: 'Shop'});
    expect(await asked).toEqual({id: 'p_1', name: 'Shop'});
  });

  it('asks for one project at its own address, an id with a slash written so that it stays one part of it, and gives it with its latest runs and its reasons for attention', async () => {
    // Arrange
    const held = {
      id: 'a/b',
      name: 'Shop',
      repositories: ['acme/shop'],
      people: ['ada@example.com'],
      latestRuns: [
        {
          id: 'r_1',
          checkout: 'c1',
          repository: 'acme/shop',
          loop: 'ship',
          state: 'escalated',
          mark: 'not verified',
          receivedAt: '2026-03-01T11:00:00.000Z',
          checkedAt: '2026-03-01T11:00:00.000Z',
        },
      ],
      attention: [
        'a run is waiting for a person',
        'a run could not be verified',
      ],
    };

    // Act
    const asked = api.project('a/b');

    // Assert
    const request = server.expectOne('/api/projects/a%2Fb');
    expect(request.method).toBe('GET');
    request.flush(held);
    expect(await asked).toEqual(held);
  });

  it.each([
    [
      'adds a repository',
      (): Promise<void> => api.addRepository('a/b', 'acme/shop'),
      '/api/projects/a%2Fb/repositories',
      {name: 'acme/shop'},
    ],
    [
      'removes a repository',
      (): Promise<void> => api.removeRepository('a/b', 'acme/shop'),
      '/api/projects/a%2Fb/repositories/removal',
      {name: 'acme/shop'},
    ],
    [
      'adds a person',
      (): Promise<void> => api.addPerson('a/b', 'ada@example.com'),
      '/api/projects/a%2Fb/people',
      {email: 'ada@example.com'},
    ],
    [
      'removes a person',
      (): Promise<void> => api.removePerson('a/b', 'ada@example.com'),
      '/api/projects/a%2Fb/people/removal',
      {email: 'ada@example.com'},
    ],
  ])(
    '%s by a POST to the project’s own address, the item in the body and not in the address',
    async (_kind, change, address, body) => {
      // Arrange
      const answer = NO_CONTENT;

      // Act
      const asked = change();

      // Assert
      const request = server.expectOne(address);
      expect(request.method).toBe('POST');
      expect(request.url).toBe(address);
      expect(request.body).toEqual(body);
      request.flush(null, answer);
      await expect(asked).resolves.toBeUndefined();
    }
  );
});

describe('ClubhouseApi, asked for tickets', () => {
  it('gives the tickets the server lists, each with its key, title, state, assignee and project, when it changed and its latest run, neither where the server gives none, and the place of the next page', async () => {
    // Arrange
    const withALatestRun = {
      key: 'T-12',
      title: 'Fix the till',
      state: 'in progress',
      assignee: 'ada@example.com',
      assigneeInProject: true,
      project: {id: 'p_1', name: 'Shop'},
      changedAt: '2026-03-02T09:30:00.000Z',
      latestRun: {
        id: 'r_1',
        checkout: 'c1',
        repository: 'acme/shop',
        loop: 'ship',
        state: 'active',
        mark: 'verified',
        receivedAt: '2026-03-01T11:00:00.000Z',
        checkedAt: '2026-03-01T11:00:00.000Z',
      },
    };
    const asAnOlderServerGivesIt = {
      key: 'T-7',
      title: 'Count the stock',
      state: 'open',
      assignee: null,
      assigneeInProject: false,
      project: {id: 'p_2', name: 'Tools'},
    };
    const list = {
      tickets: [withALatestRun, asAnOlderServerGivesIt],
      next: 'p2',
    };

    // Act
    const asked = api.tickets();

    // Assert
    const request = server.expectOne('/api/tickets');
    expect(request.method).toBe('GET');
    request.flush(list);
    expect(await asked).toEqual({
      tickets: [
        withALatestRun,
        {...asAnOlderServerGivesIt, changedAt: null, latestRun: null},
      ],
      next: 'p2',
    });
  });

  it.each([
    [
      'of one project',
      (): Promise<unknown> => api.tickets('p_1'),
      '/api/tickets?project=p_1',
    ],
    [
      'after a place',
      (): Promise<unknown> => api.tickets(undefined, 'p2'),
      '/api/tickets?after=p2',
    ],
    [
      'of one project after a place',
      (): Promise<unknown> => api.tickets('p_1', 'p2'),
      '/api/tickets?project=p_1&after=p2',
    ],
  ])(
    'asks for the tickets %s by the address’s query alone',
    async (_kind, ask, address) => {
      // Arrange
      const none = {tickets: [], next: null};

      // Act
      const asked = ask();

      // Assert
      const request = server.expectOne(address);
      expect(request.method).toBe('GET');
      request.flush(none);
      expect(await asked).toEqual(none);
    }
  );

  it.each([
    [
      'gives a ticket in a state it does not know',
      {
        tickets: [
          {
            key: 'T-12',
            title: 'Fix the till',
            state: 'blocked',
            assignee: null,
            assigneeInProject: false,
            project: {id: 'p_1', name: 'Shop'},
          },
        ],
        next: null,
      },
    ],
    [
      'does not say whether a ticket’s project still names its assignee',
      {
        tickets: [
          {
            key: 'T-12',
            title: 'Fix the till',
            state: 'open',
            assignee: 'ada@example.com',
            project: {id: 'p_1', name: 'Shop'},
          },
        ],
        next: null,
      },
    ],
    ['does not say whether a further page follows', {tickets: []}],
    ['gives no tickets', {next: null}],
    ['gives tickets that are no list', {tickets: 'none', next: null}],
    ['gives the place of the next page as a number', {tickets: [], next: 7}],
  ])('refuses a list of tickets that %s', async (_kind, wrong) => {
    // Arrange
    const answer = wrong;

    // Act
    const asked = api.tickets();

    // Assert
    server.expectOne('/api/tickets').flush(answer);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  /** A list of one ticket of the project Shop whose key is `key`, with no further page. */
  const listOfOneKeyed = (key: string): object => ({
    tickets: [
      {
        key,
        title: 'Fix the till',
        state: 'open',
        assignee: null,
        assigneeInProject: false,
        project: {id: 'p_1', name: 'Shop'},
      },
    ],
    next: null,
  });

  it.each([
    ['has no key', {key: undefined}],
    ['has no title', {title: undefined}],
    ['has a title that is a number', {title: 12}],
    ['has no state', {state: undefined}],
    ['has no assignee, not even nobody', {assignee: undefined}],
    ['has an assignee that is a number', {assignee: 12}],
    [
      'says in a word whether its project names its assignee',
      {assigneeInProject: 'no'},
    ],
    ['has no project', {project: undefined}],
    ['has a project that is its name alone', {project: 'Shop'}],
    ['has a project without a name', {project: {id: 'p_1'}}],
    ['has a project without an id', {project: {name: 'Shop'}}],
  ])('refuses a list of tickets whose ticket %s', async (_kind, wrong) => {
    // Arrange
    const answer = {
      tickets: [
        {
          key: 'T-12',
          title: 'Fix the till',
          state: 'open',
          assignee: null,
          assigneeInProject: false,
          project: {id: 'p_1', name: 'Shop'},
          ...wrong,
        },
      ],
      next: null,
    };

    // Act
    const asked = api.tickets();

    // Assert
    server.expectOne('/api/tickets').flush(answer);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  it.each([
    ['the first a server makes', 'T-1'],
    ['the highest a key names', 'T-999999999'],
  ])('takes as a ticket’s key %s, %s', async (_kind, key) => {
    // Arrange
    const list = listOfOneKeyed(key);

    // Act
    const asked = api.tickets();

    // Assert
    server.expectOne('/api/tickets').flush(list);
    expect(await asked).toEqual({
      tickets: [
        {
          key,
          title: 'Fix the till',
          state: 'open',
          assignee: null,
          assigneeInProject: false,
          project: {id: 'p_1', name: 'Shop'},
          changedAt: null,
          latestRun: null,
        },
      ],
      next: null,
    });
  });

  it.each([
    ['a number above 999,999,999', 'T-1000000000'],
    ['the number 0', 'T-0'],
    ['a number with a leading zero', 'T-012'],
    ['no number', 'T-'],
    ['a small t', 't-12'],
    ['a number that is not whole', 'T-1.5'],
    ['words after its number', 'T-12 and more'],
    ['words before its T', 'xT-12'],
  ])(
    'refuses a list of tickets that gives a ticket a key with %s, %s',
    async (_kind, key) => {
      // Arrange
      const answer = listOfOneKeyed(key);

      // Act
      const asked = api.tickets();

      // Assert
      server.expectOne('/api/tickets').flush(answer);
      await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
    }
  );

  it('sends the project, the title and the description of the ticket to make, and gives the key the server gave it', async () => {
    // Arrange
    const made = {key: 'T-13'};

    // Act
    const asked = api.makeTicket(
      'p_2',
      'Oil the hinges',
      'The back door squeaks.\nUse the thin oil.'
    );

    // Assert
    const request = server.expectOne('/api/tickets');
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({
      project: 'p_2',
      title: 'Oil the hinges',
      description: 'The back door squeaks.\nUse the thin oil.',
    });
    request.flush(made);
    expect(await asked).toEqual(made);
  });

  it('refuses an answer to making a ticket that gives a key no ticket has', async () => {
    // Arrange
    const wrong = {key: 'thirteen'};

    // Act
    const asked = api.makeTicket('p_2', 'Oil the hinges', '');

    // Assert
    server.expectOne('/api/tickets').flush(wrong);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  it('refuses an answer to making a ticket that gives no key', async () => {
    // Arrange
    const wrong = {id: 13};

    // Act
    const asked = api.makeTicket('p_2', 'Oil the hinges', '');

    // Assert
    server.expectOne('/api/tickets').flush(wrong);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  it.each([
    [
      'status 400',
      {status: 400, statusText: 'Bad Request'},
      'A ticket’s title has 1 to 200 characters, on one line.',
    ],
    [
      'status 409',
      {status: 409, statusText: 'Conflict'},
      'This project already holds 5,000 tickets, the most it keeps.',
    ],
    [
      'status 413',
      {status: 413, statusText: 'Payload Too Large'},
      'A ticket is sent in at most 64 KiB.',
    ],
  ])(
    'gives the server’s reason where making a ticket is refused with %s',
    async (_kind, status, reason) => {
      // Arrange
      const refusal = {reason};

      // Act
      const asked = api.makeTicket('p_2', 'Oil the hinges', '');

      // Assert
      server.expectOne('/api/tickets').flush(refusal, status);
      await expect(asked).rejects.toThrow(reason);
    }
  );

  it('asks for one ticket at its own address, and gives it with its description, who made it and when, its version and its runs', async () => {
    // Arrange
    const held = {
      key: 'T-12',
      title: 'Fix the till',
      description: 'It adds wrongly.\nSee the receipt.',
      state: 'done',
      assignee: 'linus@example.com',
      assigneeInProject: false,
      project: {id: 'p_1', name: 'Shop'},
      madeBy: 'grace@example.com',
      madeAt: '2026-03-01T11:00:00.000Z',
      changedAt: '2026-03-02T09:30:00.000Z',
      version: 3,
      runs: [
        {
          id: 'r_1',
          checkout: 'c1',
          repository: 'acme/shop',
          loop: 'ship',
          state: 'failed',
          mark: 'verified',
          receivedAt: '2026-03-01T11:00:00.000Z',
          checkedAt: '2026-03-01T11:00:00.000Z',
        },
      ],
    };

    // Act
    const asked = api.ticket('T-12');

    // Assert
    const request = server.expectOne('/api/tickets/T-12');
    expect(request.method).toBe('GET');
    request.flush(held);
    expect(await asked).toEqual({...held, latestRun: null});
  });

  it('asks for a ticket at one address whatever its key holds, a slash and a space in it encoded', async () => {
    // Arrange
    const key = 'T-1/2 3';

    // Act
    const asked = api.ticket(key);

    // Assert
    const request = server.expectOne('/api/tickets/T-1%2F2%203');
    expect(request.method).toBe('GET');
    request.flush(
      {reason: 'No such ticket.'},
      {status: 404, statusText: 'Not Found'}
    );
    await expect(asked).rejects.toThrow();
  });

  it.each([
    ['gives no version', {version: undefined}],
    ['gives a version that is no whole number', {version: 'three'}],
    ['gives the version 0', {version: 0}],
    ['gives a version below 0', {version: -1}],
    ['gives a version that is a number and not whole', {version: 1.5}],
    ['gives a version in a text', {version: '3'}],
    ['gives no description', {description: undefined}],
    ['gives a description that is a number', {description: 5}],
    ['does not say who made it', {madeBy: undefined}],
    ['says who made it by a number', {madeBy: 5}],
    ['does not say when it was made', {madeAt: undefined}],
    ['says it was made at what is no time', {madeAt: 'yesterday'}],
    ['does not say when it was last changed', {changedAt: undefined}],
    ['says it was last changed at what is no time', {changedAt: 'today'}],
    ['gives no runs', {runs: undefined}],
    ['gives runs that are no list', {runs: 'none'}],
    [
      'gives a run without its repository',
      {
        runs: [
          {
            id: 'r_1',
            checkout: 'c1',
            loop: 'ship',
            state: 'failed',
            mark: 'signed',
            receivedAt: '2026-03-01T11:00:00.000Z',
            checkedAt: '2026-03-01T11:00:00.000Z',
          },
        ],
      },
    ],
    [
      'gives a run with a mark it does not know',
      {
        runs: [
          {
            id: 'r_1',
            checkout: 'c1',
            repository: 'acme/shop',
            loop: 'ship',
            state: 'failed',
            mark: 'trusted',
            receivedAt: '2026-03-01T11:00:00.000Z',
            checkedAt: '2026-03-01T11:00:00.000Z',
          },
        ],
      },
    ],
  ])('refuses a ticket that %s', async (_kind, wrong) => {
    // Arrange
    const answer = {
      key: 'T-12',
      title: 'Fix the till',
      description: '',
      state: 'open',
      assignee: null,
      assigneeInProject: false,
      project: {id: 'p_1', name: 'Shop'},
      madeBy: 'grace@example.com',
      madeAt: '2026-03-01T11:00:00.000Z',
      changedAt: '2026-03-01T11:00:00.000Z',
      version: 1,
      runs: [],
      ...wrong,
    };

    // Act
    const asked = api.ticket('T-12');

    // Assert
    server.expectOne('/api/tickets/T-12').flush(answer);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  it.each([
    [
      'changes a ticket, with the version it was read at',
      (): Promise<void> =>
        api.changeTicket('T-12', {
          version: 3,
          title: 'Mend the till',
          description: 'New words.',
          state: 'done',
        }),
      '/api/tickets/T-12',
      {
        version: 3,
        title: 'Mend the till',
        description: 'New words.',
        state: 'done',
      },
    ],
    [
      'assigns a ticket to an address',
      (): Promise<void> => api.assignTicket('T-12', 'grace@example.com'),
      '/api/tickets/T-12/assignee',
      {email: 'grace@example.com'},
    ],
    [
      'assigns a ticket to nobody',
      (): Promise<void> => api.assignTicket('T-12', null),
      '/api/tickets/T-12/assignee',
      {email: null},
    ],
    [
      'deletes a ticket, saying nothing in the body',
      (): Promise<void> => api.deleteTicket('T-12'),
      '/api/tickets/T-12/deletion',
      {},
    ],
    [
      'adds a run to a ticket by its checkout and its id',
      (): Promise<void> => api.addRunToTicket('T-12', 'c1', 'r_2'),
      '/api/tickets/T-12/runs',
      {checkout: 'c1', run: 'r_2'},
    ],
    [
      'removes a run from a ticket by its checkout and its id',
      (): Promise<void> => api.removeRunFromTicket('T-12', 'c1', 'r_2'),
      '/api/tickets/T-12/runs/removal',
      {checkout: 'c1', run: 'r_2'},
    ],
  ])(
    '%s by a POST to the ticket’s own address, which the server answers with nothing to read',
    async (_kind, change, address, body) => {
      // Arrange
      const answer = NO_CONTENT;

      // Act
      const asked = change();

      // Assert
      const request = server.expectOne(address);
      expect(request.method).toBe('POST');
      expect(request.url).toBe(address);
      expect(request.body).toEqual(body);
      request.flush(null, answer);
      await expect(asked).resolves.toBeUndefined();
    }
  );

  it('gives the server’s reason where a change to a ticket is refused with status 409, as made on a version that is no longer the ticket’s', async () => {
    // Arrange
    const reason =
      'Somebody changed this ticket after you opened it. Load it again, then make your change.';

    // Act
    const asked = api.changeTicket('T-12', {
      version: 3,
      title: 'Mend the till',
      description: '',
      state: 'open',
    });

    // Assert
    server
      .expectOne('/api/tickets/T-12')
      .flush({reason}, {status: 409, statusText: 'Conflict'});
    await expect(asked).rejects.toThrow(reason);
  });

  it.each([
    [
      'exactly 1,000 characters, the longest it keeps',
      1_000,
      'r'.repeat(1_000),
    ],
    [
      '1,001 characters, which it drops for its own sentence',
      1_001,
      'The server did not accept what was typed. Change it, then try again.',
    ],
  ])(
    'says of a change refused with status 400 and a reason of %s',
    async (_kind, length, said) => {
      // Arrange
      const reason = 'r'.repeat(length);

      // Act
      const asked = api.changeTicket('T-12', {
        version: 3,
        title: 'Mend the till',
        description: '',
        state: 'open',
      });

      // Assert
      server
        .expectOne('/api/tickets/T-12')
        .flush({reason}, {status: 400, statusText: 'Bad Request'});
      await expect(asked).rejects.toHaveProperty('message', said);
    }
  );

  it('asks which runs can be added to a ticket at the ticket’s own address, and gives them', async () => {
    // Arrange
    const addable = {
      runs: [
        {
          id: 'r_9',
          checkout: 'c3',
          repository: 'acme/shop',
          loop: 'ship',
          state: 'completed',
          mark: 'signed',
          receivedAt: '2026-03-01T11:00:00.000Z',
          checkedAt: '2026-03-01T11:00:00.000Z',
        },
      ],
    };

    // Act
    const asked = api.addableRuns('T-12');

    // Assert
    const request = server.expectOne('/api/tickets/T-12/runs/addable');
    expect(request.method).toBe('GET');
    request.flush(addable);
    expect(await asked).toEqual(addable);
  });

  it('refuses a list of the runs that can be added that names a run without its checkout', async () => {
    // Arrange
    const wrong = {
      runs: [
        {
          id: 'r_9',
          repository: 'acme/shop',
          loop: 'ship',
          state: 'completed',
          mark: 'signed',
          receivedAt: '2026-03-01T11:00:00.000Z',
          checkedAt: '2026-03-01T11:00:00.000Z',
        },
      ],
    };

    // Act
    const asked = api.addableRuns('T-12');

    // Assert
    server.expectOne('/api/tickets/T-12/runs/addable').flush(wrong);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });
});

describe('ClubhouseApi, asked for the runs that can be added to a ticket', () => {
  it.each([
    ['gives no runs', {}],
    ['gives runs that are no list', {runs: 'none'}],
  ])('refuses an answer that %s', async (_kind, wrong) => {
    // Arrange
    const answer = wrong;

    // Act
    const asked = api.addableRuns('T-12');

    // Assert
    server.expectOne('/api/tickets/T-12/runs/addable').flush(answer);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });
});

describe('ClubhouseApi, asked for a run and its tickets', () => {
  it('gives with a run the key and title of each ticket it is on', async () => {
    // Arrange
    const held = {
      id: 'r_1',
      loop: 'ship',
      level: 'results',
      state: 'completed',
      mark: 'verified',
      receivedAt: '2026-03-01T11:00:00.000Z',
      checkedAt: '2026-03-01T11:00:00.000Z',
      phases: [],
      tickets: [
        {key: 'T-3', title: 'Count the stock'},
        {key: 'T-12', title: 'Fix the till'},
      ],
    };

    // Act
    const asked = api.run('c1', 'r_1');

    // Assert
    server.expectOne('/api/checkouts/c1/runs/r_1').flush(held);
    expect(await asked).toEqual(held);
  });

  it('gives a run no tickets where the server gives none with it', async () => {
    // Arrange
    const held = {
      id: 'r_1',
      loop: 'ship',
      level: 'results',
      state: 'completed',
      mark: 'verified',
      receivedAt: '2026-03-01T11:00:00.000Z',
      checkedAt: '2026-03-01T11:00:00.000Z',
      phases: [],
    };

    // Act
    const asked = api.run('c1', 'r_1');

    // Assert
    server.expectOne('/api/checkouts/c1/runs/r_1').flush(held);
    expect(await asked).toEqual({...held, tickets: []});
  });

  it.each([
    ['by a key no ticket has', [{key: 'three', title: 'Count the stock'}]],
    ['with a title that is a number', [{key: 'T-3', title: 3}]],
    ['in what is no list', 'T-3'],
  ])('refuses a run that names the tickets it is on %s', async (_kind, on) => {
    // Arrange
    const wrong = {
      id: 'r_1',
      loop: 'ship',
      level: 'results',
      state: 'completed',
      mark: 'verified',
      receivedAt: '2026-03-01T11:00:00.000Z',
      checkedAt: '2026-03-01T11:00:00.000Z',
      phases: [],
      tickets: on,
    };

    // Act
    const asked = api.run('c1', 'r_1');

    // Assert
    server.expectOne('/api/checkouts/c1/runs/r_1').flush(wrong);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  it('refuses a run that names a ticket it is on without its title', async () => {
    // Arrange
    const wrong = {
      id: 'r_1',
      loop: 'ship',
      level: 'results',
      state: 'completed',
      mark: 'verified',
      receivedAt: '2026-03-01T11:00:00.000Z',
      checkedAt: '2026-03-01T11:00:00.000Z',
      phases: [],
      tickets: [{key: 'T-3'}],
    };

    // Act
    const asked = api.run('c1', 'r_1');

    // Assert
    server.expectOne('/api/checkouts/c1/runs/r_1').flush(wrong);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });
});

describe('ClubhouseApi, asked for the documents of a run', () => {
  const held = {
    receivedAt: '2026-03-01T11:00:00.000Z',
    documents: [{file: 'docs/a b&c.md', bytes: 7}],
    leftOut: [{file: 'docs/big.md', why: 'size'}],
  };

  it('gives what the server holds of them', async () => {
    // Arrange: the server answers below.

    // Act
    const asked = api.documentsOf('c1', 'r_1');

    // Assert
    server.expectOne('/api/checkouts/c1/runs/r_1/documents').flush(held);
    expect(await asked).toEqual(held);
  });

  it.each([
    ['of a size below nothing', {...held, documents: [{file: 'a', bytes: -1}]}],
    [
      'left out for a reason it does not know',
      {...held, leftOut: [{file: 'a', why: 'dull'}]},
    ],
    ['received at no time it can read', {...held, receivedAt: 'yesterday'}],
  ])('refuses documents %s', async (_kind, wrong) => {
    // Arrange: the answer is in the table.

    // Act
    const asked = api.documentsOf('c1', 'r_1');

    // Assert
    server.expectOne('/api/checkouts/c1/runs/r_1/documents').flush(wrong);
    await expect(asked).rejects.toThrow(NOT_UNDERSTOOD);
  });

  it('asks for the text of one by its file, whatever its name holds', async () => {
    // Arrange
    const text = {file: 'docs/a b&c.md', text: '# Plan'};

    // Act
    const asked = api.documentText('c1', 'r_1', 'docs/a b&c.md');

    // Assert
    server
      .expectOne(
        '/api/checkouts/c1/runs/r_1/documents/text?file=docs%2Fa+b%26c.md'
      )
      .flush(text);
    expect(await asked).toEqual(text);
  });
});

describe('ClubhouseApi, watched for who is signed in', () => {
  it('tells a watcher each time the server says something new, and no more once it stops watching', async () => {
    // Arrange
    const stood: Standing[] = [];
    const unwatch = api.watch(() => {
      stood.push(api.stands());
    });
    const asked = api.session();
    server.expectOne('/api/session').flush(MEMBER);
    await asked;

    // Act
    unwatch();

    // Assert
    const later = api.session();
    server.expectOne('/api/session').flush({way: 'company', caller: null});
    await later;
    expect(stood).toEqual([{signedIn: false, ...MEMBER}]);
  });

  it('gives the same object until the server says something new', async () => {
    // Arrange
    const first = api.projects();
    server.expectOne('/api/projects').flush({projects: []});
    await first;
    const before = api.stands();

    // Act
    const second = api.projects();

    // Assert
    server.expectOne('/api/projects').flush({projects: []});
    await second;
    expect(before.signedIn).toBe(true);
    expect(api.stands()).toBe(before);
  });
});

describe('ClubhouseApi, sending a request', () => {
  /** Made up for these tests; its last characters are ones a cookie holds encoded. */
  const TOKEN = 'made-up-token=/';
  const FORGERY_HEADER = 'X-XSRF-TOKEN';

  const forgetTheToken = (): void => {
    document.cookie = 'XSRF-TOKEN=; max-age=0';
    document.cookie = 'other=; max-age=0';
  };

  beforeEach(() => {
    document.cookie = 'other=XSRF-TOKEN';
    document.cookie = `XSRF-TOKEN=${encodeURIComponent(TOKEN)}`;
  });

  afterEach(forgetTheToken);

  it.each([
    [
      'a change',
      (): Promise<unknown> => api.addPerson('p_1', 'ada@example.com'),
      '/api/projects/p_1/people',
    ],
    [
      'signing in',
      (): Promise<unknown> =>
        api.signInWithPassword('ada@example.com', 'some made up words'),
      '/api/session',
    ],
    ['signing out', (): Promise<unknown> => api.signOut(), '/api/session'],
  ])(
    'gives the server’s token against forged requests back in a header with %s',
    async (_kind, ask, address) => {
      // Act
      const asked = ask();

      // Assert
      const request = server.expectOne(address);
      expect(request.headers.get(FORGERY_HEADER)).toBe(TOKEN);
      request.error();
      await expect(asked).rejects.toThrow();
    }
  );

  it('sends no token where it only reads', async () => {
    // Act
    const asked = api.projects();

    // Assert
    const request = server.expectOne('/api/projects');
    expect(request.headers.has(FORGERY_HEADER)).toBe(false);
    request.flush({projects: []});
    await asked;
  });

  it('sends a change without the header where the server handed out no token', async () => {
    // Arrange
    forgetTheToken();

    // Act
    const asked = api.makeProject('Shop');

    // Assert
    const request = server.expectOne('/api/projects');
    expect(request.headers.has(FORGERY_HEADER)).toBe(false);
    request.flush({id: 'p_1', name: 'Shop'});
    await asked;
  });

  it('says a body is JSON, and only where it sends one', async () => {
    // Act
    const read = api.projects();
    const made = api.makeProject('Shop');

    // Assert
    const reading = server.expectOne({method: 'GET', url: '/api/projects'});
    const making = server.expectOne({method: 'POST', url: '/api/projects'});
    expect([
      reading.headers.get('Content-Type'),
      making.headers.get('Content-Type'),
    ]).toEqual([null, 'application/json']);
    reading.flush({projects: []});
    making.flush({id: 'p_1', name: 'Shop'});
    await Promise.all([read, made]);
  });
});

describe('ClubhouseApi, where no answer comes that it can read', () => {
  const NO_ANSWER =
    'The server did not answer. Check that you can reach it, then try again.';

  it('says the server did not answer where it cannot be reached', async () => {
    // Arrange
    const asked = api.projects();

    // Act
    server.expectOne('/api/projects').error();

    // Assert
    await expect(asked).rejects.toThrow(NO_ANSWER);
  });

  it('waits 30 seconds for an answer, and then says the server did not answer', async () => {
    // Arrange
    vi.useFakeTimers();
    // The browser's own keeps to a clock the test cannot move.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(limit => {
      const giving = new AbortController();
      setTimeout(() => {
        giving.abort(new DOMException('Timed out', 'TimeoutError'));
      }, limit);
      return giving.signal;
    });
    let failure: unknown = null;
    const asked = api.projects().catch((error: unknown) => {
      failure = error;
    });

    // Act
    await vi.advanceTimersByTimeAsync(29_999);
    const beforeTheLimit = failure;
    await vi.advanceTimersByTimeAsync(1);

    // Assert
    await asked;
    expect(beforeTheLimit).toBeNull();
    expect(problemText(failure)).toBe(NO_ANSWER);
  });

  it.each([
    ['with status 200', undefined, NOT_UNDERSTOOD],
    [
      'with status 502, as something between the page and the server does',
      {status: 502, statusText: 'Bad Gateway'},
      'The server could not do this. Try again, and tell whoever runs it if it keeps happening.',
    ],
  ])(
    'says what is wrong where the answer is no JSON, %s',
    async (_kind, status, says) => {
      // Arrange
      vi.stubGlobal('fetch', () =>
        Promise.resolve(new Response('<h1>Elsewhere</h1>', status))
      );

      // Act
      const asked = api.projects();

      // Assert
      await expect(asked).rejects.toThrow(says);
    }
  );
});
