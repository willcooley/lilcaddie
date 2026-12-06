import {spawn} from 'node:child_process';
import * as path from 'node:path';

import {findProjectRoot} from '@lilcaddie/core';
import {readSandboxImage, readSandboxSetting} from '@lilcaddie/harness';
import {MARKS, inSandbox} from '@lilcaddie/shared';
import {
  DEFAULT_PORT,
  addApplication,
  forgetApplication,
  keptViewerKey,
  startViewer,
} from '@lilcaddie/viewer';

import {
  EXIT_OK,
  text,
  whoami,
  whole,
  type CliIo,
  type Command,
} from '../command.js';
import {writeOutAgreed} from './approval.js';
import {dockerQuietly} from './sandbox.js';
import {sandboxDesk} from './sandbox_desk.js';
import {projectRootOrNull} from './sandbox_disk.js';

function openInBrowser(url: string): void {
  const [program, ...args] =
    process.platform === 'win32'
      ? ['cmd', '/c', 'start', '', url]
      : process.platform === 'darwin'
        ? ['open', url]
        : ['xdg-open', url];
  try {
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

function sandboxOf(
  io: CliIo
): {root: string; image: string | undefined} | null {
  if (inSandbox()) return null;
  let root: string;
  try {
    root = findProjectRoot(io.cwd);
  } catch {
    return null;
  }
  const setting = readSandboxSetting(root);
  return setting === null ? null : {root, image: readSandboxImage(root)};
}

export const VIEW_COMMANDS: Readonly<Record<string, Command>> = {
  view: {
    usage:
      'lilcaddie view [--port <n>] [--no-open] [--read-only] [--host <name>]... [--keep-key] [--add <repository>] [--forget <repository>]',
    summary:
      'Open a live page of the work in progress: across the repositories on your list (--add puts one on it), checkout by checkout, and run by run. Started by a person at a terminal, its buttons approve, reject, end a run and agree to definitions; --read-only leaves them off.',
    options: {
      add: {type: 'string'},
      forget: {type: 'string'},
      port: {type: 'string'},
      'no-open': {type: 'boolean'},
      host: {type: 'string', multiple: true},
      'keep-key': {type: 'boolean'},
      'read-only': {type: 'boolean'},
      listen: {type: 'string'},
    },
    needs: 'nothing',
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
        const asked = whole(args, 'port', 0) ?? DEFAULT_PORT;
        const port = asked === 0 ? DEFAULT_PORT : asked;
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
      const hosts = args.values['host'];
      const named = Array.isArray(hosts) && hosts.length > 0;
      // Buttons act as the person, so they are offered only by a viewer that
      // person started at a terminal and that no other device can reach.
      const acts =
        io.attended === true &&
        !inSandbox() &&
        !named &&
        text(args, 'listen') === undefined &&
        args.values['keep-key'] !== true &&
        args.values['read-only'] !== true;
      const viewer = await startViewer({
        cwd: io.cwd,
        port: whole(args, 'port', 0) ?? DEFAULT_PORT,
        listen: text(args, 'listen'),
        hosts: Array.isArray(hosts)
          ? hosts.filter(host => typeof host === 'string')
          : undefined,
        key: args.values['keep-key'] === true ? keptViewerKey() : undefined,
        actions: acts ? {by: whoami(), agreed: writeOutAgreed} : undefined,
        // Docker is on the machine, not in the sandbox: a viewer in there has no way to ask it.
        sandbox: inSandbox()
          ? undefined
          : sandboxDesk(projectRootOrNull(io.cwd), dockerArgs =>
              dockerQuietly(dockerArgs, 'collect', '')
            ),
      });
      try {
        io.out(`${MARKS.pass} lilcaddie viewer: ${viewer.openUrl}`);
        for (const remote of viewer.remoteUrls) {
          io.out(`${MARKS.pass} From another device of yours: ${remote}`);
        }
        if (viewer.remoteUrls.length > 0) {
          io.out(
            `${MARKS.none} lilcaddie still listens on this machine only. What carries a request for that name here is yours to set up, on a network that is yours alone${args.values['keep-key'] === true ? '' : '; with --keep-key the address stays the same the next time'}.`
          );
        }
        io.out(
          viewer.acting
            ? `${MARKS.none} The address carries this viewer's key: the record is shown only to a page opened from it. Its buttons approve, reject, end a run and agree to definitions, as you: keep the address to yourself. --read-only leaves them off.`
            : `${MARKS.none} Read-only. The address carries this viewer's key: the record is shown only to a page opened from it. Approve, reject and abort from the command line.`
        );
        const listen = text(args, 'listen');
        if (listen !== undefined && !inSandbox()) {
          io.out(
            `${MARKS.none} Listening on ${listen}, not only on this machine's own address: anything that can reach it and has that address can read the record.`
          );
        }
        if (args.values['no-open'] !== true) openInBrowser(viewer.openUrl);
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
