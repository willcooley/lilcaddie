import {spawn} from 'node:child_process';

import {childEnv, resolveProgram} from '@lilcaddie/shared';

/**
 * The command that opens an address in the browser, its program found on the PATH and never in `avoid`: Windows
 * looks for a bare name in the working directory first, which may be a repository nobody has agreed to. Null where
 * there is none.
 */
export function browserCommand(
  url: string,
  avoid: string
): readonly [program: string, ...args: string[]] | null {
  const [name, ...args]: [string, ...string[]] =
    process.platform === 'win32'
      ? ['cmd', '/c', 'start', '']
      : [process.platform === 'darwin' ? 'open' : 'xdg-open'];
  const program = resolveProgram(name, avoid);
  return program === null ? null : [program, ...args, url];
}

export function openInBrowser(url: string, avoid: string): void {
  const command = browserCommand(url, avoid);
  // No such program: the address is on screen.
  if (command === null) return;
  const [program, ...args] = command;
  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(program, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: childEnv(),
    });
    child.on('error', () => {
      // It could not be started: the address is on screen.
    });
    child.unref();
  } catch {
    // Could not be started at all: the address is on screen.
  }
}
