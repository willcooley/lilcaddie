/**
 * Where a project's hub listens, and the note it leaves so that other
 * processes on this machine can find it.
 *
 * The hub listens on a named pipe (Windows) or a Unix socket, never a TCP
 * port. A web page cannot open either, which removes the whole class of
 * attack where a page elsewhere talks to a server on this machine. Other
 * local users can still reach a pipe, so every request also carries a token:
 * a secret made when the hub starts and kept in the project's state
 * directory, which is not committed.
 *
 * FAILURE DIRECTION: a note that is missing or unreadable means "no hub is
 * running here". A crashed hub must not stop the next one from starting.
 */
import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {z} from 'zod';

import {sha256} from '@looprig/shared';

import {resolveStoreFile} from '../project/locate.js';

/** The note's file name, beside the store. */
const HUB_FILE = 'hub.json';
/** How much of the project path's hash names the pipe. */
const ENDPOINT_ID_CHARS = 16;
const TOKEN_BYTES = 32;
/** Readable and writable by the owner only. Windows ignores it. */
const OWNER_ONLY = 0o600;

/** What a running hub writes down about itself. Parsed when read back. */
const hubInfoSchema = z.strictObject({
  pid: z.number().int().positive(),
  /** The named pipe or socket path it listens on. */
  endpoint: z.string().min(1),
  /** The secret every request must carry. */
  token: z.string().min(1),
  startedAt: z.string().min(1),
});
export type HubInfo = z.infer<typeof hubInfoSchema>;

/**
 * The pipe or socket for the project rooted at `root`. The same root always
 * gives the same name, and two projects never share one.
 */
export function hubEndpoint(root: string): string {
  const resolved = path.resolve(root);
  // Windows paths differ only by case when they name the same directory.
  const id = sha256(
    process.platform === 'win32' ? resolved.toLowerCase() : resolved
  ).slice(0, ENDPOINT_ID_CHARS);
  return process.platform === 'win32'
    ? `\\\\.\\pipe\\looprig-hub-${id}`
    : // Not under the project: a socket path has a short length limit.
      path.join(os.tmpdir(), `looprig-hub-${id}.sock`);
}

/** A new secret for one run of the hub. */
export function newHubToken(): string {
  return randomBytes(TOKEN_BYTES).toString('hex');
}

function hubFile(root: string): string {
  return path.join(path.dirname(resolveStoreFile(root)), HUB_FILE);
}

/** The note left by the hub of the project at `root`, or null if none. */
export function readHubInfo(root: string): HubInfo | null {
  let raw: string;
  try {
    raw = fs.readFileSync(hubFile(root), 'utf8');
  } catch {
    // No note: no hub has started here, or the last one stopped cleanly.
    return null;
  }
  try {
    const parsed = hubInfoSchema.safeParse(JSON.parse(raw) as unknown);
    if (!parsed.success) return null;
    // A project's hub listens in one place, which follows from where the
    // project is. A note that names another was not written by its hub:
    // whoever wrote it would be sent the token and every message, and
    // could answer "sent" for messages it dropped. No hub, as far as a
    // client is concerned; the message is then recorded without one.
    return parsed.data.endpoint === hubEndpoint(root) ? parsed.data : null;
  } catch {
    // Not JSON: a half-written note from a hub that died. See the header.
    return null;
  }
}

/** Writes the note for the project at `root`, replacing any earlier one. */
export function writeHubInfo(root: string, info: HubInfo): void {
  const file = hubFile(root);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  // Removed first so the mode applies: it is only set when a file is made.
  fs.rmSync(file, {force: true});
  fs.writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`, {
    mode: OWNER_ONLY,
  });
}

/**
 * Removes the note, but only if it is still the one that `token` wrote: a
 * hub that is stopping must not remove the note of the hub that replaced it.
 */
export function removeHubInfo(root: string, token: string): void {
  if (readHubInfo(root)?.token !== token) return;
  fs.rmSync(hubFile(root), {force: true});
}
