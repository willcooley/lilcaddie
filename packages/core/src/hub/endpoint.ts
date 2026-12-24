import {randomBytes} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {z} from 'zod';

import {LilCaddieError, readSmallFile, sha256} from '@lilcaddie/shared';

import {resolveStoreFile} from '../project/locate.js';

const HUB_FILE = 'hub.json';
const ENDPOINT_ID_CHARS = 16;
const TOKEN_BYTES = 32;
const OWNER_ONLY = 0o600;
const OWNER_ONLY_DIRECTORY = 0o700;

const hubInfoSchema = z.strictObject({
  pid: z.number().int().positive(),
  endpoint: z.string().min(1),
  token: z.string().min(1),
  startedAt: z.string().min(1),
});
export type HubInfo = z.infer<typeof hubInfoSchema>;

export function hubEndpoint(root: string): string {
  const resolved = path.resolve(root);
  const id = sha256(
    process.platform === 'win32' ? resolved.toLowerCase() : resolved
  ).slice(0, ENDPOINT_ID_CHARS);
  return process.platform === 'win32'
    ? `\\\\.\\pipe\\lilcaddie-hub-${id}`
    : path.join(hubSocketDirectory(), `hub-${id}.sock`);
}

function hubSocketDirectory(): string {
  return path.join(os.tmpdir(), `lilcaddie-${os.userInfo().uid}`);
}

export function claimSocketDirectory(): void {
  if (process.platform === 'win32') return;
  const directory = hubSocketDirectory();
  fs.mkdirSync(directory, {recursive: true, mode: OWNER_ONLY_DIRECTORY});
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || stat.uid !== os.userInfo().uid) {
    throw new LilCaddieError(
      `${directory} is where this hub would listen, and it is not a folder of yours.`,
      {
        code: 'E_STORE',
        hint: 'Something else on this machine made it. Look at what it is (`ls -ld`), remove it if it should not be there, and start the hub again.',
      }
    );
  }
  fs.chmodSync(directory, OWNER_ONLY_DIRECTORY);
}

export function newHubToken(): string {
  return randomBytes(TOKEN_BYTES).toString('hex');
}

const MAX_HUB_FILE_BYTES = 64 * 1024;

function hubFile(root: string): string {
  return path.join(path.dirname(resolveStoreFile(root)), HUB_FILE);
}

export function readHubInfo(root: string): HubInfo | null {
  const raw = readSmallFile(hubFile(root), MAX_HUB_FILE_BYTES);
  if (raw === null) return null;
  try {
    const parsed = hubInfoSchema.safeParse(JSON.parse(raw) as unknown);
    if (!parsed.success) return null;
    return parsed.data.endpoint === hubEndpoint(root) ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeHubInfo(root: string, info: HubInfo): void {
  const file = hubFile(root);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.rmSync(file, {force: true});
  fs.writeFileSync(file, `${JSON.stringify(info, null, 2)}\n`, {
    mode: OWNER_ONLY,
  });
}

export function removeHubInfo(root: string, token: string): void {
  if (readHubInfo(root)?.token !== token) return;
  fs.rmSync(hubFile(root), {force: true});
}
