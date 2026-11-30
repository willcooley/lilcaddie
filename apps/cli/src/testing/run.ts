/**
 * Test support: runs the CLI in-process and captures what it printed.
 * Excluded from the package build.
 */
import {runCli} from '../cli.js';
import {type SandboxRequest} from '../command.js';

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
 * @param inSandbox Stands in for the sandbox: given each command line that
 *     would be run there; omitted means nothing can be started.
 * @param unattended True when nobody is at a terminal, as for a command an
 *     agent's shell tool runs. Omitted: a person is, since most tests of
 *     human-only commands are about what the command then does.
 * @param untrusted True to have the command ask, as the real command line
 *     does, whether a person has agreed to run what the project defines.
 *     Omitted: it is not asked, since a test wrote the project itself.
 */
export async function runIn(
  cwd: string,
  argv: readonly string[],
  stdin?: string,
  typed?: readonly string[],
  inSandbox?: (request: SandboxRequest) => Promise<number>,
  unattended?: boolean,
  untrusted?: boolean
): Promise<CliResult> {
  const answers = [...(typed ?? [])];
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, {
    cwd,
    out: line => out.push(line),
    err: line => err.push(line),
    attended: unattended !== true,
    trustsDefinitions: untrusted !== true,
    ...(stdin === undefined ? {} : {stdin: () => Promise.resolve(stdin)}),
    ...(inSandbox === undefined ? {} : {inSandbox}),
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
