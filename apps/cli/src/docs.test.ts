import {describe, expect, it} from 'vitest';

import {DOCS} from '@looprig/viewer';

import {EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

/**
 * The guide (the viewer's Docs page and site/docs.html) lists every command.
 * It is written by hand, in another package, so this is what holds it to the
 * command line: nothing listed that does not exist, nothing existing that is
 * not listed.
 */
describe("the guide's command reference", () => {
  const section = DOCS.find(found => found.id === 'commands');
  // The first cell of every table in the section that names a looprig command.
  const documented = (section?.topics ?? [])
    .filter(topic => topic.id !== 'commands-start')
    .flatMap(topic => topic.blocks)
    .flatMap(block => (block.kind === 'table' ? block.rows : []))
    .flatMap(row => [...(row[0] ?? '').matchAll(/`looprig ([^`]+)`/g)])
    .map(match => match[1] ?? '');

  /** The commands `looprig help` lists: name, two or more spaces, summary. */
  async function listed(): Promise<string[]> {
    const {out, code} = await runIn(process.cwd(), ['help']);
    expect(code).toBe(EXIT_OK);
    return (
      out
        .split('\n')
        .map(line => /^ {2}([a-z0-9-]+(?: [a-z0-9-]+)?) {2,}\S/.exec(line)?.[1])
        .filter((name): name is string => name !== undefined)
        // The lines under “Start here” repeat commands listed further down.
        .filter(name => !name.startsWith('looprig '))
    );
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
