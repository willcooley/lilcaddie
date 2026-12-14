import {describe, expect, it} from 'vitest';

import {
  keptReviewSchema,
  MAX_KEPT_FINDINGS,
  MAX_PROBLEM_CHARS,
} from './kept_review.js';

const finding = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  severity: 'Important',
  problem: `${id} is wrong.`,
  ...more,
});

const review = (more: Record<string, unknown> = {}) => ({
  verdict: 'changes',
  approved: false,
  findings: [finding('R-1')],
  answers: [],
  ...more,
});

describe('what a gate may keep of a review', () => {
  it('holds a verdict, whether it approved, findings and answers', () => {
    // Arrange
    const given = review({answers: [{id: 'R-7', status: 'closed'}]});

    // Act
    const kept = keptReviewSchema.parse(given);

    // Assert
    expect(kept).toEqual({
      verdict: 'changes',
      approved: false,
      findings: [{id: 'R-1', severity: 'Important', problem: 'R-1 is wrong.'}],
      answers: [{id: 'R-7', status: 'closed'}],
    });
  });

  it('keeps the first 300 characters of a problem', () => {
    // Arrange
    const long = 'a'.repeat(299) + 'bcd';

    // Act
    const kept = keptReviewSchema.parse(
      review({findings: [finding('R-1', {problem: long})]})
    );

    // Assert
    expect(MAX_PROBLEM_CHARS).toBe(300);
    expect(kept.findings[0]?.problem).toBe('a'.repeat(299) + 'b');
  });

  it('keeps a problem as one line with no control characters', () => {
    // Arrange
    const problem = 'first\nsecond\u001b[31m red\u0007';

    // Act
    const kept = keptReviewSchema.parse(
      review({findings: [finding('R-1', {problem})]})
    );

    // Assert
    expect(kept.findings[0]?.problem).toBe('first ↵ second[31m red');
  });

  it('holds 200 findings', () => {
    // Arrange
    const findings = Array.from({length: 200}, (_, index) =>
      finding(`R-${index + 1}`)
    );

    // Act
    const parsed = keptReviewSchema.safeParse(review({findings}));

    // Assert
    expect(MAX_KEPT_FINDINGS).toBe(200);
    expect(parsed.success).toBe(true);
  });

  it('refuses more than 200 findings', () => {
    // Arrange
    const findings = Array.from({length: 201}, (_, index) =>
      finding(`R-${index + 1}`)
    );

    // Act
    const parsed = keptReviewSchema.safeParse(review({findings}));

    // Assert
    expect(parsed.success).toBe(false);
  });

  it.each(['Blocker', 'critical', '', 3])(
    'refuses the severity %j',
    severity => {
      // Arrange
      const given = review({findings: [finding('R-1', {severity})]});

      // Act
      const parsed = keptReviewSchema.safeParse(given);

      // Assert
      expect(parsed.success).toBe(false);
    }
  );

  it.each(['fixed', 'Closed', ''])('refuses the answer %j', status => {
    // Arrange
    const given = review({answers: [{id: 'R-1', status}]});

    // Act
    const parsed = keptReviewSchema.safeParse(given);

    // Assert
    expect(parsed.success).toBe(false);
  });

  it.each(['R-1; rm -rf', 'R1', '-1', 'R-', `R-${'1'.repeat(30)}`])(
    'refuses the id %j',
    id => {
      // Arrange
      const given = review({findings: [finding(id)]});

      // Act
      const parsed = keptReviewSchema.safeParse(given);

      // Assert
      expect(parsed.success).toBe(false);
    }
  );

  it('refuses a review with no verdict field', () => {
    // Arrange
    const given = {approved: false, findings: [finding('R-1')], answers: []};

    // Act
    const parsed = keptReviewSchema.safeParse(given);

    // Assert
    expect(parsed.success).toBe(false);
  });
});
