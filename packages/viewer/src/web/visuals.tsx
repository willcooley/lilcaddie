import {Section, ToneBadge} from '@lilcaddie/ui';
import type {ReactElement} from 'react';

import type {
  FindingSeverity,
  ScreenshotView,
  VisualReviewView,
  VisualsView,
} from '../api.js';
import {screenshotAddress} from './client.js';
import {clockTime} from './format.js';
import type {Tone} from '@lilcaddie/shared/theme';
import {count} from './story.js';

const SEVERITY_WORDS: Readonly<Record<FindingSeverity, string>> = {
  critical: 'Critical',
  important: 'Important',
  minor: 'Minor',
};

const SEVERITY_TONE: Readonly<Record<FindingSeverity, Tone>> = {
  critical: 'danger',
  important: 'caution',
  minor: 'unlit',
};

const VERDICT_TONE: Readonly<Record<VisualReviewView['verdict'], Tone>> = {
  pass: 'proceed',
  fail: 'danger',
  unknown: 'unlit',
};

const FRAME =
  'flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg bg-background ring-1 ring-border';

const VERDICT_WORDS: Readonly<Record<VisualReviewView['verdict'], string>> = {
  pass: 'The review found nothing that has to be fixed.',
  fail: 'The review found things that have to be fixed.',
  unknown: 'The review did not say whether it passed.',
};

function nameOf(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1);
}

function Shot({
  runId,
  shot,
}: {
  readonly runId: string;
  readonly shot: ScreenshotView;
}): ReactElement {
  const caption = shot.shows === '' ? nameOf(shot.file) : shot.shows;
  return (
    <li className="min-w-0">
      <figure className="flex flex-col gap-2">
        {shot.present ? (
          <a
            className={FRAME}
            href={screenshotAddress(runId, shot.file)}
            target="_blank"
            rel="noreferrer"
            title="Open the picture at its full size"
          >
            <img
              src={screenshotAddress(runId, shot.file)}
              alt={caption}
              loading="lazy"
              className="size-full object-contain"
            />
          </a>
        ) : (
          <p
            className={`${FRAME} p-3 text-center text-sm text-muted-foreground`}
          >
            This picture is no longer in the repository.
          </p>
        )}
        <figcaption className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold break-words text-foreground">
            {caption}
          </span>
          <span className="text-sm text-muted-foreground">
            {shot.source === 'check'
              ? 'Opened by lilcaddie when the checks ran'
              : 'Listed by the agent; lilcaddie did not check it'}
            {shot.phase !== '' && `, in “${shot.phase}”`}
          </span>
          <code className="text-xs break-all text-muted-foreground">
            {shot.file}
          </code>
        </figcaption>
      </figure>
    </li>
  );
}

function Review({review}: {readonly review: VisualReviewView}): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t border-border pt-4">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-md text-foreground">
        <ToneBadge tone={VERDICT_TONE[review.verdict]}>
          {VERDICT_WORDS[review.verdict]}
        </ToneBadge>
        <span className="text-sm text-muted-foreground">
          {clockTime(review.at)}
          {review.phase !== '' && `, in “${review.phase}”`}, from{' '}
          {count(review.screenshots, 'screenshot')}. This is the agent’s own
          account.
        </span>
      </p>
      {review.summary !== '' && (
        <p className="max-w-3xl text-md break-words text-secondary-foreground">
          {review.summary}
        </p>
      )}
      {review.findings.length === 0 ? (
        <p className="text-sm text-muted-foreground">No findings.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {review.findings.map((finding, index) => (
            <li
              key={`${finding.id}:${index}`}
              className="flex max-w-3xl flex-col gap-1 py-3 first:pt-0 last:pb-0"
            >
              <p className="text-md break-words text-foreground">
                <ToneBadge tone={SEVERITY_TONE[finding.severity]}>
                  {SEVERITY_WORDS[finding.severity]}
                </ToneBadge>{' '}
                {finding.where !== '' && `${finding.where}: `}
                {finding.problem}
              </p>
              {finding.fix !== '' && (
                <p className="text-md break-words text-secondary-foreground">
                  To put it right: {finding.fix}
                </p>
              )}
              <p className="text-sm break-all text-muted-foreground">
                {[finding.id, finding.rule, nameOf(finding.file)]
                  .filter(part => part !== '')
                  .join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      )}
      {review.notChecked.length > 0 && (
        <details className="text-sm text-secondary-foreground">
          <summary className="cursor-pointer py-1 font-semibold">
            {count(review.notChecked.length, 'thing')} it could not check
          </summary>
          <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">
            {review.notChecked.map(line => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function Visuals({
  runId,
  visuals,
}: {
  readonly runId: string;
  readonly visuals: VisualsView;
}): ReactElement | null {
  const {screenshots, reviews} = visuals;
  if (screenshots.length === 0 && reviews.length === 0) return null;
  const latest = reviews.at(-1);
  const earlier = reviews.slice(0, -1).reverse();
  return (
    <Section
      title="What it looked like"
      description={`${count(screenshots.length, 'screenshot')} taken during this run${
        latest === undefined ? ', not reviewed' : ''
      }`}
    >
      <div className="flex min-w-0 flex-col gap-5">
        {screenshots.length > 0 && (
          <ul className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {screenshots.map(shot => (
              <Shot key={shot.file} runId={runId} shot={shot} />
            ))}
          </ul>
        )}
        {latest !== undefined && <Review review={latest} />}
        {earlier.length > 0 && (
          <details className="border-t border-border pt-3">
            <summary className="cursor-pointer py-1 text-sm font-semibold text-secondary-foreground">
              {count(earlier.length, 'earlier review')}
            </summary>
            {earlier.map(review => (
              <Review key={review.at} review={review} />
            ))}
          </details>
        )}
      </div>
    </Section>
  );
}
