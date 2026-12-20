import {z} from 'zod';

import {
  LilCaddieError,
  PROJECT_DIR,
  errorChain,
  errorCode,
  oneLine,
  truncate,
  withoutSecrets,
} from '@lilcaddie/shared';

import {
  assertHuman,
  emit,
  projectDirectory,
  stateDirectory,
  type EngineContext,
} from '../engine/context.js';
import {checkoutSigner} from '../engine/origin.js';
import {CLUBHOUSE_LINK_ID, clubhouseLink} from '../store/schema.js';
import {
  linkMessage,
  sentKey,
  sentSignature,
  serverAddress,
} from './messages.js';
import {CLUBHOUSE_FILE, readClubhouseSetting, setServer} from './setting.js';

/** The most a server may take over linking, or over everything sent in one go. */
export const SERVER_LIMIT_MS = 5_000;
export const SETTING_LABEL = `${PROJECT_DIR}/${CLUBHOUSE_FILE}`;

/** Where a checkout asks a server to link it. */
export const LINKS_PATH = '/api/links';
const MAX_ANSWER_BYTES = 64 * 1024;
const MAX_TOLD_CHARS = 300;
const MAX_NAME_CHARS = 200;
const CODE_BYTES = 16;
const UNPRINTABLE = /[\p{Cc}\p{Cf}]/gu;

const nameSchema = z
  .string()
  .min(1)
  .max(MAX_NAME_CHARS)
  .refine(name => name.search(UNPRINTABLE) === -1, {
    error: 'holds a character that cannot be printed',
  });
/** A server's answer to a link it made. */
export const linkedSchema = z.object({
  checkout: nameSchema,
  repository: nameSchema,
});
/** What the server says this checkout is to it. */
export type LinkedCheckout = Readonly<z.infer<typeof linkedSchema>>;

const problemSchema = z.object({
  code: z.string().optional(),
  reason: z.string().min(1),
});

export interface ServerAnswer {
  readonly status: number;
  readonly ok: boolean;
  /** Undefined where the answer is not JSON. */
  readonly body: unknown;
}

export interface ServerProblem {
  /** Whether the answer is shaped as a Clubhouse server's. */
  readonly fromClubhouse: boolean;
  readonly code: string | null;
  /** In words fit to be stored and shown. */
  readonly reason: string;
}

/** Text from outside on one line, however long, without a secret or a character that cannot be printed. */
export function cleanedText(text: string): string {
  return withoutSecrets(oneLine(text).replace(UNPRINTABLE, ''));
}

/** Text from outside on one short line, without a secret or a character that cannot be printed. */
export function toldText(text: string): string {
  // The text is on one line already; the only line break left is the one `truncate` writes before its note.
  // nosemgrep: javascript.lang.security.audit.incomplete-sanitization.incomplete-sanitization
  return truncate(cleanedText(text), MAX_TOLD_CHARS).replace('\n', ' ');
}

