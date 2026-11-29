/**
 * Test support: runs the CLI in-process and captures what it printed.
 * Excluded from the package build.
 */
import {runCli} from '../cli.js';

export interface CliResult {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/**
 * Runs one command line against the project at `cwd`.
 *
 * @param stdin What the command reads from standard input; omitted means the
 *     command is given no stdin at all.
 * @param typed What a person at the terminal types when asked for a secret,
 *     one entry per question; omitted means there is no terminal.
 */
export async function runIn(
  cwd: string,
  argv: readonly string[],
  stdin?: string,
  typed?: readonly string[]
): Promise<CliResult> {
  const answers = [...(typed ?? [])];
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, {
    cwd,
    out: line => out.push(line),
    err: line => err.push(line),
    ...(stdin === undefined ? {} : {stdin: () => Promise.resolve(stdin)}),
    ...(typed === undefined
      ? {}
      : {
          secret: (prompt: string) => {
            err.push(prompt);
            return Promise.resolve(answers.shift() ?? '');
          },
        }),
  });
  return {code, out: out.join('\n'), err: err.join('\n')};
}
