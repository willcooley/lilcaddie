import {
  holdsCommit,
  runEvidenceSchema,
  type RunEvidence,
} from '@lilcaddie/core';
import {
  LilCaddieError,
  inSandbox,
  isLilCaddieError,
  lf,
  parseId,
  truncate,
  valueWithoutSecrets,
} from '@lilcaddie/shared';

import {EXIT_OK, nonEmpty, type Command} from '../command.js';
import {printJson, wantsJson} from '../json.js';
import {MAX_SUMMARY_MESSAGE_CHARS, fenced, span} from './ci.js';
import {
  EVIDENCE_MARKER,
  ghRunner,
  openPullRequest,
  putComment,
  type OpenPullRequest,
} from './github.js';

/** The longest summary written: under the 65,536 characters GitHub takes for a comment. */
const MAX_SUMMARY_CHARS = 60_000;

/** The pull request a summary is written for, and whether the commit the gates were last judged at is in its history; null where git could not say. */
export interface PostedTo extends OpenPullRequest {
  readonly holdsJudged: boolean | null;
}

type JudgedGate = RunEvidence['gates'][number];
type WaiverUsed = RunEvidence['waivers'][number];
type ApprovalGiven = RunEvidence['approvals'][number];

const LISTS = ['gates', 'waivers', 'approvals', 'phases'] as const;
type ListName = (typeof LISTS)[number];

/** How many entries of each list a summary keeps. */
type Kept = Readonly<Record<ListName, number>>;

const NAMED: Readonly<Record<ListName, string>> = {
  gates: 'gate(s)',
  waivers: 'waiver(s)',
  approvals: 'approval(s)',
  phases: 'phase(s)',
};

/** What a list says of the entries it does not show, of `total` in the record; nothing for a list shown whole. */
function leftOut(list: ListName, total: number, kept: number): string[] {
  const more = total - kept;
  return more > 0
    ? [`${more} more ${NAMED[list]} were left out to keep this comment short.`]
    : [];
}

/** As many characters of a commit's name as a reader needs to tell it from another. */
const SHORT_COMMIT_CHARS = 12;

/** Where a judging was made, for a cell of the gates' table. */
function judgedAt(tree: JudgedGate['judged']): string {
  if (tree.head === null) return 'not known';
  const commit = span(tree.head.slice(0, SHORT_COMMIT_CHARS));
  return tree.dirty === true ? `${commit}, with uncommitted changes` : commit;
}

/** Each function below gives the blocks of one part of the summary; a blank line goes between two blocks. */
function gateBlocks(gates: readonly JudgedGate[], kept: number): string[] {
  const heading = '### Gates';
  if (gates.length === 0) {
    return [heading, 'No gate of this run has been judged.'];
  }
  const shown = gates.slice(0, kept);
  const table = [
    '| Gate | Phase | Last result | Judged at |',
    '| --- | --- | --- | --- |',
    ...shown.map(
      gate =>
        `| ${span(gate.gate)} | ${span(gate.phase)} | ${gate.result} | ${judgedAt(gate.judged)} |`
    ),
  ].join('\n');
  return [
    heading,
    ...(shown.length === 0 ? [] : [table]),
    ...shown
      .filter(gate => gate.result !== 'passed')
      .flatMap(gate => [
        `What ${span(gate.gate)} of ${span(gate.phase)} said:`,
        fenced(truncate(lf(gate.message), MAX_SUMMARY_MESSAGE_CHARS)),
      ]),
    ...leftOut('gates', gates.length, kept),
  ];
}

function waiverBlocks(evidence: RunEvidence, kept: number): string[] {
  // A reason is kept whole, so it is fenced: a code span would cut it short.
  const waiverBlock = (waiver: WaiverUsed): string[] => [
    `${span(waiver.gate)}: ${span(waiver.covers)}, recorded by ${span(waiver.by)}, confirmed by ${span(waiver.confirmedBy)}. Its reason:`,
    fenced(lf(waiver.reason)),
  ];
  const total = evidence.waivers.length + evidence.waiversLeftOut;
  return [
    '### Waivers',
    ...(total === 0
      ? [
          'The last judging of each gate set nothing aside under a waiver in force.',
        ]
      : evidence.waivers.slice(0, kept).flatMap(waiverBlock)),
    ...leftOut('waivers', total, kept),
    `Waivers those judgings used that are not in force (awaiting a person, refused or revoked): ${evidence.waiversNotInForce}.`,
  ];
}

