/**
 * `view`: a local web page that shows the loops in progress, live.
 *
 * It is the one command that keeps running: it serves the page until the
 * person stops it. Everything it shows is read-only; approving, rejecting and
 * aborting stay with the commands that a person types.
 */
import {spawn} from 'node:child_process';

import {MARKS} from '@looprig/shared';
import {DEFAULT_PORT, startViewer} from '@looprig/viewer';

import {EXIT_OK, whole, type Command} from '../command.js';

/**
 * Opens `url` in the person's browser. Best effort: where there is no
 * browser to open (a server, a container) the address has been printed and
 * can be opened by hand, so a failure here is not a failure of the command.
 */
function openInBrowser(url: string): void {
  const [program, ...args] =
    process.platform === 'win32'
      ? // `start` treats its first quoted argument as a window title.
        ['cmd', '/c', 'start', '', url]
      : process.platform === 'darwin'
        ? ['open', url]
        : ['xdg-open', url];
  try {
    // One of three fixed programs that open a URL; the URL is this process's
    // own loopback address. No shell, and nothing here comes from outside.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(program, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => {
      // No such program: the address is on screen.
    });
    child.unref();
  } catch {
    // Could not be started at all: the address is on screen.
  }
}

export const VIEW_COMMANDS: Readonly<Record<string, Command>> = {
  view: {
    usage: 'looprig view [--port <n>] [--no-open]',
    summary:
      'Open a live, read-only page of the loops in progress, their gates, and each run’s ledger and tool calls.',
    options: {port: {type: 'string'}, 'no-open': {type: 'boolean'}},
    needs: 'nothing',
    // It runs until stopped; an entry for it would say nothing of use.
    unrecorded: true,
    run: async ({io, args}) => {
      const viewer = await startViewer({
        cwd: io.cwd,
        port: whole(args, 'port', 0) ?? DEFAULT_PORT,
      });
      try {
        io.out(`${MARKS.pass} looprig viewer: ${viewer.url}`);
        io.out(
          `${MARKS.none} Read-only, and reachable from this machine only. Approve, reject and abort from the command line.`
        );
        if (args.values['no-open'] !== true) openInBrowser(viewer.url);
        if (io.untilStopped === undefined) {
          io.out(
            `${MARKS.none} Nothing here can wait for it to be stopped, so it was closed again.`
          );
        } else {
          io.out(`${MARKS.none} Press Ctrl+C to stop it.`);
          await io.untilStopped();
        }
      } finally {
        await viewer.close();
      }
      return EXIT_OK;
    },
  },
};
