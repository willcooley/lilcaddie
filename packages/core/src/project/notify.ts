import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {nowIso, stripBom, userDirectory} from '@lilcaddie/shared';

export const NOTIFY_FILE = 'notify.json';
export const HELD_FILE = 'notices-held.txt';
const NOTIFY_TIMEOUT_MS = 3_000;
const MAX_HELD = 500;

export const NOTICE_EVENTS = [
  'waiting',
  'completed',
  'failed',
  'stalled',
  'limit',
] as const;
export type NoticeEvent = (typeof NOTICE_EVENTS)[number];

export const DEFAULT_STALLED_MINUTES = 20;
export const DEFAULT_LIMIT_PERCENT = 80;

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

const notifySchema = z.strictObject({
  url: z.string().min(1),
  on: z
    .array(z.enum(NOTICE_EVENTS))
    .min(1)
    .default([...NOTICE_EVENTS]),
  viewer: z.string().min(1).optional(),
  heartbeat: z.string().min(1).optional(),
  quiet: z
    .strictObject({
      from: z.string().regex(TIME_OF_DAY),
      to: z.string().regex(TIME_OF_DAY),
    })
    .optional(),
  stalledAfterMinutes: z.number().int().min(5).max(720).optional(),
  limitAt: z.number().int().min(1).max(100).optional(),
});
export type NotifySetting = z.infer<typeof notifySchema>;

export interface RunNotice {
  readonly event: Exclude<NoticeEvent, 'limit'>;
  readonly project: string;
  readonly loop: string;
  readonly run: string;
}

export interface LimitNotice {
  readonly event: 'limit';
  readonly harness: string;
  readonly window: string;
  readonly used: number;
  readonly resetsAt: string;
}

export type Notice = RunNotice | LimitNotice;

const THIS_MACHINE = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isNotifyAddress(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === 'https:' ||
    (parsed.protocol === 'http:' && THIS_MACHINE.has(parsed.hostname))
  );
}

export const NOTIFY_PROBLEMS = [
  'missing',
  'unreadable',
  'invalid',
  'address',
] as const;
export type NotifyProblem = (typeof NOTIFY_PROBLEMS)[number];

export type NotifyReading =
  | {readonly setting: NotifySetting; readonly problem: null}
  | {readonly setting: null; readonly problem: NotifyProblem};

export function examineNotifySetting(): NotifyReading {
  let raw: string;
  try {
    raw = fs.readFileSync(path.join(userDirectory(), NOTIFY_FILE), 'utf8');
  } catch {
    return {setting: null, problem: 'missing'};
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(raw));
  } catch {
    return {setting: null, problem: 'unreadable'};
  }
  const parsed = notifySchema.safeParse(json);
  if (!parsed.success) return {setting: null, problem: 'invalid'};
  if (!isNotifyAddress(parsed.data.url)) {
    return {setting: null, problem: 'address'};
  }
  const {viewer, heartbeat, ...rest} = parsed.data;
  return {
    setting: {
      ...rest,
      ...(viewer !== undefined && isNotifyAddress(viewer) ? {viewer} : {}),
      ...(heartbeat !== undefined && isNotifyAddress(heartbeat)
        ? {heartbeat}
        : {}),
    },
    problem: null,
  };
}

export function readNotifySetting(): NotifySetting | null {
  return examineNotifySetting().setting;
}

export function noticeLine(notice: Notice): string {
  switch (notice.event) {
    case 'waiting':
      return `lilcaddie: ${notice.project} is waiting on you (${notice.loop}, ${notice.run}).`;
    case 'completed':
      return `lilcaddie: ${notice.project} finished a run (${notice.loop}, ${notice.run}).`;
    case 'failed':
      return `lilcaddie: ${notice.project} has a run that did not finish (${notice.loop}, ${notice.run}).`;
    case 'stalled':
      return `lilcaddie: ${notice.project} has an active run that nothing has been heard from for a while (${notice.loop}, ${notice.run}).`;
    case 'limit':
      return `lilcaddie: ${notice.harness} has used ${Math.round(notice.used)}% of its ${notice.window} limit, which starts again at ${notice.resetsAt}.`;
  }
}