async function readResponseText(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const body: AsyncIterable<Uint8Array> | null = response.body;
  if (body === null) return '';
  for await (const chunk of body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_ANSWER_BYTES) {
      throw new LilCaddieError(
        `The server's answer is larger than ${MAX_ANSWER_BYTES} bytes.`,
        {
          code: 'E_FETCH',
          hint: 'Check that the address is that of a Clubhouse server.',
        }
      );
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Sends JSON to a Clubhouse server. A redirect is an error: what is sent goes to the address a person named and nowhere else. */
export async function postToServer(
  server: string,
  pathname: string,
  body: Uint8Array<ArrayBuffer> | string,
  signal: AbortSignal,
  headers: Readonly<Record<string, string>> = {}
): Promise<ServerAnswer> {
  const response = await fetch(new URL(pathname, server), {
    method: 'POST',
    headers: {'content-type': 'application/json', ...headers},
    body,
    redirect: 'error',
    signal,
  });
  const text = await readResponseText(response);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // Not a Clubhouse server's answer, which each caller says in its own words.
    json = undefined;
  }
  return {status: response.status, ok: response.ok, body: json};
}

/** Why a server could not be asked. */
export function unreachedReason(error: unknown, signal: AbortSignal): string {
  if (signal.aborted) {
    return `The server did not answer within ${SERVER_LIMIT_MS / 1_000} seconds.`;
  }
  const said = toldText(errorChain(error));
  // Where a name has several addresses, Node says why each failed only in the code.
  const code = error instanceof Error ? errorCode(error.cause) : undefined;
  return `The server could not be asked: ${said}${code === undefined || said.includes(code) ? '' : ` (${code})`}`;
}

/** Why an answer is not one a Clubhouse server gives. `lacking` names what the answer was without, where that is why. */
export function unlikeServerReason(status: number, lacking?: string): string {
  const without = lacking === undefined ? '' : ` without ${lacking}`;
  return `The server answered ${status}${without}, and not as a Clubhouse server does.`;
}

/** What a server that did not do as asked said of it. */
export function problemOf(answer: ServerAnswer): ServerProblem {
  const said = problemSchema.safeParse(answer.body);
  return {
    fromClubhouse: said.success,
    code: said.data?.code ?? null,
    reason: said.success
      ? toldText(said.data.reason)
      : unlikeServerReason(answer.status),
  };
}

/** A code is 16 random bytes in base64url, so no message a checkout signs could pass as one. */
export function assertLinkCode(code: string): void {
  const bytes = Buffer.from(code, 'base64url');
  if (bytes.length === CODE_BYTES && bytes.toString('base64url') === code) {
    return;
  }
  throw new LilCaddieError('That is not a link code.', {
    code: 'E_INVALID_INPUT',
    hint: 'Copy the whole code as the server showed it, or ask the administrator for a new one. Nothing was sent.',
  });
}

/** Whether the repository names that server already. Refused where it names another. */
function isNamedServer(ctx: EngineContext, address: string): boolean {
  const named = readClubhouseSetting(projectDirectory(ctx)).server;
  if (named === null || named === address) return named !== null;
  throw new LilCaddieError(
    `This repository sends to ${named}, not to ${address}.`,
    {
      code: 'E_INVALID_INPUT',
      hint: `Link to ${named}. To move everyone who works in this repository to another server, a person changes "server" in ${SETTING_LABEL} first. This checkout's link was left as it was.`,
    }
  );
}

function keepLink(
  ctx: EngineContext,
  server: string,
  linked: LinkedCheckout
): void {
  ctx.store.write(tx => {
    const event = emit(ctx, tx, 'checkout.linked', {server, ...linked});
    const link = {
      server,
      checkout: linked.checkout,
      eventSeq: event.seq,
      linkedAt: event.createdAt,
    };
    tx.insert(clubhouseLink)
      .values({id: CLUBHOUSE_LINK_ID, ...link})
      .onConflictDoUpdate({target: clubhouseLink.id, set: link})
      .run();
    // Last, so that a file that cannot be written leaves no link behind.
    if (!isNamedServer(ctx, server)) setServer(projectDirectory(ctx), server);
  });
}

/** Links this checkout to the server whose administrator made `code`, giving it the checkout's public key. */
export async function linkCheckout(
  ctx: EngineContext,
  link: {readonly server: string; readonly code: string}
): Promise<LinkedCheckout> {
  assertHuman('link this checkout to a server');
  const server = serverAddress(link.server);
  assertLinkCode(link.code);
  isNamedServer(ctx, server);
  const signer = checkoutSigner(stateDirectory(ctx));
  const message = linkMessage({
    server,
    code: link.code,
    key: sentKey(signer.publicKey),
  });
  const body = JSON.stringify({
    message,
    signature: sentSignature(signer.sign(message)),
  });
  const signal = AbortSignal.timeout(SERVER_LIMIT_MS);
  let answer: ServerAnswer;
  try {
    answer = await postToServer(server, LINKS_PATH, body, signal);
  } catch (error) {
    throw new LilCaddieError(
      `This checkout was not linked. ${unreachedReason(error, signal)}`,
      {
        code: 'E_FETCH',
        hint: `Check that ${server} can be reached from here and run the command again. If the code is refused then, ask the administrator for a new code.`,
        cause: error,
      }
    );
  }
  const linked = linkedSchema.safeParse(answer.body);
  if (!answer.ok || !linked.success) {
    throw new LilCaddieError(
      `This checkout was not linked. ${problemOf(answer).reason}`,
      {
        code: 'E_FETCH',
        hint: 'Put right what the server says. A code works once, within 15 minutes: ask the administrator for a new one where this one was used or is older.',
      }
    );
  }
  try {
    keepLink(ctx, server, linked.data);
  } catch (error) {
    throw new LilCaddieError(
      `The server linked this checkout, but the link could not be kept here: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Put that right, ask the administrator for a new code and link again: the server knows this checkout by its key. Nothing is sent until then.',
        cause: error,
      }
    );
  }
  return linked.data;
}
