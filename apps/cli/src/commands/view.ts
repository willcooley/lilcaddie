/**
 * `view`: a local web page that shows the loops in progress, live.
 *
 * It is the one command that keeps running: it serves the page until the
 * person stops it. Everything it shows is read-only; approving, rejecting and
 * aborting stay with the commands that a person types.
 */
import {spawn} from 'node:child_process';
import * as path from 'node:path';

import {findProjectRoot} from '@looprig/core';
import {readSandboxImage, readSandboxSetting} from '@looprig/harness';
import {ENV, MARKS, envFlag} from '@looprig/shared';
import {
  DEFAULT_PORT,
  addApplication,
  forgetApplication,
  startViewer,
} from '@looprig/viewer';

import {EXIT_OK, text, whole, type CliIo, type Command} from '../command.js';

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

/** How long a viewer in the sandbox is given before the browser is opened. */
const SANDBOX_VIEWER_START_MS = 2_500;

/**
 * The sandbox a repository keeps its record in, when this process is not
 * already in it. Null for a repository that keeps its own, or none at all.
 *
 * @throws LooprigError `E_INVALID_INPUT` for a setting that cannot be read.
 */
function sandboxOf(
  io: CliIo
): {root: string; image: string | undefined} | null {
  if (envFlag(ENV.sandbox)) return null;
  let root: string;
  try {
    root = findProjectRoot(io.cwd);
  } catch {
    // No project: the viewer says so itself.
    return null;
  }
  const setting = readSandboxSetting(root);
  return setting === null ? null : {root, image: readSandboxImage(root)};
}

export const VIEW_COMMANDS: Readonly<Record<string, Command>> = {
  view: {
    usage:
      'looprig view [--port <n>] [--no-open] [--add <repository>] [--forget <repository>]',
    summary:
      'Open a live, read-only page of the work in progress: across the repositories on your list (--add puts one on it), checkout by checkout, and run by run.',
    options: {
      // The person's own list of applications, shown together on one page.
      add: {type: 'string'},
      forget: {type: 'string'},
      port: {type: 'string'},
      'no-open': {type: 'boolean'},
      // Passed by looprig itself, to the viewer it starts in the sandbox.
      listen: {type: 'string'},
    },
    needs: 'nothing',
    // It runs until stopped; an entry for it would say nothing of use.
    unrecorded: true,
    run: async ({io, args}) => {
      const added = text(args, 'add');
      if (added !== undefined) {
        const {root, added: isNew} = addApplication(
          path.resolve(io.cwd, added)
        );
        io.out(
          isNew
            ? `${MARKS.pass} Added ${root} to your applications.`
            : `${MARKS.none} ${root} is already one of your applications.`
        );
      }
      const forgotten = text(args, 'forget');
      if (forgotten !== undefined) {
        const where = path.resolve(io.cwd, forgotten);
        io.out(
          forgetApplication(where)
            ? `${MARKS.pass} Took ${where} off your applications. Its record is untouched.`
            : `${MARKS.none} ${where} was not one of your applications.`
        );
      }
      const elsewhere = sandboxOf(io);
      if (elsewhere !== null && io.inSandbox !== undefined) {
        // The record is in the sandbox, so the viewer runs there, and its
        // port is published here. A port of the system's choosing cannot
        // be: the two sides must agree on the number beforehand.
        const asked = whole(args, 'port', 0) ?? DEFAULT_PORT;
        const port = asked === 0 ? DEFAULT_PORT : asked;
        const url = `http://127.0.0.1:${port}/`;
        if (args.values['no-open'] !== true) {
          // Once it has had time to start; the page retries by itself.
          setTimeout(() => {
            openInBrowser(url);
          }, SANDBOX_VIEWER_START_MS).unref();
        }
        return io.inSandbox({
          ...elsewhere,
          argv: [
            'view',
            '--port',
            String(port),
            '--no-open',
            '--listen',
            '0.0.0.0',
          ],
          publish: port,
        });
      }
      const viewer = await startViewer({
        cwd: io.cwd,
        port: whole(args, 'port', 0) ?? DEFAULT_PORT,
        listen: text(args, 'listen'),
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
