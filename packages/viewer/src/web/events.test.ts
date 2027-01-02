import {describe, expect, it} from 'vitest';

import {EVENT_KINDS} from '@lilcaddie/core';

import {eventSentence, isHousekeeping} from './events.js';

describe('eventSentence', () => {
  it('says how the gates came out, and names the ones that failed', () => {
    expect(
      eventSentence(
        'gates.evaluated',
        JSON.stringify({
          phase: 'implement',
          results: [
            {gate: 'command:pnpm verify', pass: false},
            {gate: 'output:summary', pass: true},
          ],
        })
      )
    ).toBe(
      'Gates checked in “implement”: 1 of 2 passed. Failing: command:pnpm verify.'
    );
    expect(
      eventSentence(
        'gates.evaluated',
        JSON.stringify({
          phase: 'report',
          results: [{gate: 'artifact:change-report', pass: true}],
        })
      )
    ).toBe('Gates checked in “report”: all 1 passed.');
  });

  it('tells a check that is only observed, and one that could not be judged, from one that failed', () => {
    const results = [
      {gate: 'lint', pass: false, enforced: false, evaluated: true},
      {gate: 'standards', pass: false, enforced: true, evaluated: false},
      {gate: 'tests', pass: false, enforced: true, evaluated: true},
      {gate: 'build', pass: true, enforced: true, evaluated: true},
    ];

    expect(
      eventSentence(
        'gates.evaluated',
        JSON.stringify({phase: 'verify', results})
      )
    ).toBe(
      'Gates checked in “verify”: 1 of 4 passed. Failing: tests. Could not be judged: standards. Did not pass, but only observed: lint.'
    );
  });

  it.each(EVENT_KINDS)('says in words what "%s" is', kind => {
    const sentence = eventSentence(kind, '{}');

    expect(sentence).not.toContain(kind);
    expect(sentence).toMatch(/^[A-Zl].* .*\.$/);
  });

  it.each([
    ['learning', /^lilcaddie drafted a lesson/],
    ['retirement', /^An agent asked for a memory to be retired/],
    ['map', /^An agent proposed text for the architecture map/],
  ])(
    'does not call a decision from "%s" the agent’s question',
    (source, said) => {
      expect(
        eventSentence(
          'decision.recorded',
          JSON.stringify({source, question: 'Keep it?', chosen: 'It is so.'})
        )
      ).toMatch(said);
    }
  );

  it('gives a run’s start its goal and its end its reason', () => {
    expect(
      eventSentence('run.started', JSON.stringify({goal: 'Login fails'}))
    ).toBe('Run started: Login fails');
    expect(
      eventSentence(
        'run.escalated',
        JSON.stringify({reason: 'This phase needs human approval.'})
      )
    ).toBe('Held for a person: This phase needs human approval.');
  });

  it('puts an agent’s question and its answer in one sentence', () => {
    expect(
      eventSentence(
        'decision.recorded',
        JSON.stringify({question: 'Reject unknown kinds?', chosen: 'Yes'})
      )
    ).toBe('The agent asked “Reject unknown kinds?” and chose “Yes”.');
  });

  it('still says what happened when the payload was cut short or is not JSON', () => {
    expect(eventSentence('run.completed', '{"reason":"All exit ga')).toBe(
      'The run completed.'
    );
    expect(eventSentence('gates.evaluated', 'not json')).toBe(
      'The gates were checked.'
    );
    expect(eventSentence('phase.entered', '[]')).toBe('A phase was entered.');
  });

  it('cuts a long quoted value', () => {
    const sentence = eventSentence(
      'evidence.added',
      JSON.stringify({kind: 'survey', summary: 'x'.repeat(500)})
    );
    expect(sentence.startsWith('Evidence recorded (survey): xxx')).toBe(true);
    expect(sentence.endsWith('…')).toBe(true);
    expect(sentence.length).toBeLessThan(220);
  });

  it('says in words that the rules were checked', () => {
    // Arrange
    const payload = JSON.stringify({
      commands: [{kind: 'lint', run: 'pnpm run lint', code: 0}],
      broken: [],
      met: ['D1'],
      source: 'abc',
    });

    // Act
    const sentence = eventSentence('rules.checked', payload);

    // Assert
    expect(sentence).toMatch(/^[A-Z].*\brules\b.*\.$/);
    expect(sentence).not.toContain('rules.checked');
  });

  it('shows a kind it was never told about by its name', () => {
    expect(eventSentence('something.new', '{}')).toBe('something.new');
  });
});

describe('isHousekeeping', () => {
  it('is true of lilcaddie’s own upkeep and false of the work', () => {
    for (const kind of [
      'index.refreshed',
      'cursor.moved',
      'activity.recorded',
    ]) {
      expect(isHousekeeping(kind)).toBe(true);
    }
    for (const kind of ['run.started', 'gates.evaluated', 'evidence.added']) {
      expect(isHousekeeping(kind)).toBe(false);
    }
  });
});