function approvalBlocks(evidence: RunEvidence, kept: number): string[] {
  const approvalLine = (approval: ApprovalGiven): string =>
    `- ${span(approval.phase)}: approved by ${span(approval.by)} ${
      approval.key === null
        ? '(a name as given, which no key signed)'
        : `(signed with key ${span(approval.key)})`
    } at ${span(approval.at)}.`;
  const shown = evidence.approvals.slice(0, kept);
  const total = evidence.approvals.length + evidence.approvalsLeftOut;
  return [
    '### Approvals',
    ...(total === 0
      ? ['The run has received no approval.']
      : shown.length === 0
        ? []
        : [shown.map(approvalLine).join('\n')]),
    ...leftOut('approvals', total, kept),
    ...(evidence.approvalAwaited === null
      ? []
      : [
          `The approval of phase ${span(evidence.approvalAwaited)} is waited for and has not been given.`,
        ]),
  ];
}

function phaseBlocks(
  phases: RunEvidence['phasesNotPassed'],
  kept: number
): string[] {
  const heading = '### Not checked yet';
  if (phases === null) {
    return [
      heading,
      'The phases the run has not passed are not known: the loop is no longer as the run pinned it.',
    ];
  }
  if (phases.length === 0) {
    return [heading, 'The run has passed every phase of its loop.'];
  }
  const shown = phases.slice(0, kept);
  return [
    heading,
    'The run has not passed these phases of its loop, so nothing they check is confirmed:',
    ...(shown.length === 0
      ? []
      : [shown.map(phase => `- ${span(phase)}`).join('\n')]),
    ...leftOut('phases', phases.length, kept),
  ];
}

/** What is said of where the gates were last judged, against the head commit of the pull request. */
function againstPullRequest(
  judged: string | null,
  pullRequest: PostedTo
): string {
  const head = span(pullRequest.headCommit);
  if (judged === null) {
    return `Whether this evidence is of the pull request’s head commit, ${head}, is therefore not known either.`;
  }
  const at = span(judged);
  if (pullRequest.holdsJudged === true) {
    return `**This evidence is for an earlier commit.** The gates were last judged at ${at}, and the head commit of the pull request is ${head}.`;
  }
  if (pullRequest.holdsJudged === false) {
    return `**This evidence is not of this pull request.** The gates were last judged at ${at}, which is not in the history of the pull request’s head commit, ${head}.`;
  }
  return `The gates were last judged at ${at}, and the head commit of the pull request is ${head}. Whether ${at} is in the pull request’s history is not known: git here does not have both commits.`;
}

function commitBlocks(
  evidence: RunEvidence,
  pullRequest: PostedTo | null
): string[] {
  const {judged, gates} = evidence;
  const blocks = [
    judged.head === null
      ? 'Judged commit: not known. The record holds no commit for the last judging of this run.'
      : `Judged commit: ${span(judged.head)}`,
  ];
  if (judged.dirty === true) {
    blocks.push(
      'The working tree held uncommitted changes when it was judged, so the gates judged more than that commit holds.'
    );
  }
  const elsewhere = gates.filter(gate => gate.judged.head !== judged.head);
  if (judged.head !== null && elsewhere.length > 0) {
    blocks.push(
      `**Not every gate was last judged at that commit.** ${elsewhere.length} gate(s) were last judged at another commit, or at one the record does not name, as the table below shows: what changed after it was not judged by them.`
    );
  }
  if (pullRequest === null || pullRequest.headCommit === judged.head) {
    return blocks;
  }
  return [...blocks, againstPullRequest(judged.head, pullRequest)];
}

const BETWEEN_BLOCKS = '\n\n';

const HALF_A_CHARACTER =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const REPLACEMENT_CHARACTER = '\uFFFD';

/** Text in which no cut has left half of a two-unit character: GitHub is sent the text as JSON, which such a half makes unreadable. The length stays the same. */
function wellFormed(text: string): string {
  return text.replace(HALF_A_CHARACTER, REPLACEMENT_CHARACTER);
}

