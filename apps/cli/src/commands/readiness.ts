import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  examineNotifySetting,
  loadProject,
  readLimits,
  watchSetting,
  websitePhones,
  type NotifyProblem,
} from '@lilcaddie/core';
import {readSandboxSetting} from '@lilcaddie/harness';
import {MARKS, nowIso, userDirectory} from '@lilcaddie/shared';
import {VIEWER_KEY_FILE} from '@lilcaddie/viewer';

export type Verdict = 'ok' | 'problem' | 'note';

export interface Finding {
  readonly verdict: Verdict;
  readonly text: string;
  readonly fix?: string;
}

export const VERDICT_MARK: Readonly<Record<Verdict, string>> = {
  ok: MARKS.pass,
  problem: MARKS.fail,
  note: MARKS.none,
};

export function printFindings(
  io: {out(text: string): void},
  findings: readonly Finding[]
): void {
  for (const finding of findings) {
    io.out(`${VERDICT_MARK[finding.verdict]} ${finding.text}`);
    if (finding.fix !== undefined && finding.verdict !== 'ok') {
      io.out(`  → ${finding.fix}`);
    }
  }
}

const NOTIFY_WRONG: Readonly<
  Record<Exclude<NotifyProblem, 'missing'>, string>
> = {
  unreadable: 'is not JSON',
  invalid:
    'holds something it may not: a key lilcaddie does not know, or a value of the wrong kind',
  address:
    'names an address a notice may not go to: only https, or http to this machine',
};

const NOTIFY_EXAMPLE =
  '{"url": "https://ntfy.sh/<a topic only you know>", "viewer": "https://<this machine, by your private network’s name>/"}';

function hostOf(address: string): string {
  try {
    return new URL(address).host;
  } catch {
    return 'an address';
  }
}

function noticeFindings(): Finding[] {
  const file = path.join(userDirectory(), 'notify.json');
  const {setting, problem} = examineNotifySetting();
  if (problem === 'missing') {
    return [
      {
        verdict: 'note',
        text: 'No notices: nothing tells you when a run stops for you, ends, or goes quiet. You would have to look.',
        fix: `Write ${file}: ${NOTIFY_EXAMPLE}. Then: lilcaddie notify test`,
      },
    ];
  }
  if (setting === null) {
    return [
      {
        verdict: 'problem',
        text: `${file} ${NOTIFY_WRONG[problem]}, so no notice is sent.`,
        fix: `It may hold url, on, viewer, heartbeat, quiet, stalledAfterMinutes and limitAt. The least it needs: ${NOTIFY_EXAMPLE}`,
      },
    ];
  }
  const watch = watchSetting(setting);
  const findings: Finding[] = [
    {
      verdict: 'ok',
      text: `Notices go to ${hostOf(setting.url)}, for: ${setting.on.join(', ')}. Whether they arrive: lilcaddie notify test`,
    },
    setting.viewer === undefined
      ? {
          verdict: 'note',
          text: 'A notice carries no link, so there is nothing to tap: you open the viewer yourself.',
          fix: `Add "viewer" to ${file}: the address this machine’s viewer is at from your phone.`,
        }
      : {
          verdict: 'ok',
          text: `A notice links to the viewer at ${hostOf(setting.viewer)}: a run’s notice to that run’s page.`,
        },
    setting.heartbeat === undefined
      ? {
          verdict: 'note',
          text: 'No heartbeat: if this machine goes to sleep or loses its network, nothing is sent, and from a phone that reads as work still going on.',
          fix: `Add "heartbeat" to ${file}: an address of a service that tells you when it stops being asked for (a healthchecks.io check is one). \`lilcaddie away\` asks for it every few minutes.`,
        }
      : {
          verdict: 'ok',
          text: `A heartbeat goes to ${hostOf(setting.heartbeat)} while \`lilcaddie away\` runs.`,
        },
  ];
  if (setting.on.includes('stalled') || setting.on.includes('limit')) {
    findings.push({
      verdict: 'note',
      text: `"stalled" (an active run not heard from for ${watch.stalledAfterMinutes} minutes) and "limit" (a usage limit ${watch.limitAt}% used) are sent only while something keeps watch.`,
      fix: 'lilcaddie away  (leave it running in a terminal on this machine)',
    });
  }
  if (setting.quiet !== undefined) {
    findings.push({
      verdict: 'ok',
      text: `Quiet from ${setting.quiet.from} to ${setting.quiet.to}: notices are counted then, and the count is sent afterwards.`,
    });
  }
  return findings;
}

