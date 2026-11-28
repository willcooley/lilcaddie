/**
 * Watches the tool calls that pass through a transport.
 *
 * Recording inside each tool handler would miss the calls that never reach a
 * handler: the SDK rejects arguments that do not fit a tool's schema, and
 * calls to a tool that does not exist, before any handler runs. Those are
 * exactly the errors worth recording. Observing the transport sees every
 * call and every answer, whatever produced the answer.
 *
 * FAILURE DIRECTION: observing never changes what is sent or received. If the
 * observer throws, the failure is reported to `onProblem` and the message
 * still goes through.
 */
import type {
  Transport,
  TransportSendOptions,
} from '@modelcontextprotocol/sdk/shared/transport.js';
import type {
  JSONRPCMessage,
  MessageExtraInfo,
} from '@modelcontextprotocol/sdk/types.js';

import {errorChain, firstLine} from '@looprig/shared';

/** Key under `_meta` where an error result carries its looprig error code. */
export const ERROR_CODE_META = 'looprig/errorCode';

const MAX_ERROR_CHARS = 500;
/** Calls awaiting an answer; bounded so a misbehaving client cannot grow it. */
const MAX_PENDING = 1_000;

export interface ObservedCall {
  readonly name: string;
  readonly args: unknown;
  readonly ok: boolean;
  readonly errorCode?: string | undefined;
  readonly errorMessage?: string | undefined;
  readonly durationMs: number;
}

interface PendingCall {
  readonly name: string;
  readonly args: unknown;
  readonly startedAt: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The text of a tool result's content, for an error message. */
function resultText(result: Record<string, unknown>): string {
  const content: unknown = result['content'];
  if (!Array.isArray(content)) return '';
  return content
    .map((part: unknown) =>
      isRecord(part) && typeof part['text'] === 'string' ? part['text'] : ''
    )
    .join('');
}

/** Reads a `tools/call` request, or returns null for any other message. */
function asToolCall(
  message: JSONRPCMessage
): {id: string | number; name: string; args: unknown} | null {
  if (!('method' in message) || message.method !== 'tools/call') return null;
  if (!('id' in message)) return null;
  const params: unknown = message.params;
  if (!isRecord(params) || typeof params['name'] !== 'string') return null;
  return {id: message.id, name: params['name'], args: params['arguments']};
}

/** Describes the answer to a pending call. */
function outcomeOf(
  message: JSONRPCMessage
): Pick<ObservedCall, 'ok' | 'errorCode' | 'errorMessage'> {
  if ('error' in message) {
    return {
      ok: false,
      errorCode: `rpc:${message.error.code}`,
      errorMessage: firstLine(message.error.message, MAX_ERROR_CHARS),
    };
  }
  const result: unknown = 'result' in message ? message.result : undefined;
  if (!isRecord(result) || result['isError'] !== true) return {ok: true};
  const meta: unknown = result['_meta'];
  const code = isRecord(meta) ? meta[ERROR_CODE_META] : undefined;
  return {
    ok: false,
    errorCode: typeof code === 'string' ? code : undefined,
    errorMessage: resultText(result).slice(0, MAX_ERROR_CHARS),
  };
}

/**
 * Wraps a transport so that every completed tool call is reported once, after
 * its answer is known and before that answer is sent — so by the time a
 * client sees a result, the call has been reported.
 *
 * @param onCall Receives each completed call. May throw; that is contained.
 * @param onProblem Receives a description if `onCall` throws.
 */
export function observeToolCalls(
  inner: Transport,
  onCall: (call: ObservedCall) => void,
  onProblem: (problem: string) => void
): Transport {
  const pending = new Map<string | number, PendingCall>();

  const outer: Transport = {
    start: async () => {
      inner.onmessage = (message: JSONRPCMessage, extra?: MessageExtraInfo) => {
        const call = asToolCall(message);
        if (call !== null && pending.size < MAX_PENDING) {
          pending.set(call.id, {
            name: call.name,
            args: call.args,
            startedAt: performance.now(),
          });
        }
        outer.onmessage?.(message, extra);
      };
      inner.onclose = () => {
        pending.clear();
        outer.onclose?.();
      };
      inner.onerror = (error: Error) => {
        outer.onerror?.(error);
      };
      await inner.start();
    },
    send: async (message: JSONRPCMessage, options?: TransportSendOptions) => {
      // An error response may carry no id (the request was unreadable); such
      // a response answers no call we are tracking.
      const id = 'id' in message ? message.id : undefined;
      if (id !== undefined && ('result' in message || 'error' in message)) {
        const call = pending.get(id);
        if (call !== undefined) {
          pending.delete(id);
          try {
            onCall({
              name: call.name,
              args: call.args,
              ...outcomeOf(message),
              durationMs: performance.now() - call.startedAt,
            });
          } catch (error) {
            onProblem(errorChain(error));
          }
        }
      }
      await inner.send(message, options);
    },
    close: async () => {
      await inner.close();
    },
    setProtocolVersion: (version: string) => {
      inner.setProtocolVersion?.(version);
    },
  };
  return outer;
}
