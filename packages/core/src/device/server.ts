import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import type {AddressInfo} from 'node:net';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  errorChain,
  errorCode,
  isLilCaddieError,
  nowIso,
  oneLine,
  userDirectory,
  type RunId,
} from '@lilcaddie/shared';

import {assertHuman} from '../engine/context.js';
import {
  approverKey,
  keyIdOf,
  type Approver,
  type Signer,
} from '../engine/engine.js';
import {
  assertionProblem,
  challengeFor,
  clientDataProblem,
  deviceSchema,
  passkeyKeyOf,
  passkeyPem,
  toBase64Url,
  type ApproverDevice,
} from '../engine/passkey.js';
import {SIGNING_ORIGIN, readEnrollCode} from '../engine/phone_code.js';
import {residueSent, type ResidueSent} from '../engine/residue.js';
import {findProjectRoot} from '../project/locate.js';
import {openProject} from '../project/project.js';
import {DEVICE_NAME, DEVICE_PAGE, DEVICE_SCRIPT, DEVICE_STYLE} from './page.js';

export const DEFAULT_DEVICE_PORT = 4748;
export const DEVICE_SERVER_MS = 10 * 60_000;
export const DEFAULT_LISTEN_HOURS = 8;
export const MAX_LISTEN_HOURS = 24;
export const MAX_LISTEN_APPROVALS = 12;
export const LISTEN_CHALLENGE_MS = 5 * 60_000;
const HOST = '127.0.0.1';
const MAX_BODY_BYTES = 32_768;
const MAX_ATTEMPTS = 5;
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
const KEY_PARAM = 'key';
const KEY_BYTES = 32;
const MAX_HOSTS = 8;
const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?(?::\d{1,5})?$/;
const PENDING_DIRECTORY = 'devices';
/** The number WebAuthn gives the one kind of key lilcaddie checks. */
const ES256 = -7;
const NOT_ES256 =
  'The device made a passkey of a kind lilcaddie does not check (it must be ES256).';
const NOT_THIS_SERVER =
  'This page answers only when opened from the address lilcaddie printed, which carries its key. Open that address.';

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

const pendingSchema = z.strictObject({
  name: z.string().regex(DEVICE_NAME),
  publicKey: z.string().min(1),
  device: deviceSchema,
});
export type PendingDevice = z.infer<typeof pendingSchema>;

const enrolledSchema = z.strictObject({
  publicKey: z.string().min(1).max(2_048),
  algorithm: z.number(),
  credentialId: z.string().min(1).max(1_400),
  clientDataJSON: z.string().min(1).max(8_192),
});

const approvedSchema = z.strictObject({
  credentialId: z.string().min(1).max(1_400),
  authenticatorData: z.string().min(1).max(8_192),
  clientDataJSON: z.string().min(1).max(8_192),
  signature: z.string().min(1).max(2_048),
});

export type DeviceTask =
  | {
      readonly kind: 'enroll';
      readonly name: string;
    }
  | {
      readonly kind: 'approve';
      readonly name: string;
      readonly runId?: RunId | undefined;
      readonly note?: string | undefined;
    }
  | {
      readonly kind: 'listen';
      readonly name: string;
      readonly hours?: number | undefined;
    };

export interface DeviceServerOptions {
  readonly cwd: string;
  readonly task: DeviceTask;
  readonly hosts: readonly string[];
  readonly port?: number | undefined;
  readonly listen?: string | undefined;
  readonly waitMs?: number | undefined;
  readonly onApproved?: ((run: RunId, status: string) => void) | undefined;
  /** Told what went wrong as the record of an approved run was sent; the approval stands. */
  readonly onWarning?: ((warning: string) => void) | undefined;
}

export type DeviceOutcome =
  | {
      readonly kind: 'enrolled';
      readonly name: string;
      readonly fingerprint: string;
    }
  | {
      readonly kind: 'approved';
      readonly name: string;
      readonly run: RunId;
      readonly status: string;
    }
  | {
      readonly kind: 'listened';
      readonly name: string;
      readonly runs: readonly RunId[];
      readonly why: string;
    }
  | {
      readonly kind: 'gave-up';
      readonly why: string;
    };

export interface DeviceServer {
  readonly openUrls: readonly string[];
  readonly port: number;
  readonly done: Promise<DeviceOutcome>;
  /** Ends the page, once a record on its way was sent or given up. */
  close(): Promise<void>;
}

function invalid(message: string, hint: string): LilCaddieError {
  return new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint});
}

