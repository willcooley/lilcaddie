/**
 * Recording and reading agent messages for the project a directory belongs
 * to, without loading its definitions.
 *
 * Like the activity record, messages need only the store: an agent must be
 * able to tell another that a loop file is broken while it is broken.
 *
 * Each call opens the store and closes it again, so nothing here holds the
 * store between calls, however long the caller lives.
 */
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

/**
 * Records one message in the ledger of the project at or above `start`.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when there is no project, and
 *     ZodError when `input` is not a message. The store is closed either way.
 */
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

/**
 * Reads the messages recorded for the project at or above `start`; see
 * {@link messagesAfter}.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when there is no project.
 */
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

/**
 * Reads the newest messages recorded for the project at or above `start`,
 * newest first; see {@link latestMessages}.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when there is no project.
 */
export function recentMessages(start: string, limit?: number): AgentMessage[] {
  const store = openStore(resolveStoreFile(findProjectRoot(start)));
  try {
    return latestMessages(store.db, limit);
  } finally {
    store.close();
  }
}
