import {
  NOTIFY_FILE,
  beat,
  examineNotifySetting,
  findProjectRoot,
  lookAt,
  notify,
  sendHeld,
  sendTestNotice,
  watchNotices,
  watchSetting,
} from '@lilcaddie/core';
import {readSandboxSetting} from '@lilcaddie/harness';
import {MARKS, inSandbox} from '@lilcaddie/shared';
import {
  DEFAULT_PORT,
  keptViewerKey,
  startViewer,
  type Viewer,
} from '@lilcaddie/viewer';

import {
  EXIT_ERROR,
  EXIT_OK,
  whole,
  type CliIo,
  type Command,
} from '../command.js';
import {awayFindings, printFindings} from './readiness.js';

const LOOK_EVERY_MS = 60_000;
const LOOKS_PER_BEAT = 5;

function rootOf(io: CliIo): string | null {
  try {
    return findProjectRoot(io.cwd);
  } catch {
    return null;
  }
}

function waitOrStop(ms: number, stopped: Promise<void>): Promise<boolean> {
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      resolve(false);
    }, ms);
    void stopped.then(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

async function look(
  io: CliIo,
  root: string | null,
  told: ReadonlySet<string>,
  withBeat: boolean
): Promise<ReadonlySet<string>> {
  const {setting} = examineNotifySetting();
  const result = watchNotices(told, lookAt(root), watchSetting(setting));
  for (const notice of result.notices) {
    const sent = await notify(notice);
    io.out(
      `${sent ? MARKS.pass : MARKS.none} ${
        notice.event === 'limit'
          ? `${notice.harness} is at ${Math.round(notice.used)}% of its ${notice.window} limit`
          : `Run ${notice.run} (${notice.loop}) has not been heard from for a while`
      }: ${sent ? 'a notice was sent' : 'no notice was sent (none is asked for, it is quiet hours, or the address did not take it)'}.`
    );
  }
  await sendHeld();
  if (withBeat) await beat();
  return result.told;
}

async function viewerForPhone(
  io: CliIo,
  root: string | null,
  hosts: readonly string[],
  port: number
): Promise<Viewer | null> {
  if (root !== null && !inSandbox() && readSandboxSetting(root) !== null) {
    io.out(
      `${MARKS.none} This repository keeps its record in the sandbox, so its viewer runs there: start it in another terminal with \`lilcaddie view --no-open\`.`
    );
    return null;
  }
  try {
    const viewer = await startViewer({
      cwd: io.cwd,
      port,
      hosts,
      key: keptViewerKey(),
    });
    io.out(`${MARKS.pass} The viewer, on this machine: ${viewer.openUrl}`);
    for (const remote of viewer.remoteUrls) {
      io.out(`${MARKS.pass} From your phone: ${remote}`);
    }
    io.out(
      viewer.remoteUrls.length === 0
        ? `${MARKS.none} No --host was given, so the viewer answers to this machine’s own name only: reach it through a port your SSH app forwards, or start again with --host <the name your private network gives this machine>.`
        : `${MARKS.none} lilcaddie still listens on this machine only. What carries a request for that name here is yours to set up, on a network that is yours alone. The address carries the viewer’s key: save it on the phone, and send it nowhere.`
    );
    return viewer;
  } catch (error) {
    io.out(
      `${MARKS.none} The viewer was not started (${error instanceof Error ? error.message : 'it could not listen'}). If one is already running, that one serves; the watch goes on.`
    );
    return null;
  }
}

export const AWAY_COMMANDS: Readonly<Record<string, Command>> = {
  away: {
    usage: 'lilcaddie away [--host <name>]... [--port <n>] [--no-view]',
    summary:
      'Before you leave the machine: check what working from a phone rests on, start the viewer under the names your phone reaches it by (with a key that stays the same), and keep watch until stopped, sending the notices nothing else can: an active run not heard from, a usage limit that is close, and a heartbeat so that silence means something.',
    options: {
      host: {type: 'string', multiple: true},
      port: {type: 'string'},
      'no-view': {type: 'boolean'},
    },
    needs: 'nothing',
    unrecorded: true,
    run: async ({io, args}) => {
      const root = rootOf(io);
      printFindings(io, awayFindings(root));
      io.out('');
      const given = args.values['host'];
      const viewer =
        args.values['no-view'] === true
          ? null
          : await viewerForPhone(
              io,
              root,
              Array.isArray(given)
                ? given.filter(host => typeof host === 'string')
                : [],
              whole(args, 'port', 0) ?? DEFAULT_PORT
            );
      try {
        io.out(
          `${MARKS.pass} Keeping watch${root === null ? ' on your usage limits (there is no lilcaddie project here to watch a run in)' : ` on ${root}`}: a look every minute.`
        );
        let told = await look(io, root, new Set(), true);
        if (io.untilStopped === undefined) {
          io.out(
            `${MARKS.none} Nothing here can wait for it to be stopped, so it looked once and ended.`
          );
          return EXIT_OK;
        }
        io.out(`${MARKS.none} Leave this running. Press Ctrl+C to stop it.`);
        const stopped = io.untilStopped();
        for (let looks = 1; ; looks++) {
          if (await waitOrStop(LOOK_EVERY_MS, stopped)) break;
          told = await look(io, root, told, looks % LOOKS_PER_BEAT === 0);
        }
        return EXIT_OK;
      } finally {
        await viewer?.close();
      }
    },
  },

  'notify test': {
    usage: 'lilcaddie notify test',
    summary:
      'Send one notice that says only that it is a test, to the address in your notify.json, whatever kinds it asks for and whatever the hour. Says whether the address took it.',
    needs: 'nothing',
    unrecorded: true,
    run: async ({io}) => {
      const {setting, problem} = examineNotifySetting();
      if (setting === null) {
        io.out(
          `${MARKS.fail} Nothing was sent: ${problem === 'missing' ? `there is no ${NOTIFY_FILE} in your lilcaddie directory` : `your ${NOTIFY_FILE} cannot be used`}.`
        );
        io.out('  → lilcaddie doctor --away  (says what it needs)');
        return EXIT_ERROR;
      }
      const sent = await sendTestNotice(setting);
      io.out(
        sent
          ? `${MARKS.pass} The address took a test notice. Look for it on your phone: taking it is not the same as showing it.`
          : `${MARKS.fail} The address did not take a test notice: it could not be reached within a few seconds, or it refused.`
      );
      return sent ? EXIT_OK : EXIT_ERROR;
    },
  },
};
