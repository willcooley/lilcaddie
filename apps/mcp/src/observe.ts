import type {
  Transport,
  TransportSendOptions,
} from '@modelcontextprotocol/sdk/shared/transport.js';
import type {
  JSONRPCMessage,
  MessageExtraInfo,
} from '@modelcontextprotocol/sdk/types.js';

import {errorChain, firstLine} from '@lilcaddie/shared';

export const ERROR_CODE_META = 'lilcaddie/errorCode';
/** Set on a result that came from the record of another checkout than the server's own. */
export const CHECKOUT_META = 'lilcaddie/checkout';

const MAX_ERROR_CHARS = 500;
const MAX_PENDING = 1_000;

export interface ObservedCall {
  readonly name: string;
  readonly args: unknown;
  readonly ok: boolean;
  readonly errorCode?: string | undefined;
  readonly errorMessage?: string | undefined;
  readonly durationMs: number;
  /** The checkout whose record answered, where it was not the server's own. */
  readonly checkout?: string | undefined;
}

interface PendingCall {
  readonly name: string;
  readonly args: unknown;
  readonly startedAt: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resultText(result: Record<string, unknown>): string {
  const content: unknown = result['content'];
  if (!Array.isArray(content)) return '';
  return content
    .map((part: unknown) =>
      isRecord(part) && typeof part['text'] === 'string' ? part['text'] : ''
    )
    .join('');
}

function asToolCall(
  message: JSONRPCMessage
): {id: string | number; name: string; args: unknown} | null {
  if (!('method' in message) || message.method !== 'tools/call') return null;
  if (!('id' in message)) return null;
  const params: unknown = message.params;
  if (!isRecord(params) || typeof params['name'] !== 'string') return null;
  return {id: message.id, name: params['name'], args: params['arguments']};
}

function metaText(
  result: Record<string, unknown>,
  name: string
): string | undefined {
  const meta: unknown = result['_meta'];
  const value = isRecord(meta) ? meta[name] : undefined;
  return typeof value === 'string' ? value : undefined;
}

function outcomeOf(
  message: JSONRPCMessage
): Pick<ObservedCall, 'ok' | 'errorCode' | 'errorMessage' | 'checkout'> {
  if ('error' in message) {
    return {
      ok: false,
      errorCode: `rpc:${message.error.code}`,
      errorMessage: firstLine(message.error.message, MAX_ERROR_CHARS),
    };
  }
  const result: unknown = 'result' in message ? message.result : undefined;
  if (!isRecord(result)) return {ok: true};
  const checkout = metaText(result, CHECKOUT_META);
  if (result['isError'] !== true) return {ok: true, checkout};
  return {
    ok: false,
    checkout,
    errorCode: metaText(result, ERROR_CODE_META),
    errorMessage: resultText(result).slice(0, MAX_ERROR_CHARS),
  };
}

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
