import {runCli} from '../cli.js';
import {type SandboxRequest} from '../command.js';

export interface CliResult {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

export async function runIn(
  cwd: string,
  argv: readonly string[],
  stdin?: string,
  typed?: readonly string[],
  inSandbox?: (request: SandboxRequest) => Promise<number>,
  unattended?: boolean,
  untrusted?: boolean,
  terminal?: boolean,
  fromPlugin?: boolean
): Promise<CliResult> {
  const answers = [...(typed ?? [])];
  // As a real one: whoever reads it second gets nothing.
  const input = [stdin ?? ''];
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, {
    cwd,
    out: line => out.push(line),
    err: line => err.push(line),
    attended: unattended !== true,
    trustsDefinitions: untrusted !== true,
    ...(terminal === undefined ? {} : {terminal}),
    ...(fromPlugin === undefined ? {} : {fromPlugin}),
    ...(stdin === undefined
      ? {}
      : {stdin: () => Promise.resolve(input.pop() ?? '')}),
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
