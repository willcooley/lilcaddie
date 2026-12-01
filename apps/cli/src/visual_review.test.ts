import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {openProject} from '@lilcaddie/core';
import {writeFixture} from '@lilcaddie/testing';
import {VISUAL_REVIEW_KIND, visualsView} from '@lilcaddie/viewer';

describe('the visual review, from the skill to the run’s page', () => {
  const skill = fs.readFileSync(
    new URL(
      '../../../packages/harness/flows/shared/skills/lilcaddie-visual-review/SKILL.md',
      import.meta.url
    ),
    'utf8'
  );
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-review-'));
    writeFixture(root, '.lilcaddie/loops/look.json', {
      name: 'look',
      phases: [{id: 'verify'}],
    });
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('the skill names the evidence kind the viewer reads', () => {
    expect(skill).toContain(`with kind \`${VISUAL_REVIEW_KIND}\``);
  });

  it('the viewer reads the form the skill tells an agent to record', () => {
    const example = /```json\n([\s\S]*?)\n```/.exec(skill)?.[1] ?? '';
    expect(example).not.toBe('');

    const session = openProject(root, {actor: 'test'});
    try {
      const run = session.engine.startRun('look', {goal: 'See the page'});
      session.engine.addEvidence({
        kind: VISUAL_REVIEW_KIND,
        summary: 'Visual review of the orders page',
        data: example,
      });
      const visuals = visualsView(session.engine, root, run.id);

      const file =
        'docs/features/order-export/screenshots/orders-empty-320.png';
      expect(visuals.screenshots).toMatchObject([
        {
          file,
          shows: 'The orders page with no orders, 320 wide',
          source: 'review',
          present: false,
        },
      ]);
      expect(visuals.reviews).toHaveLength(1);
      const review = visuals.reviews[0];
      expect(review).toMatchObject({verdict: 'fail', screenshots: 1});
      expect(review?.findings).toHaveLength(1);
      const finding = review?.findings[0];
      expect(finding).toMatchObject({
        id: 'V-1',
        severity: 'important',
        file,
        where: 'The Export button',
      });
      for (const value of Object.values(finding ?? {})) {
        expect(value).not.toBe('');
      }
      expect(skill).toContain(`**${finding?.rule ?? ''}.**`);
      expect(review?.notChecked).toHaveLength(1);
    } finally {
      session.close();
    }
  });
});