export function noticeLink(
  setting: NotifySetting,
  run?: string
): string | null {
  if (setting.viewer === undefined) return null;
  const page = new URL(setting.viewer);
  page.search = '';
  page.hash =
    run === undefined ? '#/inbox' : `#/runs/${encodeURIComponent(run)}`;
  return page.toString();
}

function minutesOf(time: string): number {
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
}

export function isQuiet(setting: NotifySetting, at: string): boolean {
  if (setting.quiet === undefined) return false;
  const from = minutesOf(setting.quiet.from);
  const to = minutesOf(setting.quiet.to);
  const when = new Date(at);
  const now = when.getHours() * 60 + when.getMinutes();
  return from <= to ? now >= from && now < to : now >= from || now < to;
}

function isQuietNow(setting: NotifySetting): boolean {
  try {
    return isQuiet(setting, nowIso());
  } catch {
    return false;
  }
}

function heldFile(): string {
  return path.join(userDirectory(), HELD_FILE);
}

function heldEvents(): NoticeEvent[] {
  let text: string;
  try {
    text = fs.readFileSync(heldFile(), 'utf8');
  } catch {
    return [];
  }
  return text
    .split('\n')
    .map(line => NOTICE_EVENTS.find(known => known === line.trim()))
    .filter(event => event !== undefined)
    .slice(0, MAX_HELD);
}

function hold(event: NoticeEvent): void {
  try {
    if (heldEvents().length >= MAX_HELD) return;
    fs.mkdirSync(userDirectory(), {recursive: true});
    fs.appendFileSync(heldFile(), `${event}\n`);
  } catch {
    // A directory that cannot be written: the notice is lost, the run is not.
  }
}

const HELD_AS: Readonly<Record<NoticeEvent, string>> = {
  waiting: 'waiting on you',
  completed: 'finished',
  failed: 'did not finish',
  stalled: 'stalled',
  limit: 'close to a usage limit',
};

export function heldLine(events: readonly NoticeEvent[]): string | null {
  const counts = NOTICE_EVENTS.map(event => ({
    event,
    count: events.filter(held => held === event).length,
  })).filter(({count}) => count > 0);
  if (counts.length === 0) return null;
  return `lilcaddie: while it was quiet: ${counts
    .map(({event, count}) => `${count} ${HELD_AS[event]}`)
    .join(', ')}.`;
}

async function send(
  setting: NotifySetting,
  line: string,
  link: string | null
): Promise<boolean> {
  try {
    const response = await fetch(setting.url, {
      method: 'POST',
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        title: 'lilcaddie',
        ...(link === null ? {} : {click: link}),
      },
      body: link === null ? line : `${line} ${link}`,
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
      redirect: 'error',
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function sendHeld(): Promise<boolean> {
  const setting = readNotifySetting();
  if (setting === null || isQuietNow(setting)) return false;
  const line = heldLine(heldEvents());
  if (line === null) return false;
  try {
    fs.rmSync(heldFile(), {force: true});
  } catch {
    return false;
  }
  return send(setting, line, noticeLink(setting));
}

export async function notify(notice: Notice): Promise<boolean> {
  const setting = readNotifySetting();
  if (setting === null) return false;
  if (!setting.on.includes(notice.event)) return false;
  if (isQuietNow(setting)) {
    hold(notice.event);
    return false;
  }
  await sendHeld();
  return send(
    setting,
    noticeLine(notice),
    noticeLink(setting, notice.event === 'limit' ? undefined : notice.run)
  );
}

export const TEST_NOTICE_LINE =
  'lilcaddie: a test notice. If you can read this, notices reach you.';

export async function sendTestNotice(setting: NotifySetting): Promise<boolean> {
  return send(setting, TEST_NOTICE_LINE, noticeLink(setting));
}

export async function beat(): Promise<boolean> {
  const address = readNotifySetting()?.heartbeat;
  if (address === undefined) return false;
  try {
    const response = await fetch(address, {
      method: 'GET',
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
      redirect: 'error',
    });
    return response.ok;
  } catch {
    return false;
  }
}
