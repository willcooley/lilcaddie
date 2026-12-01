import {describe, expect, it} from 'vitest';

import {DOCS} from '@lilcaddie/viewer';

import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';
import {allowLongTests} from '@lilcaddie/testing';

// Each test runs whole lilcaddie commands.
allowLongTests();

describe("the guide's command reference", () => {
  const section = DOCS.find(found => found.id === 'commands');
  const documented = (section?.topics ?? [])
    .filter(topic => topic.id !== 'commands-start')
    .flatMap(topic => topic.blocks)
    .flatMap(block => (block.kind === 'table' ? block.rows : []))
    .flatMap(row => [...(row[0] ?? '').matchAll(/`lilcaddie ([^`]+)`/g)])
    .map(match => match[1] ?? '');

  async function listed(): Promise<string[]> {
    const {out, code} = await runIn(process.cwd(), ['help']);
    expect(code).toBe(EXIT_OK);
    return out
      .split('\n')
      .map(line => /^ {2}([a-z0-9-]+(?: [a-z0-9-]+)?) {2,}\S/.exec(line)?.[1])
      .filter((name): name is string => name !== undefined)
      .filter(name => !name.startsWith('lilcaddie '));
  }

  it('has a row for every command the command line lists', async () => {
    const names = await listed();
    expect(names.length).toBeGreaterThan(50);
    const missing = names.filter(
      name =>
        !documented.some(
          usage => usage === name || usage.startsWith(`${name} `)
        )
    );
    expect(missing).toEqual([]);
  });

  it('names no command the command line does not have', async () => {
    const names = await listed();
    const unknown = documented.filter(
      usage =>
        !names.some(name => usage === name || usage.startsWith(`${name} `))
    );
    expect(unknown).toEqual([]);
  });
});
