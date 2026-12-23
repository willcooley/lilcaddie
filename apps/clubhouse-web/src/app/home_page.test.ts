import {afterEach, describe, expect, it} from 'vitest';

import {openPage, type OpenPage} from '../testing/page.js';
import {textsOf} from '../testing/page_parts.js';

const NOT_SIGNED_IN = {status: 401, statusText: 'Unauthorized'};
const TOO_MANY_REQUESTS = {status: 429, statusText: 'Too Many Requests'};

const ADMINISTRATOR = {
  way: 'company',
  caller: {role: 'administrator', name: 'Grace Hopper', account: false},
};
const MEMBER = {
  way: 'company',
  caller: {role: 'member', name: 'Ada Lovelace', account: false},
};
const READER = {
  way: 'keys',
  caller: {role: 'reader', name: null, account: false},
};
const NOBODY = {way: 'keys', caller: null};

const WHO_IS_SIGNED_IN = {method: 'GET', url: '/api/session'};
const NO_TICKETS = {tickets: [], next: null};
const NO_PROJECTS = {projects: []};
const NO_CHECKOUTS = {
  role: 'reader',
  repositories: [],
  projects: null,
  next: null,
};

let page: OpenPage;

afterEach(() => {
  page.server.verify();
});

const answerTheBoard = async (): Promise<void> => {
  await page.answer('/api/tickets', NO_TICKETS);
  await page.answer('/api/projects', NO_PROJECTS);
};

const headings = (): string[] => textsOf(page.root, 'h1');
const currentAreas = (): string[] =>
  textsOf(page.root, 'aside nav a[aria-current=page]');

describe('the home address', () => {
  it.each([
    ['an administrator', ADMINISTRATOR],
    ['a member', MEMBER],
  ])('shows %s the Board', async (_who, session) => {
    // Arrange
    const {length} = window.history;

    // Act
    page = await openPage('/', {session});

    // Assert
    await answerTheBoard();
    expect(headings()).toEqual(['Board']);
    expect(document.title).toBe('Board – Clubhouse');
    expect(window.location.pathname).toBe('/board');
    expect(currentAreas()).toEqual(['Board']);
    // Back leads out of Clubhouse, and not to the address that would lead here again.
    expect(window.history).toHaveLength(length);
  });

  it('shows the reader key the Repositories page', async () => {
    // Act
    page = await openPage('/', {session: READER});

    // Assert
    await page.answer('/api/checkouts', NO_CHECKOUTS);
    expect(headings()).toEqual(['Repositories']);
    expect(window.location.pathname).toBe('/repositories');
    expect(currentAreas()).toEqual(['Repositories']);
  });

  it('says it is opening, in the page’s one main heading, until the server says who is signed in', async () => {
    // Act
    page = await openPage('/', {session: null});

    // Assert
    const before = headings();
    await page.answer(WHO_IS_SIGNED_IN, READER);
    await page.answer('/api/checkouts', NO_CHECKOUTS);
    expect(before).toEqual(['Opening Clubhouse']);
  });

  it('shows the Repositories page, still at the home address, where the server does not say who is signed in', async () => {
    // Arrange
    page = await openPage('/', {session: null});

    // Act
    await page.answer(WHO_IS_SIGNED_IN, null, TOO_MANY_REQUESTS);

    // Assert
    page.says(READER);
    await page.answer('/api/checkouts', NO_CHECKOUTS);
    expect(headings()).toEqual(['Repositories']);
    expect(document.title).toBe('Repositories – Clubhouse');
    expect(window.location.pathname).toBe('/');
    expect(currentAreas()).toEqual(['Repositories']);
  });

  it('shows the sign-in page where nobody is signed in', async () => {
    // Act
    page = await openPage('/', {session: NOBODY});

    // Assert
    await page.answer('/api/checkouts', null, NOT_SIGNED_IN);
    expect(headings()).toEqual(['Sign in']);
    expect(window.location.pathname).toBe('/');
  });

  it('asks who is signed in exactly once on the first load by an administrator', async () => {
    // Arrange
    page = await openPage('/', {session: null});
    const asked = page.server.requests();

    // Act
    await page.answer(WHO_IS_SIGNED_IN, ADMINISTRATOR);

    // Assert
    await answerTheBoard();
    expect(asked).toEqual(['GET /api/session']);
    expect(headings()).toEqual(['Board']);
    page.server.expectNone(WHO_IS_SIGNED_IN);
  });

  it('gives the focus to the heading of the page a reader is sent to from another page', async () => {
    // Arrange
    page = await openPage('/set-password', {session: MEMBER});

    // Act
    await page.go('/');

    // Assert
    await answerTheBoard();
    expect(document.activeElement).toBe(page.root.querySelector('h1'));
    expect(headings()).toEqual(['Board']);
  });

  it('gives the focus to the heading of the Repositories page shown in its own place', async () => {
    // Arrange
    page = await openPage('/set-password', {session: NOBODY});

    // Act
    await page.go('/');

    // Assert
    const focused = document.activeElement;
    const heading = page.root.querySelector('h1');
    await page.answer('/api/checkouts', NO_CHECKOUTS);
    expect(focused?.isSameNode(heading)).toBe(true);
    expect(headings()).toEqual(['Repositories']);
  });
});
