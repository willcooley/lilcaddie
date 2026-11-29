/**
 * How many tokens a session has used, read from the harness's own transcript.
 *
 * looprig does not sit between the agent and its model, so it cannot count
 * tokens itself. Claude Code writes every model reply, with its usage, to a
 * transcript file and names that file in each hook payload; this reads it.
 * Other harnesses that name a transcript in the same form are read the same
 * way; one in another form yields nothing.
 *
 * FAILURE DIRECTION: OPEN. Token counts are information, never a gate. A
 * transcript that is missing, elsewhere, too large or in a form this does not
 * know yields null, and the hook that asked carries on.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {z} from 'zod';

import {isInside} from '@looprig/shared';

/** A transcript larger than this is not read (ENGINEERING.md D10). */
const MAX_TRANSCRIPT_BYTES = 256 * 1024 * 1024;

/** Tokens used so far, by what they were. */
export interface TokenUsage {
  /** Prompt tokens sent fresh. */
  readonly input: number;
  /** Tokens the model wrote. */
  readonly output: number;
  /** Prompt tokens served from the cache. */
  readonly cacheRead: number;
  /** Prompt tokens written to the cache. */
  readonly cacheWrite: number;
  /** The model's replies counted. */
  readonly replies: number;
}

/** The sum that is called "tokens used" when one number is wanted. */
export function totalTokens(usage: TokenUsage): number {
  return usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
}

const count = z.number().int().nonnegative().catch(0);

/** One line of a transcript, as far as this reads it. */
const replySchema = z.looseObject({
  type: z.literal('assistant'),
  message: z.looseObject({
    id: z.string().min(1),
    usage: z.looseObject({
      input_tokens: count,
      output_tokens: count,
      cache_read_input_tokens: count,
      cache_creation_input_tokens: count,
    }),
  }),
});

/**
 * Sums the usage of every model reply in a transcript.
 *
 * A reply is written to the transcript once per piece of its content, each
 * time with the reply's whole usage, so replies are counted once each by
 * their id, and the last line for an id wins.
 *
 * @param file The transcript, as the hook payload named it. It is a path
 *     from outside: it is read only if it is an absolute `.jsonl` path inside
 *     one of `roots`.
 * @param roots Where a transcript may be. Defaults to the user's home
 *     directory, which is where harnesses keep them.
 * @returns null when the transcript cannot be used; see FAILURE DIRECTION.
 */
export function readTranscriptUsage(
  file: string,
  roots: readonly string[] = [os.homedir()]
): TokenUsage | null {
  if (
    !path.isAbsolute(file) ||
    path.extname(file) !== '.jsonl' ||
    !roots.some(root => isInside(root, file))
  ) {
    return null;
  }
  let text: string;
  try {
    if (fs.statSync(file).size > MAX_TRANSCRIPT_BYTES) return null;
    text = fs.readFileSync(file, 'utf8');
  } catch {
    // Missing or unreadable: there is nothing to count.
    return null;
  }
  const byReply = new Map<string, z.infer<typeof replySchema>['message']>();
  for (const line of text.split('\n')) {
    // Most lines are not replies; skip them without parsing JSON.
    if (!line.includes('"assistant"')) continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
      // A line cut short by a crash mid-write: the others still count.
      continue;
    }
    const reply = replySchema.safeParse(json);
    if (reply.success) byReply.set(reply.data.message.id, reply.data.message);
  }
  const usage = {input: 0, output: 0, cacheRead: 0, cacheWrite: 0};
  for (const reply of byReply.values()) {
    usage.input += reply.usage.input_tokens;
    usage.output += reply.usage.output_tokens;
    usage.cacheRead += reply.usage.cache_read_input_tokens;
    usage.cacheWrite += reply.usage.cache_creation_input_tokens;
  }
  return {...usage, replies: byReply.size};
}
