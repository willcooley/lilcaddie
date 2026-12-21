import * as fs from 'node:fs';
import {describe, expect, it} from 'vitest';
import {z} from 'zod';

import {
  bindingSchema,
  bundledLibrary,
  checkProjectPack,
  exampleBindings,
  profileSchema,
  projectPackSchema,
  tryBinding,
  trialPasses,
} from '@lilcaddie/core';

import {
  blockTexts,
  findDoc,
  plain,
  type DocBlock,
  type DocDefinition,
} from './index.js';
import library from './library.json' with {type: 'json'};
import {librarySummary} from './library_summary.js';
import {STANDARDS} from './sections/standards.js';

function blocksOf(topic: string): readonly DocBlock[] {
  return findDoc([STANDARDS], topic)?.topic?.blocks ?? [];
}

function firstColumn(topic: string): string {
  return blocksOf(topic)
    .flatMap(block => (block.kind === 'table' ? block.rows : []))
    .map(row => row[0] ?? '')
    .join('\n');
}

/** Every example of one kind, as the data a project would write. */
function examples(kind: DocDefinition): unknown[] {
  return STANDARDS.topics
    .flatMap(topic => topic.blocks)
    .flatMap(block =>
      block.kind === 'code' && block.definition === kind
        ? [JSON.parse(block.code) as unknown]
        : []
    );
}

function keysOf(schema: z.ZodType): string[] {
  const shape = z
    .object({properties: z.record(z.string(), z.unknown())})
    .parse(z.toJSONSchema(schema, {io: 'input'}));
  return Object.keys(shape.properties).filter(key => key !== '$schema');
}

describe('what the guide says of the rule library', () => {
  it('is the library as it ships', () => {
    expect(
      library,
      'src/docs/library.json is out of date. Run: pnpm --filter @lilcaddie/viewer... build && pnpm --filter @lilcaddie/viewer docs:library && pnpm format, then docs:site'
    ).toEqual(librarySummary(bundledLibrary().library, exampleBindings()));
  });

  it('names every security rule, with the standards it answers to', () => {
    // Arrange
    const {packs} = librarySummary(bundledLibrary().library, {});
    const shown = blocksOf('standards-rules')
      .flatMap(blockTexts)
      .map(plain)
      .join('\n');

    // Act
    const missing = packs
      .flatMap(pack => pack.rules)
      .filter(
        rule =>
          !shown.includes(rule.id) || !shown.includes(rule.cites.join(', '))
      );

    // Assert
    expect(missing).toEqual([]);
  });

  it('lists every pattern once, under how it comes to apply', () => {
    // Arrange
    const {patterns} = bundledLibrary().library;
    const listed = (topic: string): string[] =>
      patterns
        .map(pattern => pattern.id)
        .filter(id => firstColumn(topic).includes(`\`${id}\``));

    // Act
    const automatic = listed('standards-patterns');
    const chosen = listed('standards-patterns-chosen');

    // Assert
    expect(automatic).toEqual(
      patterns.filter(one => one.auto).map(one => one.id)
    );
    expect(chosen).toEqual(
      patterns.filter(one => !one.auto).map(one => one.id)
    );
  });

  it('says when to choose each pattern that needs a tag', () => {
    // Arrange
    const advice = blocksOf('standards-patterns-chosen')
      .flatMap(block => (block.kind === 'list' ? block.items : []))
      .join('\n');

    // Act
    const unsaid = bundledLibrary()
      .library.patterns.filter(one => !one.auto)
      .map(one => one.id)
      .filter(id => !advice.includes(`\`${id}\``));

    // Assert
    expect(unsaid).toEqual([]);
  });
});

describe('what the guide says of the phases', () => {
  it('marks as a gate exactly the phases of the feature flow that have one', () => {
    // Arrange
    const loop = z
      .object({
        phases: z.array(
          z.object({
            id: z.string(),
            gates: z.array(z.object({type: z.string()})),
          })
        ),
      })
      .parse(
        JSON.parse(
          fs.readFileSync(
            new URL(
              '../../../harness/flows/feature/loops/feature.json',
              import.meta.url
            ),
            'utf8'
          )
        )
      );

    // Act
    const marked = blocksOf('standards-phases')
      .flatMap(block => (block.kind === 'table' ? block.rows : []))
      .filter(row => row[2]?.startsWith('**Gate.**'))
      .map(row => plain(row[0] ?? ''));

    // Assert
    expect(marked).toEqual(
      loop.phases
        .filter(phase => phase.gates.some(gate => gate.type === 'standards'))
        .map(phase => phase.id)
    );
  });
});

describe('the file formats the guide shows', () => {
  it('has a profile lilcaddie accepts', () => {
    const [profile] = examples('standards-profile');

    expect(profileSchema.safeParse(profile).error).toBeUndefined();
  });

  it('has a binding whose check tells its samples apart', async () => {
    // Arrange
    const binding = bindingSchema.parse(examples('standards-binding')[0]);

    // Act
    const trial = await tryBinding(bundledLibrary().library, binding, {});

    // Assert
    expect(trial.problems).toEqual([]);
    expect(trialPasses(trial, false)).toBe(true);
  });

  it('has a pack that fits beside the library', () => {
    // Arrange
    const pack = projectPackSchema.parse(examples('standards-pack')[0]);

    // Act
    const problems = checkProjectPack(
      bundledLibrary().library,
      pack,
      '.lilcaddie/standards/packs/refunds.json'
    );

    // Assert
    expect(problems).toEqual([]);
  });

  it('has one check of each kind, and a pack may hold them all', () => {
    // Arrange
    const checks = examples('standards-check');

    // Act
    const parsed = projectPackSchema.parse({
      id: 'checks',
      title: 'Every check',
      controls: [
        {id: 'checks.every', title: 'Every kind', domain: 'business', checks},
      ],
    });

    // Assert
    expect(parsed.controls[0]?.checks.map(check => check.type)).toEqual([
      'grep',
      'cases',
      'http',
      'concept',
      'command',
    ]);
  });

  it.each([
    ['standards-profile', profileSchema],
    ['standards-binding', bindingSchema],
    ['standards-pack', projectPackSchema],
  ] as const)('explains every key of %s', (topic, schema) => {
    // Arrange
    const explained = firstColumn(topic);

    // Act
    const unexplained = keysOf(schema).filter(
      key => !explained.includes(`\`${key}\``)
    );

    // Assert
    expect(unexplained).toEqual([]);
  });
});
