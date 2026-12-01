import * as fs from 'node:fs';
import * as path from 'node:path';

import type {Engine} from '@lilcaddie/core';
import {
  LilCaddieError,
  isInside,
  parseId,
  truncate,
  type RunId,
} from '@lilcaddie/shared';

import {z} from 'zod';

import {
  FINDING_SEVERITIES,
  type ScreenshotView,
  type VisualFindingView,
  type VisualReviewView,
  type VisualsView,
} from './api.js';

export const VISUAL_REVIEW_KIND = 'visual-review';

const MAX_SCREENSHOTS = 60;
const MAX_REVIEWS = 20;
const MAX_FINDINGS = 100;
const MAX_NOT_CHECKED = 40;
const MAX_TEXT_CHARS = 600;
const MAX_FILE_CHARS = 400;
const MAX_EVIDENCE_EVENTS = 500;
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const IMAGE = /\.(png|jpe?g|webp|gif)$/i;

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

const words = (max: number): z.ZodType<string> =>
  z
    .string()
    .catch('')
    .transform(value => truncate(value.trim(), max));

const checkEvidenceSchema = z.object({
  dir: z.string(),
  images: z.array(z.unknown()),
});
const checkImageSchema = z.object({name: z.string()});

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
  severity: z.enum(FINDING_SEVERITIES).catch('important'),
  file: words(MAX_FILE_CHARS),
  where: words(MAX_TEXT_CHARS),
  rule: words(80),
  problem: words(MAX_TEXT_CHARS),
  fix: words(MAX_TEXT_CHARS),
});

function each<T>(schema: z.ZodType<T>, items: readonly unknown[]): T[] {
  return items.flatMap(item => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function stored<T>(schema: z.ZodType<T>, json: string): T | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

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

function locate(root: string, file: string): string | null {
  const absolute = path.resolve(root, file);
  if (!isInside(root, absolute)) return null;
  try {
    const found = fs.statSync(absolute);
    return found.isFile() && found.size <= MAX_IMAGE_BYTES ? absolute : null;
  } catch {
    return null;
  }
}

export function visualsView(
  engine: Engine,
  root: string,
  runId: RunId
): VisualsView {
  const shots = new Map<string, Omit<ScreenshotView, 'present'>>();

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
    reviews: reviews.slice(-MAX_REVIEWS),
  };
}

export interface ScreenshotFile {
  readonly type: string;
  readonly bytes: Buffer;
}

export function readScreenshot(
  engine: Engine,
  root: string,
  rawId: string,
  rawFile: string
): ScreenshotFile {
  const runId = parseId('run', rawId);
  const missing = (): LilCaddieError =>
    new LilCaddieError(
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
