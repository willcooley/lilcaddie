import {
  PROTOCOL_VERSION,
  agent,
  methods,
  type ContentBlock,
  type RequestPermissionResponse,
  type StopReason,
} from '@agentclientprotocol/sdk';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, HARNESS_IDS} from '@lilcaddie/shared';
import {clearLilCaddieEnv, standInSandbox} from '@lilcaddie/testing';

import {acpRound, allowed, type AcpTransport} from './acp.js';
import {HARNESS_ACP} from './driver.js';

beforeEach(() => {
  clearLilCaddieEnv();
  standInSandbox();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

interface Seen {
  cwd: string | null;
  prompt: readonly ContentBlock[] | null;
  permission: RequestPermissionResponse | null;
  closed: number;
}

function standIn(
  behaviour: {
    readonly stop?: StopReason;
    readonly asks?: boolean;
    readonly refuses?: string;
    readonly hangs?: boolean;
  } = {}
): {readonly transport: AcpTransport; readonly seen: Seen} {
  const seen: Seen = {cwd: null, prompt: null, permission: null, closed: 0};
  let release: (reason: Error) => void = () => undefined;
  const closedByClient = new Promise<never>((_, reject) => {
    release = reject;
  });
  closedByClient.catch(() => undefined);
  const app = agent({name: 'stand-in'})
    .onRequest(methods.agent.initialize, () => {
      if (behaviour.refuses !== undefined) throw new Error(behaviour.refuses);
      return {protocolVersion: PROTOCOL_VERSION};
    })
    .onRequest(methods.agent.session.new, ({params}) => {
      seen.cwd = params.cwd;
      return {sessionId: 's1'};
    })
    .onRequest(methods.agent.session.prompt, async ({params, client}) => {
      seen.prompt = params.prompt;
      if (behaviour.asks === true) {
        seen.permission = await client.request(
          methods.client.session.requestPermission,
          {
            sessionId: 's1',
            toolCall: {toolCallId: 't1', title: 'Write notes.txt'},
            options: [
              {optionId: 'no', name: 'Reject', kind: 'reject_once'},
              {optionId: 'always', name: 'Always allow', kind: 'allow_always'},
              {optionId: 'yes', name: 'Allow', kind: 'allow_once'},
            ],
          }
        );
      }
      await client.notify(methods.client.session.update, {
        sessionId: 's1',
        update: {
          sessionUpdate: 'agent_thought_chunk',
          content: {type: 'text', text: 'Thinking it over. '},
        },
      });
      await client.notify(methods.client.session.update, {
        sessionId: 's1',
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: {type: 'text', text: 'Wrote the notes.'},
        },
      });
      if (behaviour.hangs === true) await closedByClient;
      return {stopReason: behaviour.stop ?? 'end_turn'};
    });
  return {
    seen,
    transport: {
      target: app,
      errors: () =>
        behaviour.refuses === undefined ? '' : 'printed on stderr',
      close: () => {
        seen.closed += 1;
        release(new Error('closed'));
      },
    },
  };
}

const round = (transport: AcpTransport, timeoutMs = 10_000) =>
  acpRound(() => transport, {cwd: '/work', prompt: 'Do the phase.', timeoutMs});

describe('a round over the Agent Client Protocol', () => {
  it('opens a session where the work is, gives the prompt, and reports a turn that ended of its own accord', async () => {
    const {transport, seen} = standIn();

    const result = await round(transport);

    expect(result).toEqual({
      ran: true,
      code: 0,
      timedOut: false,
      output: 'Wrote the notes.',
    });
    expect(seen.cwd).toBe('/work');
    expect(seen.prompt).toEqual([{type: 'text', text: 'Do the phase.'}]);
    expect(seen.closed).toBeGreaterThan(0);
  });

  it('gives the agent what it asks permission for, this once before always', async () => {
    const {transport, seen} = standIn({asks: true});

    expect((await round(transport)).code).toBe(0);

    expect(seen.permission).toEqual({
      outcome: {outcome: 'selected', optionId: 'yes'},
    });
    expect(
      allowed({
        sessionId: 's1',
        toolCall: {toolCallId: 't1'},
        options: [{optionId: 'always', name: 'Always', kind: 'allow_always'}],
      })
    ).toEqual({outcome: {outcome: 'selected', optionId: 'always'}});
    expect(
      allowed({
        sessionId: 's1',
        toolCall: {toolCallId: 't1'},
        options: [{optionId: 'no', name: 'Reject', kind: 'reject_once'}],
      })
    ).toEqual({outcome: {outcome: 'cancelled'}});
  });

  it('does not count a turn that ended early as the round’s work', async () => {
    for (const stop of ['max_tokens', 'refusal', 'cancelled'] as const) {
      const result = await round(standIn({stop}).transport);

      expect(result).toMatchObject({ran: true, code: 1, timedOut: false});
      expect(result.output).toContain(`(${stop})`);
      expect(result.output).toContain('Wrote the notes.');
    }
  });

  it('reports an agent that refuses, with what its program printed', async () => {
    const {transport, seen} = standIn({refuses: 'Authentication required'});

    const result = await round(transport);

    expect(result).toMatchObject({ran: true, code: 1, timedOut: false});
    expect(result.output).toContain('The agent did not finish its turn');
    expect(result.output).toContain('printed on stderr');
    expect(seen.closed).toBeGreaterThan(0);
  });

  it('ends an agent that runs out of time, and says so', async () => {
    const {transport, seen} = standIn({hangs: true});

    const result = await round(transport, 50);

    expect(result).toMatchObject({ran: true, code: 1, timedOut: true});
    expect(result.output).toContain('ran out of time');
    expect(seen.closed).toBeGreaterThan(0);
  });

  it('ends an agent whose round is stopped by its signal, and does not call that running out of time', async () => {
    // Arrange
    const {transport, seen} = standIn({hangs: true});
    const stop = new AbortController();
    setTimeout(() => {
      stop.abort();
    }, 50);

    // Act
    const result = await acpRound(() => transport, {
      cwd: '/work',
      prompt: 'Do the phase.',
      timeoutMs: 4_000,
      signal: stop.signal,
    });

    // Assert
    expect(result).toMatchObject({ran: true, code: 1, timedOut: false});
    expect(result.output).toContain('was stopped');
    expect(seen.closed).toBeGreaterThan(0);
  });

  it('starts nothing outside the sandbox', async () => {
    vi.stubEnv(ENV.sandbox, undefined);
    const open = vi.fn(() => standIn().transport);

    const result = await acpRound(open, {
      cwd: '/work',
      prompt: 'Do the phase.',
      timeoutMs: 1_000,
    });

    expect(result).toMatchObject({ran: false, code: 1});
    expect(result.output).toContain('only inside the sandbox');
    expect(open).not.toHaveBeenCalled();
  });

  it('reports an agent that could not be started', async () => {
    const result = await acpRound(
      () => {
        throw new Error('spawn ENOENT');
      },
      {cwd: '/work', prompt: 'Do the phase.', timeoutMs: 1_000}
    );

    expect(result).toMatchObject({ran: false, code: 1, timedOut: false});
    expect(result.output).toContain('spawn ENOENT');
  });

  it('has a program for every harness, none of them marked tried', () => {
    for (const harness of HARNESS_IDS) {
      expect(HARNESS_ACP[harness].start.length).toBeGreaterThan(0);
      expect(HARNESS_ACP[harness].tried).toBe(false);
    }
  });
});