function assertDeviceName(name: string): void {
  if (!DEVICE_NAME.test(name)) {
    throw invalid(
      `"${name}" is not a name for a device.`,
      'Use lower-case letters, digits, ".", "_" and "-", e.g. "phone".'
    );
  }
}

function pendingFile(name: string): string {
  return path.join(userDirectory(), PENDING_DIRECTORY, `${name}.json`);
}

export function readPendingDevice(name: string): PendingDevice | null {
  assertDeviceName(name);
  let text: string;
  try {
    text = fs.readFileSync(pendingFile(name), 'utf8');
  } catch {
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  const parsed = pendingSchema.safeParse(json);
  if (!parsed.success || passkeyKeyOf(parsed.data.publicKey) === null) {
    throw invalid(
      `${pendingFile(name)} does not hold a passkey.`,
      `Delete it and make the passkey again with \`lilcaddie device add ${name}\`.`
    );
  }
  return parsed.data;
}

export function forgetPendingDevice(name: string): void {
  if (DEVICE_NAME.test(name)) fs.rmSync(pendingFile(name), {force: true});
}

export function deviceFingerprint(publicKeyPem: string): string | null {
  const key = passkeyKeyOf(publicKeyPem);
  return key === null ? null : keyIdOf(key);
}

/** Keeps a passkey for a person to confirm, and gives its fingerprint. */
function keepPendingDevice(pending: PendingDevice): string {
  const file = pendingFile(pending.name);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify(pending, null, 2)}\n`, {
    mode: 0o600,
  });
  return deviceFingerprint(pending.publicKey) ?? '';
}

/**
 * Keeps the passkey a phone made on the website's page, from the code the page
 * gave, for a person to confirm. Gives its fingerprint, to compare with the
 * one the phone shows: nothing else says the code came from that phone.
 */
export function takeEnrollCode(name: string, code: string): string {
  assertHuman('make a phone an approver');
  assertDeviceName(name);
  const made = readEnrollCode(code);
  const again = `Make the passkey again on the phone, on the page \`lilcaddie device add ${name} --site\` names.`;
  if (made.algorithm !== ES256) throw invalid(NOT_ES256, again);
  const publicKey = passkeyPem(made.publicKey);
  if (publicKey === null) {
    throw invalid('The passkey’s public key could not be read.', again);
  }
  return keepPendingDevice({
    name,
    publicKey,
    device: {
      credentialId: made.credentialId,
      rpId: new URL(SIGNING_ORIGIN).hostname,
      origin: SIGNING_ORIGIN,
    },
  });
}

function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string): Buffer =>
    createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

function originOf(host: string): string {
  const name = host.split(':')[0];
  return `${name === 'localhost' ? 'http' : 'https'}://${host}`;
}

function enrolledDevice(
  approvers: readonly Approver[],
  name: string
): (Approver & {readonly device: ApproverDevice}) | null {
  const found = approvers.find(approver => approver.name === name);
  return found?.device === undefined ? null : {...found, device: found.device};
}

