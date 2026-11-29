/**
 * Talking to a project's hub from another process: is it running, send a
 * message through it, and listen.
 *
 * FAILURE DIRECTION: sending never loses a message for want of a hub. With
 * no hub running the message is still recorded in the ledger, and the caller
 * is told that nobody was notified. Listening does need a hub, and says so.
 */
import * as http from 'node:http';
import {z} from 'zod';

import {LooprigError, errorChain} from '@looprig/shared';

import {
  agentMessageSchema,
  messageInputSchema,
  type AgentMessage,
  type MessageInput,
} from '../agent/messages.js';
import {findProjectRoot} from '../project/locate.js';
import {postMessage} from '../project/message_log.js';
import {readHubInfo, type HubInfo} from './endpoint.js';
import {
  ACTOR_HEADER,
  ACTOR_PATTERN,
  HUB_PATHS,
  MESSAGE_STREAM_EVENT,
  healthSchema,
  hubProblemSchema,
  publishedSchema,
  type HubHealth,
} from './wire.js';

/** How long one request to the hub may take (ENGINEERING.md D10). */
const REQUEST_TIMEOUT_MS = 5_000;
/** The most a hub's answer, or one unfinished stream event, may hold. */
const MAX_RESPONSE_CHARS = 1024 * 1024;
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;

/** Thrown inside this module when nothing answers at the hub's address. */
class Unreachable extends Error {}

interface Answer {
  readonly status: number;
  readonly text: string;
}

function headers(info: HubInfo): Record<string, string> {
  return {authorization: `Bearer ${info.token}`};
}

/** One request and its whole answer. Rejects `Unreachable` if none comes. */
function call(
  info: HubInfo,
  method: 'GET' | 'POST',
  path: string,
  body?: string,
  actor?: string
): Promise<Answer> {
  return new Promise<Answer>((resolve, reject) => {
    const request = http.request(
      {
        socketPath: info.endpoint,
        method,
        path,
        headers: {
          ...headers(info),
          ...(body === undefined
            ? {}
            : {'content-type': 'application/json; charset=utf-8'}),
          ...(actor !== undefined && ACTOR_PATTERN.test(actor)
            ? {[ACTOR_HEADER]: actor}
            : {}),
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      response => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          text += chunk;
          if (text.length > MAX_RESPONSE_CHARS) {
            request.destroy(new Unreachable('The hub sent too much.'));
          }
        });
        response.on('end', () => {
          resolve({status: response.statusCode ?? 0, text});
        });
      }
    );
    request.on('timeout', () => {
      request.destroy(new Unreachable('The hub did not answer in time.'));
    });
    request.on('error', error => {
      reject(new Unreachable(errorChain(error), {cause: error}));
    });
    request.end(body);
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Not JSON: whatever schema it is checked against will refuse it.
    return undefined;
  }
}

/** What the hub said was wrong, or its raw answer if it gave no reason. */
function problemIn(answer: Answer): string {
  const parsed = hubProblemSchema.safeParse(parseJson(answer.text));
  return parsed.success
    ? parsed.data.error
    : `The hub answered ${answer.status}.`;
}

const NOT_RUNNING_HINT =
  'Start it with `looprig hub`, in a terminal that stays open.';

/**
 * How the hub of the project at or above `cwd` is doing, or null when none
 * is running there.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when there is no project.
 */
export async function hubHealth(cwd: string): Promise<HubHealth | null> {
  const info = readHubInfo(findProjectRoot(cwd));
  if (info === null) return null;
  let answer: Answer;
  try {
    answer = await call(info, 'GET', HUB_PATHS.health);
  } catch (error) {
    // A note with nothing behind it: the hub that wrote it has gone.
    if (error instanceof Unreachable) return null;
    throw error;
  }
  const parsed = healthSchema.safeParse(parseJson(answer.text));
  // Something else answers there, or with another token: not our hub.
  return answer.status === HTTP_OK && parsed.success ? parsed.data : null;
}

/** What became of a message that was sent. */
export interface Sent {
  readonly message: AgentMessage;
  /**
   * How many subscribers were handed it as it was recorded, or null when no
   * hub is running: it is in the ledger and nobody has been told.
   */
  readonly delivered: number | null;
}

/**
 * Sends one message for the project at or above `cwd`: recorded in the
 * ledger, then handed at once to everyone subscribed to its `to` name.
 *
 * @param actor Who is calling: the interface and the caller it knows, e.g.
 *     `mcp:claude-code`. Recorded on the ledger event, through the hub or
 *     without one, and shown with the message as who sent it.
 * @throws LooprigError `E_INVALID_INPUT` when `input` is not a message,
 *     `E_NOT_INITIALIZED` when there is no project, and `E_STORE` when the
 *     hub could not record it.
 */
