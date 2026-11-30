/**
 * The screenshots a run recorded and what reviewing them found, and the one
 * place the viewer reads a file of the repository's.
 *
 * They come from two records of the run:
 *
 * - a check that looked at screenshots (the `visual-check` gate) lists each
 *   image it opened. looprig vouches for those: it read them itself.
 * - evidence of kind `visual-review`, which the `looprig-visual-review` skill
 *   has an agent record: the pictures it took and the findings. That is the
 *   agent's word, and the page says so.
 *
 * Both were written by something other than this code, so both are parsed
 * and bounded, and a part that is not in the form expected is left out.
 *
 * READING FILES: an image is sent only when the run's record names it, it has
 * an image's extension and an image's first bytes, it is inside the
 * repository as the file system has it (a link that leads out is outside),
 * and it is not larger than {@link MAX_IMAGE_BYTES}. A record cannot make the
 * viewer send any other file.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import type {Engine} from '@looprig/core';
import {
  LooprigError,
  isInside,
  parseId,
  truncate,
  type RunId,
} from '@looprig/shared';

import {z} from 'zod';

import {
  FINDING_SEVERITIES,
  type ScreenshotView,
  type VisualFindingView,
  type VisualReviewView,
  type VisualsView,
} from './api.js';

/**
 * The evidence kind a visual review is recorded under. The skill that tells
 * agents to write it is generated from
 * `packages/harness/scripts/flows/visual.cjs`; `visuals.test.ts` reads that
 * skill and fails if the two stop agreeing.
 */
export const VISUAL_REVIEW_KIND = 'visual-review';

/** Bounds on one answer (ENGINEERING.md D10). */
const MAX_SCREENSHOTS = 60;
const MAX_REVIEWS = 20;
const MAX_FINDINGS = 100;
const MAX_NOT_CHECKED = 40;
const MAX_TEXT_CHARS = 600;
const MAX_FILE_CHARS = 400;
const MAX_EVIDENCE_EVENTS = 500;
/** The largest image sent. A screenshot of a long page is a few megabytes. */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const IMAGE = /\.(png|jpe?g|webp|gif)$/i;