interface Section {
  readonly list: ListName | null;
  readonly text: string;
}

function sections(
  evidence: RunEvidence,
  pullRequest: PostedTo | null,
  kept: Kept
): Section[] {
  const {run, ledger} = evidence;
  const section = (list: ListName | null, blocks: string[]): Section => ({
    list,
    text: blocks.join(BETWEEN_BLOCKS),
  });
  return [
    section(null, [
      `${EVIDENCE_MARKER}\n## lilcaddie: gate evidence of run ${span(run.id)}`,
      `Loop ${span(run.loop)}; the run is ${run.status}, in phase ${span(run.phase)}. This is what the run’s record holds: lilcaddie judged the gates itself, and the names of people are as the record has them.`,
      ...commitBlocks(evidence, pullRequest),
    ]),
    section('gates', gateBlocks(evidence.gates, kept.gates)),
    section('waivers', waiverBlocks(evidence, kept.waivers)),
    section('approvals', approvalBlocks(evidence, kept.approvals)),
    section('phases', phaseBlocks(evidence.phasesNotPassed, kept.phases)),
    section(null, [
      '### Ledger',
      `Head of the ledger when this was written: ${span(ledger.hash)}, at sequence number ${ledger.seq}. \`lilcaddie ledger verify\` in the run’s checkout prints the head the record has now.`,
    ]),
  ];
}

/** The evidence with every value that has the shape of a secret replaced, read back so that the copy is not taken on trust. */
function withoutSecretValues(evidence: RunEvidence): RunEvidence {
  const redacted = runEvidenceSchema.safeParse(valueWithoutSecrets(evidence));
  if (!redacted.success) {
    throw new LilCaddieError(
      'The run’s evidence could not be checked for secrets, so no summary was written.',
      {
        code: 'E_INVARIANT',
        hint: 'Nothing was printed or sent. Run `lilcaddie doctor`, and report this with the run’s id.',
        cause: redacted.error,
      }
    );
  }
  return redacted.data;
}

/**
 * A run's evidence as the Markdown of lilcaddie's comment: its first line the
 * marker, then the judged commit, the gates, the waivers, the approvals, the
 * phases not passed and the ledger's head. Secrets are taken out of the whole
 * value before a word is written. A summary that would be too long for a
 * comment has the list that takes the most room halved until it fits, and
 * says for each list how many entries it left out.
 */
export function evidenceSummary(
  evidence: RunEvidence,
  pullRequest: PostedTo | null
): string {
  const safe = withoutSecretValues(evidence);
  let kept: Kept = {
    gates: safe.gates.length,
    waivers: safe.waivers.length,
    approvals: safe.approvals.length,
    phases: safe.phasesNotPassed?.length ?? 0,
  };
  for (;;) {
    const written = sections(safe, pullRequest, kept);
    const summary = wellFormed(
      written.map(section => section.text).join(BETWEEN_BLOCKS)
    );
    if (summary.length <= MAX_SUMMARY_CHARS) return summary;
    let longest: ListName | null = null;
    let most = 0;
    for (const {list, text} of written) {
      if (list !== null && kept[list] > 0 && text.length > most) {
        longest = list;
        most = text.length;
      }
    }
    if (longest === null) {
      return wellFormed(truncate(summary, MAX_SUMMARY_CHARS));
    }
    kept = {...kept, [longest]: Math.floor(kept[longest] / 2)};
  }
}

const NO_PULL_REQUEST =
  'No open pull request was found for this branch, so nothing was posted.';

const IN_THE_SANDBOX =
  'This project’s record is kept in the sandbox, which holds no sign-in for GitHub, so its evidence cannot be posted from here.';