export async function sendMessage(
  cwd: string,
  input: MessageInput,
  actor: string
): Promise<Sent> {
  const parsed = messageInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new LooprigError(
      `That is not a message: ${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give `from` and `to` as agent names and `body` as text.',
      }
    );
  }
  const root = findProjectRoot(cwd);
  const info = readHubInfo(root);
  if (info !== null) {
    let answer: Answer | null;
    try {
      answer = await call(
        info,
        'POST',
        HUB_PATHS.messages,
        JSON.stringify(parsed.data),
        actor
      );
    } catch (error) {
      if (!(error instanceof Unreachable)) throw error;
      // The hub has gone: record it ourselves, below.
      answer = null;
    }
    if (answer !== null) {
      const published = publishedSchema.safeParse(parseJson(answer.text));
      if (answer.status === HTTP_CREATED && published.success) {
        return published.data;
      }
      throw new LooprigError(
        `The hub did not send the message: ${problemIn(answer)}`,
        {
          code:
            answer.status === HTTP_BAD_REQUEST ? 'E_INVALID_INPUT' : 'E_STORE',
          hint: 'Read the reason above. If the hub itself is at fault, stop it and start it again with `looprig hub`.',
        }
      );
    }
  }
  return {message: postMessage(root, parsed.data, actor), delivered: null};
}

export interface SubscribeOptions {
  /** The agent to listen as, or `*` for every message. */
  readonly to: string;
  /**
   * Also receive what was recorded after this message number, before
   * anything new. Leave it out to receive only what is sent from now on.
   */
  readonly after?: number | undefined;
  /** Called with each message, in the order they were recorded. */
  readonly onMessage: (message: AgentMessage) => void;
}

export interface Subscription {
  /** Stops listening. Safe to call twice. */
  close(): void;
  /**
   * Settles when the stream has ended, for any reason: `close` was called,
   * the hub stopped, or it dropped a listener that fell too far behind.
   * Listen again with `after` set to the last message seen to miss nothing.
   */
  readonly closed: Promise<void>;
}

/**
 * Listens to the hub of the project at or above `cwd`. Resolves once the
 * hub has the subscription, so a message sent after that is received.
 *
 * @throws LooprigError `E_NOT_ACTIVE` when no hub is running,
 *     `E_INVALID_INPUT` when the hub refuses the subscription, and
 *     `E_NOT_INITIALIZED` when there is no project.
 */
export function subscribeMessages(
  cwd: string,
  options: SubscribeOptions
): Promise<Subscription> {
  const info = readHubInfo(findProjectRoot(cwd));
  const notRunning = (cause?: unknown): LooprigError =>
    new LooprigError('No hub is running for this project.', {
      code: 'E_NOT_ACTIVE',
      hint: NOT_RUNNING_HINT,
      cause,
    });
  if (info === null) return Promise.reject(notRunning());

  const query = new URLSearchParams({to: options.to});
  if (options.after !== undefined) query.set('after', String(options.after));

  return new Promise<Subscription>((resolve, reject) => {
    let opened = false;
    let ended: () => void = () => undefined;
    const closed = new Promise<void>(settle => {
      ended = settle;
    });
    const request = http.request({
      socketPath: info.endpoint,
      method: 'GET',
      path: `${HUB_PATHS.stream}?${query.toString()}`,
      headers: {...headers(info), accept: 'text/event-stream'},
    });
    request.on('error', error => {
      // Before the stream opened this is "no hub"; after, it is the end.
      if (opened) ended();
      else reject(notRunning(error));
    });
    request.on('response', response => {
      response.setEncoding('utf8');
      if (response.statusCode !== HTTP_OK) {
        let text = '';
        response.on('data', (chunk: string) => {
          if (text.length < MAX_RESPONSE_CHARS) text += chunk;
        });
        response.on('end', () => {
          reject(
            new LooprigError(
              `The hub refused the subscription: ${problemIn({status: response.statusCode ?? 0, text})}`,
              {
                code: 'E_INVALID_INPUT',
                hint: 'Listen as an agent name, or as `*` for every message, and pass `after` as a message number.',
              }
            )
          );
        });
        return;
      }
      opened = true;
      let pending = '';
      response.on('data', (chunk: string) => {
        pending += chunk;
        for (;;) {
          const end = pending.indexOf('\n\n');
          if (end === -1) break;
          const message = messageIn(pending.slice(0, end));
          pending = pending.slice(end + 2);
          if (message === null) continue;
          try {
            options.onMessage(message);
          } catch {
            // A listener that fails has stopped listening: end the stream,
            // which settles `closed`, instead of crashing the process.
            request.destroy();
            return;
          }
        }
        // An event that never ends is not one of ours.
        if (pending.length > MAX_RESPONSE_CHARS) request.destroy();
      });
      response.on('close', ended);
      resolve({
        close: () => {
          request.destroy();
        },
        closed,
      });
    });
    request.end();
  });
}

/** The message one stream event carries, or null for anything else. */
function messageIn(block: string): AgentMessage | null {
  const lines = block.split('\n');
  if (!lines.includes(`event: ${MESSAGE_STREAM_EVENT}`)) return null;
  const data = lines
    .filter(line => line.startsWith('data: '))
    .map(line => line.slice('data: '.length))
    .join('\n');
  const parsed = agentMessageSchema.safeParse(parseJson(data));
  return parsed.success ? parsed.data : null;
}