function viewerFinding(): Finding {
  return fs.existsSync(path.join(userDirectory(), VIEWER_KEY_FILE))
    ? {
        verdict: 'ok',
        text: 'The viewer’s key is kept, so the address you saved on your phone goes on working.',
      }
    : {
        verdict: 'note',
        text: 'The viewer makes a new key each time it starts, so an address saved on your phone stops working when it is started again.',
        fix: 'lilcaddie away --host <this machine, by your private network’s name>  (or: lilcaddie view --host <name> --keep-key --no-open)',
      };
}

function limitsFinding(): Finding {
  let read = false;
  try {
    read = readLimits(nowIso()).length > 0;
  } catch {
    // An unreadable file is no reading.
  }
  return read
    ? {
        verdict: 'ok',
        text: 'A usage limit has been read from Claude Code, so a "limit" notice can be sent.',
      }
    : {
        verdict: 'note',
        text: 'No usage limit has been read, so no "limit" notice can be sent. Only Claude Code says how much of a subscription is used, and only to its status line.',
        fix: 'lilcaddie statusline install  (a person runs it, not an agent)',
      };
}

function approvalFindings(root: string): Finding[] {
  let waits: boolean;
  let devices: readonly string[];
  let phones: readonly string[];
  try {
    const project = loadProject(root);
    waits = [...project.loops.values()].some(loop =>
      loop.phases.some(phase => phase.gates.some(g => g.type === 'approval'))
    );
    devices = project.approvers
      .filter(approver => approver.device !== undefined)
      .map(approver => approver.name);
    phones = websitePhones(project.approvers).map(({name}) => name);
  } catch {
    return [];
  }
  if (!waits) return [];
  if (phones.length > 0) {
    return [
      {
        verdict: 'ok',
        text: `A run that waits for you can be answered from ${phones.join(', ')}, through the chat: the agent runs lilcaddie device link and gives you the address. A run itself only in a git repository, a held decision anywhere.`,
      },
    ];
  }
  const sandboxed = readSandboxSetting(root) !== null;
  if (devices.length > 0 && sandboxed) {
    return [
      {
        verdict: 'ok',
        text: `A run that waits for approval can be approved from ${devices.join(', ')}: lilcaddie device approve, started at a terminal on this machine, serves the page.`,
      },
    ];
  }
  return [
    {
      verdict: 'note',
      text: `A run that waits for approval waits for a terminal on this machine: from a phone, that is an SSH app.${devices.length > 0 ? ' The device enrolled here approves only where the record is kept in the sandbox. One enrolled with --site can answer from the chat.' : ''}`,
      fix:
        devices.length > 0
          ? 'lilcaddie sandbox on'
          : 'To answer from the chat with the phone’s own lock instead: lilcaddie device add phone --site',
    },
  ];
}

export function awayFindings(root: string | null): Finding[] {
  return [
    ...noticeFindings(),
    viewerFinding(),
    limitsFinding(),
    ...(root === null ? [] : approvalFindings(root)),
    {
      verdict: 'note',
      text: 'lilcaddie does not keep this machine awake. A machine that sleeps stops every session on it.',
      fix: 'Set it not to sleep while it is plugged in, in the system’s own power settings.',
    },
  ];
}
