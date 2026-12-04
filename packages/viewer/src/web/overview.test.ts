import {describe, expect, it} from 'vitest';

import type {LiveRunView, LiveRunsView} from '../api.js';
import {
  homeSentence,
  liveRunLink,
  liveSentence,
  notListed,
  notRead,
  waitingElsewhere,
  whereToAct,
} from './overview.js';

function entry(overrides: Partial<LiveRunView> = {}): LiveRunView {
  return {
    application: 'shop',
    checkout: 'abc123def456',
    path: '/work/shop.second',
    branch: 'second',
    here: false,
    waiting: false,
    run: {
      id: 'r_aaaaaaaa1',
      loop: 'bugfix',
      goal: 'Cart is empty',
      status: 'active',
      live: true,
      phase: 'fix',
      phaseIndex: 1,
      attempt: 0,
      iteration: 0,
      harness: null,
      reason: null,
      startedAt: '2026-12-03T10:00:00.000Z',
      updatedAt: '2026-12-03T10:05:00.000Z',
      endedAt: null,
      phases: null,
      loopChanged: false,
      tokens: null,
      questions: 0,
      questionsWaiting: 0,
    },
    ...overrides,
  };
}

const view = (overrides: Partial<LiveRunsView> = {}): LiveRunsView => ({
  runs: [],
  more: 0,
  unread: [],
  ...overrides,
});

describe('what the first page says of the runs going everywhere', () => {
  it('says that nothing is going now when no run is live in any checkout', () => {
    // Arrange
    const none = view();

    // Act
    const sentence = liveSentence(none);

    // Assert
    expect(sentence).toBe('Nothing is going now, in any checkout.');
  });

  it('says how many are going and how many of them wait on a person', () => {
    // Arrange
    const three = view({
      runs: [entry({waiting: true}), entry(), entry()],
    });

    // Act
    const sentence = liveSentence(three);

    // Assert
    expect(sentence).toBe('3 runs are going now; 1 waits on you.');
  });

  it('says how many live runs are not listed', () => {
    // Arrange
    const crowded = view({runs: [entry()], more: 3});

    // Act
    const said = notListed(crowded);

    // Assert
    expect(said).toBe('3 more runs are going and are not listed here.');
  });

  it('says nothing of runs not listed when every one is', () => {
    // Arrange
    const all = view({runs: [entry()], more: 0});

    // Act
    const said = notListed(all);

    // Assert
    expect(said).toBeNull();
  });

  it('shows, for a run that waits on a person, the folder in which to act', () => {
    // Arrange
    const held = entry({waiting: true, path: '/work/shop.second'});

    // Act
    const where = whereToAct(held);

    // Assert
    expect(where).toBe('Waiting on you. Act in /work/shop.second');
  });

  it('shows no folder to act in for a run that is working', () => {
    // Arrange
    const working = entry({waiting: false});

    // Act
    const where = whereToAct(working);

    // Assert
    expect(where).toBeNull();
  });

  it('names a checkout that was not read, with why', () => {
    // Arrange
    const unread = {
      application: 'blog',
      path: '/work/blog',
      problem: 'file is not a database',
    };

    // Act
    const said = notRead(unread);

    // Assert
    expect(said).toBe(
      'blog, in /work/blog, could not be read: file is not a database'
    );
  });

  it('opens a chosen run’s page under its own checkout', () => {
    // Arrange
    const chosen = entry({checkout: 'abc123def456'});

    // Act
    const link = liveRunLink(chosen);

    // Assert
    expect(link).toEqual({
      checkout: 'abc123def456',
      hash: '#/runs/r_aaaaaaaa1',
    });
  });
});

describe('what the page’s heading says when runs wait in other checkouts', () => {
  it('counts the runs that wait on a person in a checkout other than this one', () => {
    // Arrange
    const live = view({
      runs: [
        entry({waiting: true}),
        entry({waiting: true}),
        entry({waiting: true, here: true}),
        entry(),
      ],
    });

    // Act
    const elsewhere = waitingElsewhere(live);

    // Assert
    expect(elsewhere).toBe(2);
  });

  it('counts none before the list of every checkout has been read', () => {
    // Arrange
    const live = null;

    // Act
    const elsewhere = waitingElsewhere(live);

    // Assert
    expect(elsewhere).toBe(0);
  });

  it('says that it speaks of this checkout, and how many wait in the others', () => {
    // Arrange
    const [needs, working, runs, elsewhere] = [0, 1, 6, 4];

    // Act
    const sentence = homeSentence(needs, working, runs, elsewhere);

    // Assert
    expect(sentence).toBe(
      'Nothing needs you in this checkout, and 1 run is working. 4 runs wait on you in other checkouts.'
    );
  });

  it('says one run waits in another checkout, beside what needs the person here', () => {
    // Arrange
    const [needs, working, runs, elsewhere] = [2, 0, 6, 1];

    // Act
    const sentence = homeSentence(needs, working, runs, elsewhere);

    // Assert
    expect(sentence).toBe(
      '2 things need you in this checkout, and no run is in progress. 1 run waits on you in another checkout.'
    );
  });

  it('still says of a project with no run that runs wait in other checkouts', () => {
    // Arrange
    const [needs, working, runs, elsewhere] = [0, 0, 0, 3];

    // Act
    const sentence = homeSentence(needs, working, runs, elsewhere);

    // Assert
    expect(sentence).toBe(
      'Nothing has been run in this project yet. 3 runs wait on you in other checkouts.'
    );
  });

  it('says what it said before where no run waits anywhere else', () => {
    // Arrange
    const [needs, working, runs, elsewhere] = [0, 1, 6, 0];

    // Act
    const sentence = homeSentence(needs, working, runs, elsewhere);

    // Assert
    expect(sentence).toBe('Nothing needs you, and 1 run is working.');
  });
});