export const PR_COMMANDS: Readonly<Record<string, Command>> = {
  'pr evidence': {
    usage: 'lilcaddie pr evidence [--run <run-id>] [--post]',
    summary:
      'Print a run’s gate evidence as Markdown: the commit judged, each gate’s last result, the waivers used, who approved, the phases not passed and the ledger’s head. The run named, else the one being worked on, else the newest. With --post, make it lilcaddie’s one comment on the open pull request of this branch, through `gh`, and record that it was posted. Nothing is sent without --post, and an agent’s process is refused.',
    options: {
      run: {type: 'string'},
      post: {type: 'boolean'},
    },
    needs: 'project',
    json: true,
    run: ({io, args, engine}) => {
      const named = nonEmpty(args, 'run');
      if (args.values['post'] === true && inSandbox()) {
        throw new LilCaddieError(IN_THE_SANDBOX, {
          code: 'E_INVALID_INPUT',
          hint: 'Print the summary and post it with `gh` yourself: `lilcaddie pr evidence > evidence.md`, then `gh pr comment --body-file evidence.md`. A comment posted that way is not kept in the run’s record. Nothing was sent.',
        });
      }
      const evidence = engine.runEvidence(
        named === undefined ? undefined : parseId('run', named)
      );
      if (args.values['post'] !== true) {
        const summary = evidenceSummary(evidence, null);
        if (wantsJson(args)) {
          printJson(io, 'pr-evidence', {
            run: evidence.run.id,
            pullRequest: null,
            posted: null,
            summary: {untrusted: true, text: summary},
          });
        } else {
          io.out(summary);
        }
        return EXIT_OK;
      }
      const gh = io.gh ?? ghRunner(io.cwd);
      const pullRequest = openPullRequest(gh);
      if (pullRequest === null) {
        throw new LilCaddieError(NO_PULL_REQUEST, {
          code: 'E_NOT_FOUND',
          hint: 'Open one for the branch that is checked out here (`gh pr create`), or run this in the checkout of the branch that has one. A closed or merged pull request is not posted to.',
        });
      }
      const judgedCommit = evidence.judged.head;
      const postedTo: PostedTo = {
        ...pullRequest,
        holdsJudged:
          judgedCommit === null
            ? null
            : holdsCommit(io.cwd, pullRequest.headCommit, judgedCommit),
      };
      if (postedTo.holdsJudged === false && named === undefined) {
        throw new LilCaddieError(
          `Run ${evidence.run.id} was last judged at commit ${judgedCommit ?? ''}, which is not in the history of pull request #${pullRequest.number}, so its evidence was not posted.`,
          {
            code: 'E_INVALID_INPUT',
            hint: 'It is the run being worked on here, or the newest in the record, and not one of this branch’s. Name the run whose evidence belongs on this pull request: `lilcaddie pr evidence --run <run-id> --post`. Nothing was sent.',
          }
        );
      }
      const summary = evidenceSummary(evidence, postedTo);
      const posted = putComment(gh, pullRequest.number, summary);
      // Only once the comment is there: a send that failed leaves nothing in the record.
      try {
        engine.recordPrComment(parseId('run', evidence.run.id), {
          pullRequest: pullRequest.number,
          url: pullRequest.url,
          commentId: posted.id,
          replaced: posted.replaced,
          judgedCommit: evidence.judged.head,
          headCommit: pullRequest.headCommit,
          ledgerHead: evidence.ledger.hash,
        });
      } catch (error) {
        throw new LilCaddieError(
          `The comment is on the pull request (${posted.url}), but that it was posted could not be kept in the run’s record.`,
          {
            code: isLilCaddieError(error) ? error.code : 'E_INVARIANT',
            hint: 'Nothing on GitHub needs undoing. Put right what the cause below says, then run the command again: it replaces the same comment and records it.',
            cause: error,
          }
        );
      }
      if (posted.extra > 0) {
        io.err(
          `warning: this pull request carries ${posted.extra} more comment(s) of lilcaddie’s by the same account. The oldest was replaced; delete the others on GitHub.`
        );
      }
      if (wantsJson(args)) {
        printJson(io, 'pr-evidence', {
          run: evidence.run.id,
          pullRequest,
          posted: {
            commentId: posted.id,
            url: posted.url,
            replaced: posted.replaced,
            extra: posted.extra,
          },
          summary: {untrusted: true, text: summary},
        });
        return EXIT_OK;
      }
      io.out(
        `${posted.replaced ? 'Replaced' : 'Posted'} the gate evidence of run ${evidence.run.id} on ${pullRequest.url}: ${posted.url}`
      );
      return EXIT_OK;
    },
  },
};
