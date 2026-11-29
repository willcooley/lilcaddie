/**
 * What the Agents page shows, built from the messages agents sent each
 * other: who there is, who has been talking to whom, which tasks were handed
 * over and whether they were answered, and the messages themselves.
 *
 * Everything here is read off the messages. Nothing is inferred about what
 * an agent is doing beyond what it said: a task is "answered" when the agent
 * it was handed to sent something back about it, which is not the same as
 * done. Only a gate says a piece of work is done.
 */
import type {AgentMessage} from '@looprig/core';

import type {
  AgentLinkView,
  AgentMessageView,
  AgentTaskView,
  AgentView,
  AgentsView,
} from './api.js';

/** How much of a message's text the page is sent (ENGINEERING.md D10). */
const MAX_BODY_CHARS = 1_500;

function messageView(message: AgentMessage): AgentMessageView {
  return {
    seq: message.seq,
    from: message.from,
    to: message.to,
    body: message.body.slice(0, MAX_BODY_CHARS),
    chars: message.body.length,
    contextId: message.contextId ?? null,
    taskId: message.taskId ?? null,
    replyTo: message.replyTo ?? null,
    sentBy: message.sentBy,
    createdAt: message.createdAt,
  };
}

/**
 * Builds the view from the newest messages.
 *
 * @param newest The messages to show, newest first, as `recentMessages`
 *     returns them. Counts are over these, not over the whole ledger.
 * @param listening How many are subscribed to the hub, or null when no hub
 *     is running.
 */
export function agentsView(
  newest: readonly AgentMessage[],
  listening: number | null
): AgentsView {
  const agents = new Map<string, AgentView>();
  const links = new Map<string, AgentLinkView>();
  const tasks = new Map<string, AgentTaskView>();

  const touch = (
    name: string,
    change: {readonly sent: number; readonly received: number},
    at: string
  ): void => {
    const known = agents.get(name);
    agents.set(name, {
      name,
      sent: (known?.sent ?? 0) + change.sent,
      received: (known?.received ?? 0) + change.received,
      lastAt: at,
    });
  };

  // Oldest first, so that "the first message about a task" is the one that
  // handed it over, and every "last" is the newest.
  for (const message of newest.toReversed()) {
    touch(message.from, {sent: 1, received: 0}, message.createdAt);
    touch(message.to, {sent: 0, received: 1}, message.createdAt);

    const key = `${message.from}\n${message.to}`;
    const link = links.get(key);
    links.set(key, {
      from: message.from,
      to: message.to,
      messages: (link?.messages ?? 0) + 1,
      tasks:
        message.taskId === undefined || link?.tasks.includes(message.taskId)
          ? (link?.tasks ?? [])
          : [...(link?.tasks ?? []), message.taskId],
      lastSeq: message.seq,
      lastAt: message.createdAt,
    });

    if (message.taskId === undefined) continue;
    const task = tasks.get(message.taskId);
    tasks.set(
      message.taskId,
      task === undefined
        ? {
            id: message.taskId,
            contextId: message.contextId ?? null,
            from: message.from,
            to: message.to,
            messages: 1,
            answered: false,
            openedAt: message.createdAt,
            lastSeq: message.seq,
            lastAt: message.createdAt,
          }
        : {
            ...task,
            messages: task.messages + 1,
            answered: task.answered || message.from === task.to,
            lastSeq: message.seq,
            lastAt: message.createdAt,
          }
    );
  }

  return {
    listening,
    agents: [...agents.values()].sort((a, b) => a.name.localeCompare(b.name)),
    links: [...links.values()].sort((a, b) => b.lastSeq - a.lastSeq),
    tasks: [...tasks.values()].sort((a, b) => b.lastSeq - a.lastSeq),
    messages: newest.map(messageView),
  };
}
