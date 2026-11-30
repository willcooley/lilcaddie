import {describe, expect, it} from 'vitest';
import {z} from 'zod';

import {explainIssues, nearest, schemaKeys} from './explain.js';

const schema = z.strictObject({
  name: z.string(),
  phases: z.array(
    z.strictObject({
      id: z.string(),
      instructions: z.string().optional(),
      gates: z
        .array(
          z.discriminatedUnion('type', [
            z.strictObject({type: z.literal('command'), run: z.string()}),
            z.strictObject({type: z.literal('file'), path: z.string()}),
          ])
        )
        .default([]),
      onFail: z.strictObject({then: z.enum(['escalate', 'abort'])}).optional(),
    })
  ),
});

const TEXT = `{
  "name": "bugfix",
  "phases": [
    {
      "id": "fix",
      "instuctions": "Fix it.",
      "gates": [
        {"type": "comand", "run": "npm test"}
      ],
      "onFail": {"then": "escalte"}
    }
  ]
}
`;

function explain(text: string | undefined): string {
  const input: unknown = JSON.parse(TEXT);
  const parsed = schema.safeParse(input);
  if (parsed.success) throw new Error('The fixture is meant to be invalid.');
  return explainIssues(parsed.error, {
    input,
    text,
    keys: schemaKeys(z.toJSONSchema(schema, {io: 'input'})),
  });
}

describe('explainIssues', () => {
  it('gives each problem its line, in the order they are in the file', () => {
    expect(explain(TEXT).split('\n')).toEqual([
      '✖ Unrecognized key: "instuctions". Did you mean "instructions"?',
      '  → at phases[0], line 6',
      `✖ Invalid discriminator value. Expected 'command' | 'file'. "comand" is written; did you mean "command"?`,
      '  → at phases[0].gates[0].type, line 8',
      '✖ Invalid option: expected one of "escalate"|"abort". "escalte" is written; did you mean "escalate"?',
      '  → at phases[0].onFail.then, line 10',
    ]);
  });

  it('still names the place when there is no text to find a line in', () => {
    const lines = explain(undefined).split('\n');
    expect(lines).toContain('  → at phases[0]');
    expect(lines).toContain('  → at phases[0].gates[0].type');
    expect(lines.join('\n')).not.toMatch(/line \d/);
  });

  it('gives no line where the text is not the JSON that was parsed', () => {
    expect(explain('not json at all')).not.toMatch(/line \d/);
    expect(explain('{"name": "other"}')).not.toMatch(/line \d/);
  });

  it('does not guess when nothing is near what was written', () => {
    const input = {name: 'x', phases: [{id: 'a', colour: 'red'}]};
    const parsed = schema.safeParse(input);
    if (parsed.success) throw new Error('The fixture is meant to be invalid.');
    expect(
      explainIssues(parsed.error, {
        input,
        keys: schemaKeys(z.toJSONSchema(schema, {io: 'input'})),
      })
    ).toBe('✖ Unrecognized key: "colour"\n  → at phases[0]');
  });

  it('says a problem with the whole file without a place', () => {
    const parsed = schema.safeParse('a string');
    if (parsed.success) throw new Error('The fixture is meant to be invalid.');
    expect(explainIssues(parsed.error, {input: 'a string'})).toMatch(/^✖ /);
    expect(
      explainIssues(parsed.error, {input: 'a string'}).split('\n')
    ).toHaveLength(1);
  });
});

describe('nearest', () => {
  it('finds a word one or two edits away, whatever its case', () => {
    expect(nearest('instuctions', ['id', 'instructions', 'gates'])).toBe(
      'instructions'
    );
    expect(nearest('Gates', ['gates', 'goto'])).toBe('gates');
  });

  it('finds nothing for a word that is far from all of them, or is one of them', () => {
    expect(nearest('colour', ['id', 'instructions', 'gates'])).toBeUndefined();
    expect(nearest('gates', ['gates'])).toBeUndefined();
  });
});

describe('schemaKeys', () => {
  it('lists every property a schema mentions, at any depth', () => {
    expect(schemaKeys(z.toJSONSchema(schema, {io: 'input'}))).toEqual([
      'gates',
      'id',
      'instructions',
      'name',
      'onFail',
      'path',
      'phases',
      'run',
      'then',
      'type',
    ]);
  });
});
