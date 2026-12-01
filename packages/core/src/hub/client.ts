import * as http from 'node:http';
import {z} from 'zod';

import {LilCaddieError, errorChain} from '@lilcaddie/shared';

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

const REQUEST_TIMEOUT_MS = 5_000;
const MAX_RESPONSE_CHARS = 1024 * 1024;
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;

class Unreachable extends Error {}

interface Answer {
  readonly status: number;
  readonly text: string;
}

function headers(info: HubInfo): Record<string, string> {
  return {authorization: `Bearer ${info.token}`};
}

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
    return undefined;
  }
}

function problemIn(answer: Answer): string {
  const parsed = hubProblemSchema.safeParse(parseJson(answer.text));
  return parsed.success
    ? parsed.data.error
    : `The hub answered ${answer.status}.`;
}

const NOT_RUNNING_HINT =
  'Start it with `lilcaddie hub`, in a terminal that stays open.';

export async function hubHealth(cwd: string): Promise<HubHealth | null> {
  const info = readHubInfo(findProjectRoot(cwd));
  if (info === null) return null;
  let answer: Answer;
  try {
    answer = await call(info, 'GET', HUB_PATHS.health);
  } catch (error) {
    if (error instanceof Unreachable) return null;
    throw error;
  }
  const parsed = healthSchema.safeParse(parseJson(answer.text));
  return answer.status === HTTP_OK && parsed.success ? parsed.data : null;
}

export interface Sent {
  readonly message: AgentMessage;
  readonly delivered: number | null;
}

export async function sendMessage(
  cwd: string,
  input: MessageInput,
  actor: string
): Promise<Sent> {
  const parsed = messageInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new LilCaddieError(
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
      answer = null;
    }
    if (answer !== null) {
      const published = publishedSchema.safeParse(parseJson(answer.text));
      if (answer.status === HTTP_CREATED && published.success) {
        return published.data;
      }
      throw new LilCaddieError(
        `The hub did not send the message: ${problemIn(answer)}`,
        {
          code:
            answer.status === HTTP_BAD_REQUEST ? 'E_INVALID_INPUT' : 'E_STORE',
          hint: 'Read the reason above. If the hub itself is at fault, stop it and start it again with `lilcaddie hub`.',
        }
      );
    }
  }
  return {message: postMessage(root, parsed.data, actor), delivered: null};
}

export interface SubscribeOptions {
  readonly to: string;
  readonly after?: number | undefined;
  readonly onMessage: (message: AgentMessage) => void;
}

export interface Subscription {
  close(): void;
  readonly closed: Promise<void>;
}

export function subscribeMessages(
  cwd: string,
  options: SubscribeOptions
): Promise<Subscription> {
  const info = readHubInfo(findProjectRoot(cwd));
  const notRunning = (cause?: unknown): LilCaddieError =>
    new LilCaddieError('No hub is running for this project.', {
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
            new LilCaddieError(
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
            request.destroy();
            return;
          }
        }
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