/** What each kind of image begins with, and the type it is sent as. */
const SIGNATURES: ReadonlyArray<{
  readonly type: string;
  readonly is: (bytes: Buffer) => boolean;
}> = [
  {
    type: 'image/png',
    is: bytes => bytes.subarray(0, 4).equals(Buffer.from('89504e47', 'hex')),
  },
  {
    type: 'image/jpeg',
    is: bytes => bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')),
  },
  {
    type: 'image/gif',
    is: bytes => bytes.subarray(0, 4).toString('latin1') === 'GIF8',
  },
  {
    type: 'image/webp',
    is: bytes =>
      bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
      bytes.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];

/** A string of the record's, bounded; anything else becomes empty. */
const words = (max: number): z.ZodType<string> =>
  z
    .string()
    .catch('')
    .transform(value => truncate(value.trim(), max));

/** What a check that opened screenshots reported beside its verdict. */
const checkEvidenceSchema = z.object({
  dir: z.string(),
  images: z.array(z.unknown()),
});
const checkImageSchema = z.object({name: z.string()});

/** What the review skill has an agent record, as far as the page shows it. */
const reviewSchema = z.object({
  verdict: z.enum(['pass', 'fail']).optional().catch(undefined),
  screenshots: z.array(z.unknown()).catch([]),
  findings: z.array(z.unknown()).catch([]),
  notChecked: z.array(z.unknown()).catch([]),
});
const reviewShotSchema = z.object({
  file: z.string(),
  shows: words(MAX_TEXT_CHARS),
});
const findingSchema = z.object({
  id: words(40),
  // One whose severity cannot be read is not passed off as slight.
  severity: z.enum(FINDING_SEVERITIES).catch('important'),
  file: words(MAX_FILE_CHARS),
  where: words(MAX_TEXT_CHARS),
  rule: words(80),
  problem: words(MAX_TEXT_CHARS),
  fix: words(MAX_TEXT_CHARS),
});

/** Each item of `items` that is in the form expected; the rest are left out. */
function each<T>(schema: z.ZodType<T>, items: readonly unknown[]): T[] {
  return items.flatMap(item => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Parses stored JSON, or null for what cannot be read back. */
function stored<T>(schema: z.ZodType<T>, json: string): T | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    // Cut short when it was stored: it cannot be read back.
    return null;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * A recorded path as one spelling, from the repository's root with forward
 * slashes, or null for one that is not an image's or does not stay inside.
 */
function recordedFile(file: string): string | null {
  const written = file.trim().replaceAll('\\', '/');
  if (
    written.length > MAX_FILE_CHARS ||
    !IMAGE.test(written) ||
    written.startsWith('/') ||
    /^[a-z]:/i.test(written)
  ) {
    return null;
  }
  const clean = path.posix.normalize(written);
  return clean.split('/').includes('..') ? null : clean;
}

/** Where a recorded image is on disk, or null when it may not be shown. */
function locate(root: string, file: string): string | null {
  const absolute = path.resolve(root, file);
  if (!isInside(root, absolute)) return null;
  try {
    const found = fs.statSync(absolute);
    return found.isFile() && found.size <= MAX_IMAGE_BYTES ? absolute : null;
  } catch {
    // Deleted or moved since the run recorded it.
    return null;
  }
}

/**
 * The screenshots a run recorded, and what its visual reviews found.
 *
 * @param root The checkout the run happened in; recorded paths start there.
 */
export function visualsView(
  engine: Engine,
  root: string,
  runId: RunId
): VisualsView {
  const shots = new Map<string, Omit<ScreenshotView, 'present'>>();

  // Only the last time each check ran: its earlier pictures were replaced.
  const lastChecks = new Map<
    string,
    {phase: string; at: string; dir: string; images: readonly unknown[]}
  >();
  for (const evaluation of engine.gateHistory(runId)) {
    const evidence = stored(checkEvidenceSchema, evaluation.evidence);
    if (evidence === null) continue;
    lastChecks.set(`${evaluation.phase}\n${evaluation.gate}`, {
      phase: evaluation.phase,
      at: evaluation.createdAt,
      dir: evidence.dir,
      images: evidence.images,
    });
  }
  for (const check of lastChecks.values()) {
    for (const image of each(checkImageSchema, check.images)) {
      const file = recordedFile(`${check.dir}/${image.name}`);
      if (file === null) continue;
      shots.set(file, {
        file,
        shows: '',
        phase: check.phase,
        source: 'check',
        at: check.at,
      });
    }
  }

  const reviews: VisualReviewView[] = [];
  const recorded = engine.queryLedger({
    runId,
    kind: 'evidence.added',
    limit: MAX_EVIDENCE_EVENTS,
  }).events;
  for (const event of recorded) {
    const {kind, data, summary, phase} = event.payload;
    if (kind !== VISUAL_REVIEW_KIND) continue;
    const review = typeof data === 'string' ? stored(reviewSchema, data) : null;
    const where = typeof phase === 'string' ? phase : '';
    const listed = each(reviewShotSchema, review?.screenshots ?? []);
    for (const shot of listed) {
      const file = recordedFile(shot.file);
      if (file === null) continue;
      const known = shots.get(file);
      shots.set(
        file,
        known === undefined
          ? {
              file,
              shows: shot.shows,
              phase: where,
              source: 'review',
              at: event.createdAt,
            }
          : {...known, shows: shot.shows}
      );
    }
    reviews.push({
      phase: where,
      at: event.createdAt,
      summary: truncate(
        typeof summary === 'string' ? summary : '',
        MAX_TEXT_CHARS
      ),
      verdict: review?.verdict ?? 'unknown',
      screenshots: listed.length,
      findings: each(findingSchema, review?.findings ?? [])
        .slice(0, MAX_FINDINGS)
        .map((finding): VisualFindingView => ({
          ...finding,
          file: recordedFile(finding.file) ?? '',
        })),
      notChecked: each(words(MAX_TEXT_CHARS), review?.notChecked ?? [])
        .filter(line => line !== '')
        .slice(0, MAX_NOT_CHECKED),
    });
  }

  return {
    screenshots: [...shots.values()]
      .sort((a, b) =>
        a.at === b.at ? a.file.localeCompare(b.file) : a.at < b.at ? -1 : 1
      )
      .slice(0, MAX_SCREENSHOTS)
      .map(shot => ({...shot, present: locate(root, shot.file) !== null})),
    // The newest reviews are the ones kept when there are very many.
    reviews: reviews.slice(-MAX_REVIEWS),
  };
}

/** An image, ready to send. */
export interface ScreenshotFile {
  /** Its media type, worked out from its own first bytes. */
  readonly type: string;
  readonly bytes: Buffer;
}

/**
 * Reads one screenshot of a run.
 *
 * @param rawId The run id as it arrived in the URL; it is parsed, not trusted.
 * @param rawFile The file asked for, as it arrived. It is only ever compared
 *     with the files the run recorded, never used as a path itself.
 * @throws LooprigError `E_INVALID_INPUT` for something that is not a run id,
 *     `E_NOT_FOUND` when that run recorded no such screenshot, or the file is
 *     gone, has left the repository, is too large or is not an image.
 */
export function readScreenshot(
  engine: Engine,
  root: string,
  rawId: string,
  rawFile: string
): ScreenshotFile {
  const runId = parseId('run', rawId);
  const missing = (): LooprigError =>
    new LooprigError(
      `That run has no screenshot "${truncate(rawFile, 200)}".`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Open the run’s page: it lists the screenshots that can be shown. One that was deleted or moved after the run can no longer be.',
      }
    );
  const shot = visualsView(engine, root, runId).screenshots.find(
    found => found.file === rawFile
  );
  const file = shot === undefined ? null : locate(root, shot.file);
  if (file === null) throw missing();
  const bytes = fs.readFileSync(file);
  const signature = SIGNATURES.find(known => known.is(bytes));
  if (signature === undefined || bytes.length > MAX_IMAGE_BYTES) {
    throw missing();
  }
  return {type: signature.type, bytes};
}
