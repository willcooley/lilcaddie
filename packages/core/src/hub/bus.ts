import type {AgentMessage} from '../agent/messages.js';

export const ALL_TOPICS = '*';

export type MessageListener = (message: AgentMessage) => void;

export class Bus {
  private readonly topics = new Map<string, Set<MessageListener>>();

  get size(): number {
    let count = 0;
    for (const listeners of this.topics.values()) count += listeners.size;
    return count;
  }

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

  publish(message: AgentMessage): number {
    let delivered = 0;
    for (const topic of [message.to, ALL_TOPICS]) {
      const listeners = this.topics.get(topic);
      if (listeners === undefined) continue;
      for (const listener of [...listeners]) {
        try {
          listener(message);
          delivered++;
        } catch {
          listeners.delete(listener);
        }
      }
    }
    return delivered;
  }
}
