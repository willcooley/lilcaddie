import {describe, expect, it} from 'vitest';

import {commandLine, wordsTaken} from './command.js';

const taking = (usage: string) => wordsTaken({usage, summary: ''});

describe('commandLine', () => {
  it('gives one word back as the whole command line', () => {
    expect(commandLine(['pnpm test -- "a b"'])).toBe('pnpm test -- "a b"');
  });

  it('quotes again a word that holds a space, so it stays one word', () => {
    expect(commandLine(['sh', '-c', 'exit 1'])).toBe('sh -c "exit 1"');
  });

  it('keeps a quote inside a word, and an empty word', () => {
    expect(commandLine(['claude', '-p', 'say "hi"', ''])).toBe(
      'claude -p "say \\"hi\\"" ""'
    );
  });

  it('is empty for no words', () => {
    expect(commandLine([])).toBe('');
  });
});

describe('wordsTaken', () => {
  it.each([
    ['lilcaddie pause', 0],
    ['lilcaddie reset [--goal <text>]', 0],
    ['lilcaddie a2a --caller <name>... [--port <n>]', 0],
    ['lilcaddie ci --loop <loop> --base <ref> [--trust-base]', 0],
    ['lilcaddie start <loop> [--goal <text>] [--force]', 1],
    [
      'lilcaddie approve [<run-id>|<decision-id>] [--option <n> | --choose <text>]',
      1,
    ],
    ['lilcaddie break-glass --reason <text> [--path <glob>]... [<run-id>]', 1],
    [
      'lilcaddie decide <question> --chosen <text> --reversibility two-way|one-way --confidence 0..1',
      1,
    ],
    [
      'lilcaddie waive <gate> --scope <finding|file|path|everywhere> --reason <why>',
      1,
    ],
    ['lilcaddie schema <loop|gate> | lilcaddie schema --write', 1],
    ['lilcaddie gate test <gate> [<case>]', 2],
    ['lilcaddie waiver <confirm|refuse|revoke> <id>', 2],
  ])('reads %s as taking %i', (usage, words) => {
    expect(taking(usage)).toBe(words);
  });

  it.each([
    'lilcaddie work accept <work-id>...',
    'lilcaddie files release [<glob>...] [--of <agent>]',
    'lilcaddie land (<branch>... | --from-queue) --onto <base> --loop <loop>',
    'lilcaddie observe --kind <kind> [--cwd <dir>] -- <command>',
    'lilcaddie harness try <claude|codex> [--keep] [-- <command>]',
    'lilcaddie tune replay <case-file|run-id> (--command-file <file> | -- <command>)',
    'lilcaddie run [--harness <claude|codex>[:<role>]]... [--loop <name> [--goal <text>]] [-- <command>]',
  ])('reads %s as taking any number', usage => {
    expect(taking(usage)).toBe('any');
  });

  it('takes any number where the command joins its words, whatever its usage shows', () => {
    expect(
      wordsTaken({
        usage: 'lilcaddie ask "<question>" [--more]',
        summary: '',
        joinsWords: true,
      })
    ).toBe('any');
  });
});
