import {spawn} from 'node:child_process';
import {Readable, Writable} from 'node:stream';

import {
  PROTOCOL_VERSION,
  client,
  methods,
  ndJsonStream,
  type AgentApp,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionNotification,
  type Stream,
} from '@agentclientprotocol/sdk';
import type {
  DriveAgent,
  DriveRoundContext,
  DriveRoundResult,
} from '@lilcaddie/core';
import {
  childEnv,
  inSandbox,
  errorChain,
  type HarnessId,
} from '@lilcaddie/shared';

import {DRIVE_PROMPT, HARNESS_ACP} from './driver.js';

const MAX_SAID_CHARS = 16_000;
const MAX_STDERR_CHARS = 4_000;
const ROUND_FAILED = 1;

export interface AcpTransport {
  readonly target: Stream | AgentApp;
  errors(): string;
  close(): void;
}

export function spawnAcp(
  start: readonly string[],
  cwd: string,
  marks: DriveRoundContext['marks']
): AcpTransport {
  const [program = '', ...args] = start;
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
  const child = spawn(program, args, {
    cwd,
    env: childEnv(marks),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let errors = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    errors = (errors + chunk).slice(-MAX_STDERR_CHARS);
  });
  child.on('error', error => {
    errors = `${program} could not be started: ${errorChain(error)}`;
  });
  child.stdin.on('error', () => undefined);
  return {
    target: ndJsonStream(
      Writable.toWeb(child.stdin),
      Readable.toWeb(child.stdout)
    ),
    errors: () => errors,
    close: () => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    },
  };
}

export function allowed(
  request: RequestPermissionRequest
): RequestPermissionResponse {
  const option =
    request.options.find(offered => offered.kind === 'allow_once') ??
    request.options.find(offered => offered.kind === 'allow_always');
  return option === undefined
    ? {outcome: {outcome: 'cancelled'}}
    : {outcome: {outcome: 'selected', optionId: option.optionId}};
}

export interface AcpRoundOptions {
  readonly cwd: string;
  readonly prompt: string;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal | undefined;
}

export async function acpRound(
  open: () => AcpTransport,
  options: AcpRoundOptions
): Promise<DriveRoundResult> {
  if (!inSandbox()) {
    return {
      ran: false,
      code: ROUND_FAILED,
      timedOut: false,
      output:
        'Nothing was started: an agent is given every permission it asks for only inside the sandbox.',
    };
  }
  let transport: AcpTransport;
  try {
    transport = open();
  } catch (error) {
    return {
      ran: false,
      code: ROUND_FAILED,
      timedOut: false,
      output: `The agent could not be started: ${errorChain(error)}`,
    };
  }
  let said = '';
  const app = client({name: 'lilcaddie'})
    .onRequest(methods.client.session.requestPermission, ({params}) =>
      allowed(params)
    )
    .onNotification(
      methods.client.session.update,
      ({params}: {readonly params: SessionNotification}) => {
        const {update} = params;
        if (
          update.sessionUpdate === 'agent_message_chunk' &&
          update.content.type === 'text'
        ) {
          said = (said + update.content.text).slice(-MAX_SAID_CHARS);
        }
      }
    );
  const clock = {timedOut: false, stopped: false};
  const timer = setTimeout(() => {
    clock.timedOut = true;
    transport.close();
  }, options.timeoutMs);
  const stop = (): void => {
    if (clock.timedOut) return;
    clock.stopped = true;
    transport.close();
  };
  options.signal?.addEventListener('abort', stop, {once: true});
  if (options.signal?.aborted === true) stop();
  try {
    const stopReason = await app.connectWith(transport.target, async agent => {
      await agent.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {},
        clientInfo: {name: 'lilcaddie', version: '1'},
      });
      const session = await agent.request(methods.agent.session.new, {
        cwd: options.cwd,
        mcpServers: [],
      });
      const turn = await agent.request(methods.agent.session.prompt, {
        sessionId: session.sessionId,
        prompt: [{type: 'text', text: options.prompt}],
      });
      return turn.stopReason;
    });
    const ended = stopReason === 'end_turn';
    return {
      ran: true,
      code: ended ? 0 : ROUND_FAILED,
      timedOut: clock.timedOut,
      output: ended
        ? said
        : `${said}\nThe agent’s turn ended early (${stopReason}).`.trimStart(),
    };
  } catch (error) {
    const errors = transport.errors().trim();
    return {
      ran: true,
      code: ROUND_FAILED,
      timedOut: clock.timedOut,
      output: [
        said,
        clock.timedOut
          ? 'The round ran out of time, and the agent was ended.'
          : clock.stopped
            ? 'The round was stopped, and the agent was ended.'
            : `The agent did not finish its turn: ${errorChain(error)}`,
        errors,
      ]
        .filter(part => part !== '')
        .join('\n'),
    };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', stop);
    transport.close();
  }
}

export function acpAgent(harness: HarnessId, name: string): DriveAgent {
  return {
    name,
    round: ({root, marks, timeoutMs, signal}) =>
      acpRound(() => spawnAcp(HARNESS_ACP[harness].start, root, marks), {
        cwd: root,
        prompt: DRIVE_PROMPT,
        timeoutMs,
        signal,
      }),
  };
}
