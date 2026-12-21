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

/** The rows of the topic's table whose first heading is this one. */
function tableRows(
  topic: string,
  heading: string
): ReadonlyArray<readonly string[]> {
  return blocksOf(topic).flatMap(block =>
    block.kind === 'table' && block.head[0] === heading ? block.rows : []
  );
}

const loopSchema = z.object({
  phases: z.array(
    z.object({
      id: z.string(),
      gates: z.array(
        z.object({
          type: z.string(),
          stage: z.string().default(''),
          spec: z.string().default(''),
        })
      ),
    })
  ),
});

/** The gates of a shipped flow that fix what the work owes or run its checks, in the order a run meets them. */
function standardsGates(flow: string): ReadonlyArray<{
  readonly phase: string;
  readonly stage: string;
  readonly spec: string;
}> {
  const file = new URL(
    `../../../harness/flows/${flow}/loops/${flow}.json`,
    import.meta.url
  );
  const loop = loopSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
  return loop.phases.flatMap(phase =>
    phase.gates
      .filter(
        gate =>
          gate.type === 'standards' &&
          (gate.stage === 'resolve' || gate.stage === 'enforce')
      )
      .map(gate => ({phase: phase.id, stage: gate.stage, spec: gate.spec}))
  );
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
    // Act
    const marked = tableRows('standards-phases', 'Phase')
      .filter(row => row[2]?.startsWith('**Gate.**'))
      .map(row => plain(row[0] ?? ''));

    // Assert
    expect(marked).toEqual(standardsGates('feature').map(gate => gate.phase));
  });

  it('lists every flow that has these gates, the document its tags are in, and the phases', () => {
    // Arrange
    const flows = new URL('../../../harness/flows/', import.meta.url);
    const held = fs
      .readdirSync(flows)
      .filter(name =>
        fs.existsSync(new URL(`${name}/loops/${name}.json`, flows))
      )
      .flatMap(name => {
        const gates = standardsGates(name);
        const at = (stage: string): string =>
          gates
            .filter(gate => gate.stage === stage)
            .map(gate => gate.phase)
            .join(', then ');
        const docs = new Set(gates.map(gate => gate.spec.split('/').at(-1)));
        return gates.length === 0
          ? []
          : [[name, [...docs].join(), at('resolve'), at('enforce')]];
      });

    // Act
    const listed = tableRows('standards-phases', 'Flow').map(row =>
      row.map(plain)
    );

    // Assert
    const byName = (a: readonly string[], b: readonly string[]): number =>
      (a[0] ?? '') < (b[0] ?? '') ? -1 : 1;
    expect(listed.sort(byName)).toEqual(held.sort(byName));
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
