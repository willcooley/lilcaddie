import {
  takeUndelivered,
  undelivered,
  type DeliveryInput,
} from '../agent/delivery.js';
import {
  latestMessages,
  messagesAfter,
  recordMessage,
  type AgentMessage,
  type MessageInput,
  type MessageQuery,
} from '../agent/messages.js';
import {openStore} from '../store/store.js';
import {findProjectRoot, resolveStoreFile} from './locate.js';

export function postMessage(
  start: string,
  input: MessageInput,
  actor: string
): AgentMessage {
  const store = openStore(resolveStoreFile(findProjectRoot(start)));
  try {
    return store.write(tx => recordMessage(tx, input, actor));
  } finally {
    store.close();
  }
}

export function readMessages(
  start: string,
  query: MessageQuery = {}
): AgentMessage[] {
  const store = openStore(resolveStoreFile(findProjectRoot(start)));
  try {
    return messagesAfter(store.db, query);
  } finally {
    store.close();
  }
}

export function recentMessages(start: string, limit?: number): AgentMessage[] {
  const store = openStore(resolveStoreFile(findProjectRoot(start)));
  try {
    return latestMessages(store.db, limit);
  } finally {
    store.close();
  }
}

export function takeMessages(
  start: string,
  input: DeliveryInput,
  actor: string
): AgentMessage[] {
  const store = openStore(resolveStoreFile(findProjectRoot(start)));
  try {
    if (undelivered(store.db, input).length === 0) return [];
    return store.write(tx => takeUndelivered(tx, input, actor));
  } finally {
    store.close();
  }
}
