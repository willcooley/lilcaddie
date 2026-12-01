import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {z} from 'zod';

import {isInside} from '@lilcaddie/shared';

const MAX_TRANSCRIPT_BYTES = 256 * 1024 * 1024;

export interface TokenUsage {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly replies: number;
}

export function totalTokens(usage: TokenUsage): number {
  return usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
}

const count = z.number().int().nonnegative().catch(0);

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
    return null;
  }
  const byReply = new Map<string, z.infer<typeof replySchema>['message']>();
  for (const line of text.split('\n')) {
    if (!line.includes('"assistant"')) continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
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
