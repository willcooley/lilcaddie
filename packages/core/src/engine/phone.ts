import {eq} from 'drizzle-orm';

import {
  ENV,
  LilCaddieError,
  assertNever,
  inSandbox,
  isIdOf,
  nowIso,
  readEnv,
  truncate,
  type DecisionId,
  type RunId,
} from '@lilcaddie/shared';

import {repositoryName} from '../orchestrator/worktree.js';
import {type EventPayload} from '../store/ledger.js';
import {decisions, type DecisionRow, type RunRow} from '../store/schema.js';
import {
  assertTrusted,
  getRun,
  isLive,
  pendingDecisions,
  positionOf,
  resolveRun,
  type EngineContext,
} from './context.js';
import {freshnessFingerprint} from './observe.js';
import {assertionProblem, type ApproverDevice} from './passkey.js';
import {
  REQUEST_LIFETIME_MS,
  SIGNING_ORIGIN,
  readAnswerCode,
  requestAddress,
  type PhoneAnswerCode,
  type PhoneAnswerKind,
} from './phone_code.js';
import {
  approvalPayload,
  decisionPayload,
  recordApproval,
  recordDecisionAnswer,
} from './records.js';
import {loopOfRun, runResidue, runResidueLines} from './residue.js';
import {
  approverKey,
  keyIdOf,
  signedMessage,
  signingAnchor,
  withRunHistory,
  type Approver,
  type Signer,
} from './signing.js';

/** How much text a phone is shown to read, over all its parts. */
export const MAX_SHOWN_CHARS = 6_000;

const NOT_RECORDED = 'Nothing was recorded.';
const ASK_AGAIN =
  'Ask for a new request with `lilcaddie device link` and give the person its address. Only their phone can answer it.';
const ONLY_THE_PERSON =
  'Only the person’s own phone makes a proof. Do not try to make one: give them the address `lilcaddie device link` prints and end your turn.';

type Phone = Approver & {readonly device: ApproverDevice};

/** Something that waits for the owner: a held decision, or the run itself. */
type Item =
  | {readonly run: RunRow; readonly decision: DecisionRow}
  | {readonly run: RunRow; readonly decision: null};

export interface PhoneRequest {
  readonly address: string;
  readonly device: string;
  readonly run: RunId;
  readonly kind: PhoneAnswerKind;
  /** The held decision it is for; null where it is for the run. */
  readonly decision: DecisionId | null;
  /** The run's other held decisions, each to be asked for on its own. */
  readonly others: readonly DecisionId[];
}

export interface PhoneAnswered {
  readonly kind: PhoneAnswerKind;
  readonly by: string;
  readonly run: RunRow;
  readonly decision: DecisionId | null;
}

/** The phones whose passkey was made on the website's page: a page served here could have been changed by an agent here. */
export function websitePhones(approvers: readonly Approver[]): Phone[] {
  return approvers.flatMap(approver =>
    approver.device?.origin === SIGNING_ORIGIN
      ? [{...approver, device: approver.device}]
      : []
  );
}

function invalid(message: string, hint: string): LilCaddieError {
  return new LilCaddieError(message, {code: 'E_INVALID_INPUT', hint});
}

function stale(why: string): LilCaddieError {
  return new LilCaddieError(`${why} ${NOT_RECORDED}`, {
    code: 'E_CONCURRENT',
    hint: ASK_AGAIN,
  });
}

/** The phone is shown this repository's name, so what it answers must be in this repository's record. */
function assertOwnRecord(): void {
  const elsewhere = [ENV.db, ENV.root].find(
    name => readEnv(name) !== undefined
  );
  if (elsewhere === undefined || inSandbox()) return;
  throw invalid(
    `${elsewhere} is set, so the record in use may be another repository's than the one the phone would be shown. ${NOT_RECORDED}`,
    `Unset ${elsewhere} and run this in the repository, or have the person answer at the computer.`
  );
}

/** Without a fingerprint an approval would stand for whatever the files became after it. */
function requireFingerprint(ctx: EngineContext, run: RunRow): string {
  const tree = freshnessFingerprint(ctx, run.id);
  if (tree !== null) return tree;
  throw invalid(
    `Git cannot say what the files of run ${run.id} are, so an approval from a phone would not be tied to them. ${NOT_RECORDED}`,
    'Check that git runs here (`git status`) and that this folder is in a repository. Otherwise the person approves at the computer, with `lilcaddie approve`.'
  );
}

function phoneNamed(ctx: EngineContext, name: string | undefined): Phone {
  const phones = websitePhones(ctx.approvers);
  const [only] = phones;
  if (only === undefined) {
    throw invalid(
      'No phone that answers on the website’s page is enrolled in this project, so there is no request to give.',
      'A person enrolls one at the computer: `lilcaddie device add phone --site`, then `lilcaddie device confirm phone`. Until then they answer there, with `lilcaddie approve` or `lilcaddie reject`.'
    );
  }
  if (name === undefined && phones.length === 1) return only;
  const named = phones.find(phone => phone.name === name);
  if (named !== undefined) return named;
  const names = phones.map(phone => phone.name).join(', ');
  throw invalid(
    name === undefined
      ? `Several phones are enrolled (${names}), and a request is for one.`
      : `No phone named "${name}" that answers on the website’s page is enrolled in this project.`,
    `Name one of these with --device: ${names}.`
  );
}

