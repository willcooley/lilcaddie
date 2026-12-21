import {provideHttpClient} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {Router} from '@angular/router';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {ClubhouseApi} from './clubhouse_api.js';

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
let server: HttpTestingController;

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  api = TestBed.inject(ClubhouseApi);
  server = TestBed.inject(HttpTestingController);
});

afterEach(() => {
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
    expect(api.signedIn()).toBe(true);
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
    expect(request.request.method).toBe('POST');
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
    expect(request.request.urlWithParams).toBe('/api/session');
    expect(request.request.body).toEqual({key});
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
    const before = api.caller();

    // Act
    const asked = api.session();

    // Assert
    const request = server.expectOne('/api/session');
    expect(request.request.method).toBe('GET');
    request.flush(MEMBER);
    expect(await asked).toEqual({
      way: 'company',
      caller: {role: 'member', name: 'Ada Lovelace', account: false},
    });
    expect(before).toBeNull();
    expect(api.caller()).toEqual({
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
    expect(api.caller()).toEqual({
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
    expect(api.caller()).toBeNull();
  });

  it('does not take a named caller as proof that a session is held', async () => {
    // Arrange
    const asked = api.session();

    // Act
    server.expectOne('/api/session').flush(MEMBER);

    // Assert
    await asked;
    expect(api.signedIn()).toBe(false);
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
    expect(api.caller()).toBeNull();
  });

  it('forgets the caller, and shows the sign-in page in place of the page asked for, where a later call is refused with status 401', async () => {
    // Arrange
    const shown = vi
      .spyOn(TestBed.inject(Router), 'navigateByUrl')
      .mockResolvedValue(true);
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
    expect(api.caller()).toBeNull();
    expect(api.signedIn()).toBe(false);
    expect(shown.mock.calls).toEqual([
      ['/sign-in', {skipLocationChange: true}],
    ]);
  });

  it('keeps the caller, and shows no sign-in page, where the very first call that needs a session is refused with status 403', async () => {
    // Arrange
    const reason = 'Only an administrator may see the projects.';
    const shown = vi
      .spyOn(TestBed.inject(Router), 'navigateByUrl')
      .mockResolvedValue(true);
    const known = api.session();
    server.expectOne('/api/session').flush(MEMBER);
    await known;

    // Act
    const asked = api.projects();

    // Assert
    server.expectOne('/api/projects').flush({reason}, NOT_ALLOWED);
    await expect(asked).rejects.toThrow(reason);
    expect(api.signedIn()).toBe(true);
    expect(api.caller()).toEqual({
      role: 'member',
      name: 'Ada Lovelace',
      account: false,
    });
    expect(shown.mock.calls).toEqual([]);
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
    expect(request.request.method).toBe('GET');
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
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({name: 'Shop'});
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
    expect(request.request.method).toBe('GET');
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
      expect(request.request.method).toBe('POST');
      expect(request.request.urlWithParams).toBe(address);
      expect(request.request.body).toEqual(body);
      request.flush(null, answer);
      await expect(asked).resolves.toBeUndefined();
    }
  );
});
