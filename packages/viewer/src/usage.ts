import * as path from 'node:path';

import {
  LIMIT_WINDOW_HOURS,
  findProjectRoot,
  listGitWorktrees,
  openRecord,
  readLimits,
  resolveStoreFile,
} from '@lilcaddie/core';
import {nowIso} from '@lilcaddie/shared';

import {USAGE_HOURS, type UsageView} from './api.js';
import {canonical, readableRoots} from './applications.js';
import {TRANSCRIPT_SOURCES, transcriptHours} from './transcripts.js';

const MAX_RECORDS = 200;

export function usageView(started: string): UsageView {
  const until = nowIso();
  const totals = new Map<string, number[]>();
  const seen = new Set<string>();
  const unread: string[] = [];
  let records = 0;
  let truncated = false;
  for (const root of readableRoots(started)) {
    const checkouts = listGitWorktrees(root)
      ?.filter(tree => !tree.prunable)
      .map(tree => tree.path) ?? [root];
    for (const checkout of checkouts) {
      if (records >= MAX_RECORDS) {
        truncated = true;
        break;
      }
      try {
        const store = canonical(resolveStoreFile(findProjectRoot(checkout)));
        if (seen.has(store)) continue;
        seen.add(store);
        const record = openRecord(checkout, {createStore: false});
        try {
          const usage = record.usageByHour(until, USAGE_HOURS);
          records += 1;
          truncated ||= usage.truncated;
          for (const {harness, hours} of usage.harnesses) {
            if (TRANSCRIPT_SOURCES.some(source => source.harness === harness)) {
              continue;
            }
            const total =
              totals.get(harness) ?? Array.from({length: USAGE_HOURS}, () => 0);
            for (const [index, tokens] of hours.entries()) {
              total[index] = (total[index] ?? 0) + tokens;
            }
            totals.set(harness, total);
          }
        } finally {
          record.close();
        }
      } catch {
        unread.push(path.basename(checkout));
      }
    }
  }
  const limits = readLimits(until);
  let transcripts = 0;
  for (const source of TRANSCRIPT_SOURCES) {
    const read = transcriptHours(until, USAGE_HOURS, source);
    if (read.transcripts > 0) totals.set(source.harness, read.hours);
    transcripts += read.transcripts;
    truncated ||= read.truncated;
    for (const limit of read.limits) {
      const told = limits.some(
        other =>
          other.harness === limit.harness && other.window === limit.window
      );
      if (!told) limits.push(limit);
    }
  }
  return {
    until,
    limits: limits
      .sort((a, b) => a.harness.localeCompare(b.harness))
      .map(limit => ({
        ...limit,
        hours: LIMIT_WINDOW_HOURS[limit.window],
        history: [...limit.history],
      })),
    transcripts,
    harnesses: [...totals]
      .map(([harness, hours]) => ({harness, hours}))
      .sort((a, b) => a.harness.localeCompare(b.harness)),
    records,
    unread,
    truncated,
  };
}