function requireLive(run: RunRow): void {
  if (isLive(run.status)) return;
  throw new LilCaddieError(
    `Run ${run.id} already ${run.status}. ${NOT_RECORDED}`,
    {code: 'E_NOT_ACTIVE', hint: 'Only a live run can be answered.'}
  );
}

function runOfDecision(ctx: EngineContext, id: DecisionId): RunId {
  const decision = ctx.store.db
    .select()
    .from(decisions)
    .where(eq(decisions.id, id))
    .get();
  if (decision === undefined) {
    throw new LilCaddieError(`No decision "${id}".`, {code: 'E_NOT_FOUND'});
  }
  if (decision.status !== 'pending-approval') {
    throw invalid(
      `Decision ${id} is ${decision.status}, not pending.`,
      'Only a pending decision can be answered.'
    );
  }
  if (decision.runId === null) {
    throw invalid(
      `Decision ${id} belongs to no run, and a phone answers what a run waits for.`,
      'A person answers it at the computer, with `lilcaddie approve` or `lilcaddie reject`.'
    );
  }
  return decision.runId;
}

/** The longest a text may be for all of them to fit, so that a long one cannot push another out. */
function longestThatFits(texts: readonly string[]): number {
  let left = MAX_SHOWN_CHARS;
  const lengths = texts.map(text => text.length).sort((a, b) => a - b);
  for (const [index, length] of lengths.entries()) {
    const share = Math.floor(left / (lengths.length - index));
    if (length > share) return share;
    left -= length;
  }
  return MAX_SHOWN_CHARS;
}

function cutToFit(texts: Readonly<Record<string, string>>): EventPayload {
  const longest = longestThatFits(Object.values(texts));
  return Object.fromEntries(
    Object.entries(texts).map(([name, text]) => [name, truncate(text, longest)])
  );
}

function shownOf(ctx: EngineContext, {run, decision}: Item): EventPayload {
  const goal: Readonly<Record<string, string>> =
    run.goal === null ? {} : {goal: run.goal};
  const texts: Readonly<Record<string, string>> =
    decision === null
      ? {
          ...goal,
          rested: runResidueLines(
            runResidue(ctx.store.db, run.id, loopOfRun(ctx.loops, run))
          ).join('\n'),
          ...(run.status === 'escalated'
            ? {stopped: run.reason ?? 'No reason was recorded.'}
            : {}),
        }
      : {
          ...goal,
          question: decision.question,
          chosen: decision.chosen,
          reason: decision.rationale,
        };
  return {
    goal: null,
    ...(decision === null ? {stopped: null} : {}),
    ...cutToFit(texts),
    // Every repository is mounted in the same folder there.
    repository: inSandbox()
      ? 'Not known: its record is kept in the sandbox'
      : repositoryName(ctx.root),
  };
}

interface Composed {
  readonly message: string;
  /** What the event holds beside what an answer at the computer records. */
  readonly extra: EventPayload;
}

/** The text a phone signs: the event its answer becomes, with what the phone shows, and its place in the ledger. */
function compose(
  ctx: EngineContext,
  item: Item,
  kind: PhoneAnswerKind,
  by: string,
  asked: string
): Composed {
  const extra = {asked, shown: shownOf(ctx, item)};
  const payload =
    item.decision === null
      ? approvalPayload(ctx, item.run, by, null)
      : decisionPayload(item.decision, null, by, null);
  return {
    message: signedMessage(
      kind,
      item.run.id,
      withRunHistory(ctx.store.db, item.run.id, {...payload, ...extra}),
      signingAnchor(ctx.store.db, item.run.id)
    ),
    extra,
  };
}

/**
 * Asks for the owner's answer from a phone, to one held decision or, where
 * none waits, to the run. An agent may ask: nothing is recorded, and only the
 * phone can answer.
 */
export function phoneRequest(
  ctx: EngineContext,
  target?: RunId | DecisionId,
  device?: string
): PhoneRequest {
  assertTrusted(ctx);
  assertOwnRecord();
  const named = isDecision(target) ? target : null;
  const run = resolveRun(
    ctx,
    isDecision(target) ? runOfDecision(ctx, target) : target
  );
  requireLive(run);
  positionOf(ctx, run);
  const phone = phoneNamed(ctx, device);
  const held = pendingDecisions(ctx, run.id);
  if (target !== undefined && named === null && held.length > 0) {
    throw invalid(
      `Run ${run.id} holds ${held.length} decision(s) to answer first: ${held.map(({id}) => id).join(', ')}.`,
      'Ask for each by its id with `lilcaddie device link <decision-id>`, then for the run.'
    );
  }
  const decision =
    (named === null ? held[0] : held.find(({id}) => id === named)) ?? null;
  if (decision === null) requireFingerprint(ctx, run);
  const kind = decision === null ? 'approval.granted' : 'decision.approved';
  const {message} = compose(ctx, {run, decision}, kind, phone.name, nowIso());
  return {
    address: requestAddress(run.id, {
      credentialId: phone.device.credentialId,
      message,
    }),
    device: phone.name,
    run: run.id,
    kind,
    decision: decision?.id ?? null,
    others: held.filter(({id}) => id !== decision?.id).map(({id}) => id),
  };
}

