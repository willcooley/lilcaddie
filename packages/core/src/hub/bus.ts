/**
 * The hub's publish and subscribe, in memory.
 *
 * A topic is an agent's name. Publishing a message calls every listener on
 * the topic it is addressed to, and every listener on {@link ALL_TOPICS},
 * before `publish` returns: nothing is stored here and nothing waits to be
 * collected. What was missed is read from the ledger, not from this.
 *
 * FAILURE DIRECTION: a listener that throws is dropped and the rest are
 * still called. One broken subscriber must not cost the others a message.
 */
import type {AgentMessage} from '../agent/messages.js';

/** The topic that receives every message, whoever it is for. */
export const ALL_TOPICS = '*';

export type MessageListener = (message: AgentMessage) => void;

export class Bus {
  private readonly topics = new Map<string, Set<MessageListener>>();

  /** How many listeners there are, over every topic. */
  get size(): number {
    let count = 0;
    for (const listeners of this.topics.values()) count += listeners.size;
    return count;
  }

  /**
   * Calls `listener` with every message published on `topic` from now on.
   *
   * @returns A function that stops it. Safe to call twice.
   */
  subscribe(topic: string, listener: MessageListener): () => void {
    const listeners = this.topics.get(topic) ?? new Set<MessageListener>();
    listeners.add(listener);
    this.topics.set(topic, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && this.topics.get(topic) === listeners) {
        this.topics.delete(topic);
      }
    };
  }

  /**
   * Hands `message` to everyone listening for it, now.
   *
   * @returns How many listeners received it.
   */
  publish(message: AgentMessage): number {
    let delivered = 0;
    for (const topic of [message.to, ALL_TOPICS]) {
      const listeners = this.topics.get(topic);
      if (listeners === undefined) continue;
      // Copied: a listener may unsubscribe itself while being called.
      for (const listener of [...listeners]) {
        try {
          listener(message);
          delivered++;
        } catch {
          // See FAILURE DIRECTION: it is dropped, the others carry on.
          listeners.delete(listener);
        }
      }
    }
    return delivered;
  }
}