export async function startDeviceServer(
  options: DeviceServerOptions
): Promise<DeviceServer> {
  assertHuman('serve a page a device enrolls or approves on');
  const port = options.port ?? DEFAULT_DEVICE_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw invalid(
      `"${String(port)}" is not a port.`,
      'Use a whole number from 1 to 65535, or 0 to let the system choose.'
    );
  }
  const hosts = options.hosts.map(host => host.trim().toLowerCase());
  if (
    hosts.length === 0 ||
    hosts.length > MAX_HOSTS ||
    hosts.some(host => !HOST_PATTERN.test(host))
  ) {
    throw invalid(
      'A device opens this page under a name, and none that will do was given.',
      'Give the name your private network gives this machine with --host, e.g. `box.tailnet.ts.net`, whose own proxy serves it over https. A passkey works on an https page or on `localhost`, and nowhere else.'
    );
  }
  const {task} = options;
  assertDeviceName(task.name);
  const listenHours =
    task.kind === 'listen' ? (task.hours ?? DEFAULT_LISTEN_HOURS) : 0;
  if (
    task.kind === 'listen' &&
    (!Number.isInteger(listenHours) ||
      listenHours < 1 ||
      listenHours > MAX_LISTEN_HOURS)
  ) {
    throw invalid(
      `${listenHours} is not a number of hours to keep the page open.`,
      `Give a whole number from 1 to ${MAX_LISTEN_HOURS}. A page that approves is open for a time a person chose, and then closes.`
    );
  }
  const root = findProjectRoot(options.cwd);

  let challenge: string;
  let summary: Record<string, string | null>;
  // What the run rested on, as `lilcaddie residue` prints it: the page lists it before it asks for the passkey.
  let residue: ResidueSent | null = null;
  let device: (Approver & {readonly device: ApproverDevice}) | null = null;
  let message = '';
  let run: RunId | null = null;
  let shownAt: number | null = null;
  const approvedRuns: RunId[] = [];
  const prepare = (
    runId: RunId | undefined,
    note: string | undefined
  ): void => {
    const session = openProject(root, {actor: 'device-server'});
    try {
      device = enrolledDevice(session.project.approvers, task.name);
      if (device === null) {
        throw invalid(
          `No device named "${task.name}" is enrolled in this project.`,
          'Enroll it first: `lilcaddie device add <name>`, then `lilcaddie device confirm <name>`.'
        );
      }
      const toSign = session.engine.approvalToSign(runId, {
        by: task.name,
        note,
      });
      ({message} = toSign);
      run = toSign.run.id;
      challenge = challengeFor(message);
      summary = {
        device: task.name,
        project: path.basename(root),
        run: toSign.run.id,
        loop: toSign.run.loop,
        phase: toSign.run.phase,
        goal: toSign.run.goal === null ? null : oneLine(toSign.run.goal),
        note: note ?? null,
      };
      residue = residueSent(() => session.engine.runResidue(toSign.run.id));
    } finally {
      session.close();
    }
  };
  if (task.kind === 'enroll') {
    challenge = toBase64Url(randomBytes(32));
    summary = {device: task.name};
  } else if (task.kind === 'approve') {
    challenge = '';
    summary = {};
    prepare(task.runId, task.note);
  } else {
    challenge = '';
    summary = {device: task.name, project: path.basename(root)};
    const session = openProject(root, {actor: 'device-server'});
    try {
      if (enrolledDevice(session.project.approvers, task.name) === null) {
        throw invalid(
          `No device named "${task.name}" is enrolled in this project.`,
          'Enroll it first: `lilcaddie device add <name>`, then `lilcaddie device confirm <name>`.'
        );
      }
    } finally {
      session.close();
    }
  }

  const key = randomBytes(KEY_BYTES).toString('hex');
  let listeningOn = 0;
  const cookieName = (): string => `lilcaddie_device_${listeningOn}`;
  const carriesKey = (request: http.IncomingMessage): boolean =>
    (request.headers.cookie ?? '').split(';').some(part => {
      const [name, value] = part.trim().split('=');
      return name === cookieName() && sameSecret(value ?? '', key);
    });

  let finish: (outcome: DeviceOutcome) => void = () => undefined;
  const done = new Promise<DeviceOutcome>(resolve => {
    finish = resolve;
  });
  let finished = false;
  const end = (outcome: DeviceOutcome): void => {
    if (finished) return;
    finished = true;
    finish(outcome);
  };
  /** What a page that approves one run has done, while the run's record is sent: it takes no other answer then, and whatever ends it ends it with this. */
  let approval: DeviceOutcome | null = null;
  /** The answers being dealt with, each with the project open until its record was sent. */
  const answering = new Set<Promise<void>>();
  let attempts = 0;

  const send = (
    response: http.ServerResponse,
    status: number,
    type: string,
    body: string
  ): void => {
    response.writeHead(status, {...SECURITY_HEADERS, 'content-type': type});
    response.end(body);
  };
  const sendJson = (
    response: http.ServerResponse,
    status: number,
    body: unknown
  ): void => {
    send(
      response,
      status,
      'application/json; charset=utf-8',
      JSON.stringify(body)
    );
  };
  const refuse = (response: http.ServerResponse, why: string): void => {
    attempts += 1;
    sendJson(response, 400, {error: why});
    if (attempts >= MAX_ATTEMPTS) {
      end({kind: 'gave-up', why: `Too many answers did not hold. ${why}`});
    }
  };

  const enroll = (
    response: http.ServerResponse,
    body: unknown,
    host: string
  ): void => {
    const parsed = enrolledSchema.safeParse(body);
    if (!parsed.success) {
      refuse(response, 'That is not a passkey as a browser sends one.');
      return;
    }
    if (parsed.data.algorithm !== ES256) {
      refuse(response, NOT_ES256);
      return;
    }
    const origin = originOf(host);
    const problem = clientDataProblem(parsed.data.clientDataJSON, {
      type: 'webauthn.create',
      challenge,
      origin,
    });
    const publicKey = passkeyPem(parsed.data.publicKey);
    const about = deviceSchema.safeParse({
      credentialId: parsed.data.credentialId,
      rpId: host.split(':')[0],
      origin,
    });
    if (problem !== null || publicKey === null || !about.success) {
      refuse(
        response,
        problem === null
          ? 'The passkey’s public key could not be read.'
          : `The passkey ${problem}.`
      );
      return;
    }
    const pending: PendingDevice = {
      name: task.name,
      publicKey,
      device: about.data,
    };
    const fingerprint = keepPendingDevice(pending);
    sendJson(response, 200, {fingerprint});
    end({kind: 'enrolled', name: task.name, fingerprint});
  };

  const approve = async (
    response: http.ServerResponse,
    body: unknown
  ): Promise<void> => {
    const parsed = approvedSchema.safeParse(body);
    if (!parsed.success || device === null || run === null) {
      refuse(response, 'That is not a signature as a browser sends one.');
      return;
    }
    if (
      task.kind === 'listen' &&
      (shownAt === null || Date.parse(nowIso()) - shownAt > LISTEN_CHALLENGE_MS)
    ) {
      sendJson(response, 409, {
        error:
          'What this page showed is too old to sign. Open the page again and approve what it shows then.',
      });
      return;
    }
    const enrolledKey = approverKey(device);
    if (
      enrolledKey === null ||
      parsed.data.credentialId !== device.device.credentialId
    ) {
      refuse(
        response,
        `That passkey is not the one enrolled as "${task.name}".`
      );
      return;
    }
    const fields = {
      authenticatorData: parsed.data.authenticatorData,
      clientDataJSON: parsed.data.clientDataJSON,
    };
    const problem = assertionProblem(
      enrolledKey,
      device.device,
      message,
      parsed.data.signature,
      fields
    );
    if (problem !== null) {
      refuse(response, `The signature ${problem}. Nothing was recorded.`);
      return;
    }
    const signer: Signer = {
      keyId: keyIdOf(enrolledKey),
      webauthn: fields,
      sign: asked => {
        if (asked !== message) {
          throw new LilCaddieError(
            'The record or the working tree changed after this page was shown, so what the device signed is no longer what would be approved. Nothing was recorded.',
            {
              code: 'E_CONCURRENT',
              hint: 'Start `lilcaddie device approve` again and approve what it shows then.',
            }
          );
        }
        return parsed.data.signature;
      },
    };
    const session = openProject(root, {
      actor: `device:${task.name}`,
      signer: () => signer,
    });
    try {
      // The page showed no held decisions (a device signs only a run that has none), so one recorded since refuses this.
      const approved = session.engine.approveRun(run, {
        by: task.name,
        note: task.kind === 'approve' ? task.note : undefined,
        decisions: [],
      });
      sendJson(response, 200, {
        run: approved.id,
        status: approved.status,
        ...(task.kind === 'listen' ? {again: true} : {}),
      });
      if (task.kind === 'listen') {
        shownAt = null;
        run = null;
        approvedRuns.push(approved.id);
        options.onApproved?.(approved.id, approved.status);
        if (approvedRuns.length >= MAX_LISTEN_APPROVALS) {
          end({
            kind: 'listened',
            name: task.name,
            runs: approvedRuns,
            why: `It has approved ${MAX_LISTEN_APPROVALS} runs, which is as many as one page does.`,
          });
        }
      } else {
        approval = {
          kind: 'approved',
          name: task.name,
          run: approved.id,
          status: approved.status,
        };
      }
      for (const warning of await session.engine.sendAfterRunMoved()) {
        options.onWarning?.(warning);
      }
      if (approval !== null) end(approval);
    } finally {
      session.close();
    }
  };

  const answer = (
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): void => {
    const host = (request.headers.host ?? '').toLowerCase();
    if (!hosts.includes(host)) {
      sendJson(response, 403, {
        error: 'This page answers only at the address lilcaddie printed.',
      });
      return;
    }
    const {pathname, searchParams} = new URL(
      request.url ?? '/',
      `http://${HOST}`
    );
    if (request.method === 'GET') {
      const offered = pathname === '/' ? searchParams.get(KEY_PARAM) : null;
      if (offered !== null) {
        if (!sameSecret(offered, key)) {
          sendJson(response, 403, {error: NOT_THIS_SERVER});
          return;
        }
        response.writeHead(302, {
          ...SECURITY_HEADERS,
          location: '/',
          'set-cookie': `${cookieName()}=${key}; HttpOnly; SameSite=Strict; Path=/${
            task.kind === 'listen' ? `; Max-Age=${listenHours * 3_600}` : ''
          }`,
        });
        response.end();
        return;
      }
      if (pathname === '/') {
        send(response, 200, 'text/html; charset=utf-8', DEVICE_PAGE);
        return;
      }
      if (pathname === '/app.js') {
        send(response, 200, 'text/javascript; charset=utf-8', DEVICE_SCRIPT);
        return;
      }
      if (pathname === '/app.css') {
        send(response, 200, 'text/css; charset=utf-8', DEVICE_STYLE);
        return;
      }
      if (pathname === '/api/task') {
        if (!carriesKey(request)) {
          sendJson(response, 401, {error: NOT_THIS_SERVER});
          return;
        }
        if (task.kind === 'listen') {
          try {
            prepare(undefined, undefined);
            shownAt = Date.parse(nowIso());
          } catch (error) {
            shownAt = null;
            run = null;
            if (!isLilCaddieError(error)) throw error;
            sendJson(response, 200, {
              kind: 'idle',
              summary: {device: task.name, project: path.basename(root)},
              why: error.message,
            });
            return;
          }
        }
        sendJson(response, 200, {
          kind: task.kind === 'listen' ? 'approve' : task.kind,
          challenge,
          rpId: host.split(':')[0],
          credentialId: device?.device.credentialId ?? null,
          summary,
          ...(residue === null ? {} : {residue}),
        });
        return;
      }
      sendJson(response, 404, {error: `There is nothing at ${pathname}.`});
      return;
    }
    if (request.method !== 'POST' || pathname !== '/api/answer') {
      response.setHeader('allow', 'GET, POST');
      sendJson(response, 405, {
        error: 'This page takes one answer and no more.',
      });
      return;
    }
    if (!carriesKey(request)) {
      sendJson(response, 401, {error: NOT_THIS_SERVER});
      return;
    }
    const origin = request.headers.origin;
    if (origin !== undefined && origin !== originOf(host)) {
      sendJson(response, 403, {error: 'That request came from another page.'});
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    request.on('end', () => {
      // Asked only now: the page can have ended, or had its answer, while this one was coming in.
      if (finished || approval !== null) {
        sendJson(response, 409, {error: 'This page has had its answer.'});
        return;
      }
      if (size > MAX_BODY_BYTES) {
        sendJson(response, 413, {error: 'That is more than this page takes.'});
        return;
      }
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        refuse(response, 'That is not JSON.');
        return;
      }
      const failed = (error: unknown): void => {
        if (response.writableEnded) return;
        sendJson(response, isLilCaddieError(error) ? 409 : 500, {
          error: errorChain(error),
        });
      };
      try {
        if (task.kind === 'enroll') enroll(response, body, host);
        else {
          const answered = approve(response, body)
            .catch(failed)
            .finally(() => answering.delete(answered));
          answering.add(answered);
        }
      } catch (error) {
        failed(error);
      }
    });
  };

  const server = http.createServer((request, response) => {
    try {
      answer(request, response);
    } catch (error) {
      if (response.headersSent) {
        response.end();
        return;
      }
      sendJson(response, 500, {error: errorChain(error)});
    }
  });
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, options.listen ?? HOST, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    throw new LilCaddieError(
      errorCode(error) === 'EADDRINUSE'
        ? `Port ${port} is already in use.`
        : `The device page could not be served: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Pass --port with another number (0 picks a free one).',
        cause: error,
      }
    );
  }
  listeningOn = (server.address() as AddressInfo).port;
  const timer = setTimeout(
    () => {
      end(
        task.kind === 'listen'
          ? {
              kind: 'listened',
              name: task.name,
              runs: approvedRuns,
              why: `Its ${listenHours} hour(s) are up.`,
            }
          : (approval ?? {
              kind: 'gave-up',
              why: 'Nobody answered in time. Nothing was recorded.',
            })
      );
    },
    options.waitMs ??
      (task.kind === 'listen' ? listenHours * 3_600_000 : DEVICE_SERVER_MS)
  );
  timer.unref();

  const shut = async (): Promise<void> => {
    clearTimeout(timer);
    end(
      task.kind === 'listen'
        ? {
            kind: 'listened',
            name: task.name,
            runs: approvedRuns,
            why: 'It was stopped.',
          }
        : (approval ?? {
            kind: 'gave-up',
            why: 'The page was closed before it was answered.',
          })
    );
    await new Promise<void>(resolve => {
      server.close(() => {
        resolve();
      });
      server.closeAllConnections();
    });
    await Promise.all(answering);
  };
  let closing: Promise<void> | null = null;
  return {
    openUrls: hosts.map(host => `${originOf(host)}/?${KEY_PARAM}=${key}`),
    port: listeningOn,
    done,
    close: () => (closing ??= shut()),
  };
}