function isDecision(
  target: RunId | DecisionId | undefined
): target is DecisionId {
  return target !== undefined && isIdOf('decision', target);
}

function assertCurrent(
  ctx: EngineContext,
  run: RunRow,
  answer: PhoneAnswerCode
): void {
  const age = Date.parse(nowIso()) - Date.parse(answer.asked);
  if (age < 0 || age > REQUEST_LIFETIME_MS) {
    throw stale(
      `That answer is to a request made at ${answer.asked}, and a request is good for an hour.`
    );
  }
  if (answer.after !== signingAnchor(ctx.store.db, run.id)) {
    throw stale(
      `Run ${run.id} has recorded something since the phone was asked, or this answer was used already.`
    );
  }
  if (
    answer.kind === 'approval.granted' &&
    answer.tree !== requireFingerprint(ctx, run)
  ) {
    throw stale(
      'Files changed since the phone was asked, so what it approved is not what is here now.'
    );
  }
}

/** Gives the phone's proof as the signature of one text, and of no other. */
function signerOf(
  phone: Phone,
  message: string,
  proof: NonNullable<PhoneAnswerCode['proof']>
): Signer {
  const key = approverKey(phone);
  if (key === null) {
    throw new LilCaddieError(
      `The key of the phone "${phone.name}" cannot be read. ${NOT_RECORDED}`,
      {code: 'E_INVARIANT'}
    );
  }
  const {signature, ...webauthn} = proof;
  return {
    keyId: keyIdOf(key),
    webauthn,
    sign: asked => {
      if (asked !== message) {
        throw stale('The record changed while the answer was being recorded.');
      }
      const problem = assertionProblem(
        key,
        phone.device,
        message,
        signature,
        webauthn
      );
      if (problem !== null) {
        throw new LilCaddieError(
          `The proof given for the phone "${phone.name}" ${problem}. Either it is not that phone’s answer, or what the phone was shown has changed since. ${NOT_RECORDED}`,
          {code: 'E_HUMAN_ONLY', hint: ONLY_THE_PERSON}
        );
      }
      return signature;
    },
  };
}

/**
 * Records the owner's answer from a phone. An agent may hand it in, so who
 * runs this is not asked: the phone's proof takes that place. It must hold for
 * the text as the record gives it now, never for one the answer brings.
 */
export function answerFromPhone(
  ctx: EngineContext,
  code: string
): PhoneAnswered {
  assertTrusted(ctx);
  assertOwnRecord();
  const answer = readAnswerCode(code);
  const phone = websitePhones(ctx.approvers).find(
    ({name}) => name === answer.by
  );
  if (phone === undefined || answer.proof === undefined) {
    throw new LilCaddieError(
      answer.proof === undefined
        ? `That answer carries no proof by a phone, and an answer is for a person to give. ${NOT_RECORDED}`
        : `No phone named "${answer.by}" that answers on the website’s page is enrolled in this project. ${NOT_RECORDED}`,
      {code: 'E_HUMAN_ONLY', hint: ONLY_THE_PERSON}
    );
  }
  const run = getRun(ctx, answer.run);
  requireLive(run);
  positionOf(ctx, run);
  assertCurrent(ctx, run, answer);
  const decision =
    answer.id === null
      ? null
      : pendingDecisions(ctx, run.id).find(({id}) => id === answer.id);
  if (decision === undefined) {
    throw stale(`Run ${run.id} holds no decision ${String(answer.id)}.`);
  }
  const {message, extra} = compose(
    ctx,
    {run, decision},
    answer.kind,
    phone.name,
    answer.asked
  );
  const signer = signerOf(phone, message, answer.proof);
  const asPhone: EngineContext = {
    ...ctx,
    actor: `device:${phone.name}`,
    signer: () => signer,
  };
  switch (answer.kind) {
    case 'approval.granted':
      // No held decision was shown, so one that waits by now is refused, never approved with the run.
      recordApproval(asPhone, run, {by: phone.name, decisions: []}, extra);
      break;
    case 'decision.approved':
      recordDecisionAnswer(
        asPhone,
        answer.id,
        'approved',
        {by: phone.name},
        extra
      );
      break;
    case 'decision.rejected':
      recordDecisionAnswer(
        asPhone,
        answer.id,
        'rejected',
        {by: phone.name},
        extra
      );
      break;
    default:
      return assertNever(answer, 'answer');
  }
  return {
    kind: answer.kind,
    by: phone.name,
    run: getRun(ctx, run.id),
    decision: answer.id,
  };
}
