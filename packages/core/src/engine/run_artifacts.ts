import * as fs from 'node:fs';
import * as path from 'node:path';
import {and, asc, desc, eq} from 'drizzle-orm';
import {LilCaddieError, type RunId} from '@lilcaddie/shared';
import {renderArtifact, type ArtifactTemplate} from '../artifact/artifact.js';
import {type Phase} from '../loop/definition.js';
import {ledgerTip, parsePayload} from '../store/ledger.js';
import {
  artifacts,
  decisions,
  events,
  evidence,
  EVIDENCE_METHODS,
  type ArtifactRow,
  type EvidenceMethod,
  type RunRow,
} from '../store/schema.js';
import {
  assertTrusted,
  emit,
  fileMatches,
  isLive,
  lastResults,
  outputsFor,
  resolveRun,
  type ArtifactCheck,
  type EngineContext,
} from './context.js';
import {
  REVIEW_KIND,
  basisShown,
  latestGateBases,
  loopOfRun,
  madeBy,
  runExceptions,
} from './residue.js';
import {findingEndings} from './review_findings.js';

type ResidueOrder = 'before' | 'after';

/** Whether a record came before or after the checks' residue was shown, where that was kept. */
function orderOf(
  method: EvidenceMethod | null,
  afterResidue: boolean | null
): ResidueOrder | null {
  if (method === null || afterResidue === null) return null;
  return afterResidue ? 'after' : 'before';
}

/** How a record was made and when, as a report prints it; empty when it did not say. */
function madeOf(
  method: EvidenceMethod | null,
  afterResidue: boolean | null
): string {
  if (method === null) return '';
  const order = orderOf(method, afterResidue);
  return order === null
    ? madeBy(method)
    : `${madeBy(method)}, and recorded ${order} the checks’ residue was shown`;
}

interface Stated {
  readonly method: EvidenceMethod | null;
  readonly afterResidue: boolean | null;
}

const NOT_STATED: Stated = {method: null, afterResidue: null};

/**
 * How each piece of the run's evidence was made, as the ledger says, by the
 * place of its event. A report tells a person whether a review was made by
 * the session that wrote the work, so it takes that from the event and not
 * from the row, which can be edited where the ledger cannot.
 */
function statedInLedger(ctx: EngineContext, run: RunRow): Map<number, Stated> {
  const stated = new Map<number, Stated>();
  const added = ctx.store.db
    .select({seq: events.seq, payload: events.payload})
    .from(events)
    .where(and(eq(events.runId, run.id), eq(events.kind, 'evidence.added')))
    .all();
  for (const event of added) {
    const payload = parsePayload(event.payload);
    const after = payload['afterResidue'];
    stated.set(event.seq, {
      method:
        EVIDENCE_METHODS.find(known => known === payload['method']) ?? null,
      afterResidue: typeof after === 'boolean' ? after : null,
    });
  }
  return stated;
}

export function renderRunArtifact(
  ctx: EngineContext,
  name: string,
  runId?: RunId
): {name: string; path: string; sha256: string; unchanged: boolean} {
  assertTrusted(ctx);
  // Named first, so a name that is no template is told as that, whatever the run's state.
  artifactTemplate(ctx, name);
  const run = resolveRun(ctx, runId);
  if (!isLive(run.status)) {
    throw new LilCaddieError(
      `Run ${run.id} is ${run.status}, so no artifact is rendered for it.`,
      {
        code: 'E_NOT_ACTIVE',
        hint: 'The artifacts of a run that has ended stand as its last phase left them. Start a new run to render them again.',
      }
    );
  }
  return renderArtifactOf(ctx, name, run);
}

/**
 * Renders one artifact of a run whatever the run's state: the engine's own
 * last render follows the run's end. Its callers have asked for the agreement
 * by then: a run that moved is told to its artifacts, whatever is on disk.
 */
function renderArtifactOf(
  ctx: EngineContext,
  name: string,
  run: RunRow
): {name: string; path: string; sha256: string; unchanged: boolean} {
  const template = artifactTemplate(ctx, name);
  const declared = ctx.loops
    .get(run.loop)
    ?.phases.some(phase => phase.artifacts.includes(name));
  if (declared !== true) {
    throw new LilCaddieError(
      `Loop "${run.loop}" does not render an artifact "${name}", so it is not rendered for run ${run.id}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'An artifact is rendered for a run whose loop lists it under a phase\'s "artifacts". Adding it there is a change to the loop, made between runs.',
      }
    );
  }
  return {
    name,
    ...recordRendered(ctx, run.id, template, artifactData(ctx, run)),
  };
}

interface Recorded {
  readonly path: string;
  readonly sha256: string;
  /** True when the run's last render of this template gave the same file, which is still as written. */
  readonly unchanged: boolean;
}

/**
 * Renders `template` from `data`, writes the file and records it (an
 * `artifact.rendered` event and an artifacts row, in one transaction).
 * Writes and records nothing when the run's last render of the template gave
 * the same file and that file is unedited, and, where `sameData` is set, was
 * rendered from the same data: for records whose data says more than the file
 * shows. The caller checks trust first.
 */
export function recordRendered(
  ctx: EngineContext,
  runId: RunId,
  template: ArtifactTemplate,
  data: unknown,
  sameData = false
): Recorded {
  const rendered = renderArtifact(ctx.root, template, data);
  const previous = ctx.store.db
    .select()
    .from(artifacts)
    .where(and(eq(artifacts.runId, runId), eq(artifacts.name, template.name)))
    .orderBy(desc(artifacts.id))
    .limit(1)
    .get();
  const summary = {path: rendered.path, sha256: rendered.sha256};
  if (
    previous?.sha256 === rendered.sha256 &&
    (!sameData || previous.dataSha256 === rendered.dataSha256) &&
    previous.path === rendered.path &&
    fileMatches(ctx.root, rendered.path, rendered.sha256)
  ) {
    return {...summary, unchanged: true};
  }
  fs.mkdirSync(path.dirname(rendered.absolute), {recursive: true});
  fs.writeFileSync(rendered.absolute, rendered.content);
  ctx.store.write(tx => {
    const event = emit(
      ctx,
      tx,
      'artifact.rendered',
      {
        name: template.name,
        path: rendered.path,
        sha256: rendered.sha256,
        templateSha256: template.sha256,
        dataSha256: rendered.dataSha256,
        data,
      },
      runId
    );
    tx.insert(artifacts)
      .values({
        runId,
        name: template.name,
        path: rendered.path,
        sha256: rendered.sha256,
        templateSha256: template.sha256,
        dataSha256: rendered.dataSha256,
        eventSeq: event.seq,
        createdAt: event.createdAt,
      })
      .run();
  });
  return {...summary, unchanged: false};
}

export function verifyArtifacts(ctx: EngineContext): ArtifactCheck[] {
  const {db} = ctx.store;
  const latest = new Map<string, ArtifactRow>();
  for (const row of db
    .select()
    .from(artifacts)
    .orderBy(asc(artifacts.id))
    .all()) {
    latest.set(row.path, row);
  }
  return [...latest.values()]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map(row => {
      const onDisk = fileMatches(ctx.root, row.path, row.sha256)
        ? 'match'
        : fs.existsSync(path.resolve(ctx.root, row.path))
          ? 'modified'
          : 'missing';
      const template = ctx.artifactTemplates.get(row.name);
      let reproducible: boolean | null = null;
      if (template?.sha256 === row.templateSha256) {
        const recorded = db
          .select({payload: events.payload})
          .from(events)
          .where(eq(events.seq, row.eventSeq))
          .get();
        reproducible =
          recorded !== undefined &&
          renderArtifact(
            ctx.root,
            template,
            parsePayload(recorded.payload)['data']
          ).sha256 === row.sha256;
      }
      return {
        name: row.name,
        path: row.path,
        runId: row.runId,
        onDisk,
        reproducible,
        ok: onDisk === 'match' && reproducible !== false,
      };
    });
}

export function artifactTemplate(
  ctx: EngineContext,
  name: string
): ArtifactTemplate {
  const template = ctx.artifactTemplates.get(name);
  if (template === undefined) {
    const known = [...ctx.artifactTemplates.keys()].sort().join(', ');
    throw new LilCaddieError(`No artifact template "${name}".`, {
      code: 'E_NOT_FOUND',
      hint: known
        ? `Known artifacts: ${known}.`
        : 'No artifact templates are defined.',
    });
  }
  return template;
}

export function renderPhaseArtifacts(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): void {
  for (const name of phase.artifacts) renderArtifactOf(ctx, name, run);
}

export function artifactData(
  ctx: EngineContext,
  run: RunRow
): Record<string, unknown> {
  const {db} = ctx.store;
  const usable = loopOfRun(ctx.loops, run);
  const tip = ledgerTip(db);
  const recorded = db
    .select({
      id: evidence.id,
      phase: evidence.phase,
      kind: evidence.kind,
      summary: evidence.summary,
      source: evidence.source,
      eventSeq: evidence.eventSeq,
    })
    .from(evidence)
    .where(eq(evidence.runId, run.id))
    .orderBy(asc(evidence.id))
    .all();
  const stated = statedInLedger(ctx, run);
  const made = recorded.map(({eventSeq, ...row}) => ({
    ...row,
    ...(stated.get(eventSeq) ?? NOT_STATED),
  }));
  const reviewed =
    made.findLast(row => row.kind === REVIEW_KIND)?.method ?? null;
  const basisOf = latestGateBases(db, run.id, usable);
  return {
    ledger: {seq: tip?.seq ?? 0, head: tip?.hash ?? null},
    run: {
      id: run.id,
      loop: run.loop,
      goal: run.goal,
      status: run.status,
      phase: run.phase,
      iteration: run.iteration,
      harness: run.harness,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
    },
    loop: {
      name: run.loop,
      version: run.loopVersion,
      hash: run.loopHash,
      description: usable?.description ?? '',
    },
    phases: (usable?.phases ?? []).map((phase, index) => ({
      id: phase.id,
      title: phase.title,
      number: index + 1,
      state:
        index < run.phaseIndex || run.status === 'completed'
          ? 'passed'
          : index === run.phaseIndex
            ? 'current'
            : 'pending',
      gates: lastResults(ctx, run, phase).map(result => {
        const basis = basisOf(phase.id, result.gate);
        return {
          gate: result.gate,
          pass: result.pass,
          evaluated: result.evaluated,
          enforced: result.enforced,
          basis,
          // A template cannot compare values, so the wording comes with the data.
          basisShown: basisShown(basis),
          message: result.message.split('\n')[0] ?? '',
        };
      }),
    })),
    decisions: db
      .select({
        id: decisions.id,
        source: decisions.source,
        phase: decisions.phase,
        question: decisions.question,
        chosen: decisions.chosen,
        rationale: decisions.rationale,
        reversibility: decisions.reversibility,
        status: decisions.status,
        rule: decisions.rule,
      })
      .from(decisions)
      .where(eq(decisions.runId, run.id))
      .orderBy(asc(decisions.eventSeq))
      .all(),
    evidence: made.map(({afterResidue, ...row}) => ({
      ...row,
      order: orderOf(row.method, afterResidue),
      made: madeOf(row.method, afterResidue),
    })),
    review: {method: reviewed, author: reviewed === 'author'},
    findings: findingEndings(db, run.id),
    outputs: outputsFor(ctx, run.id),
    exceptions: runExceptions(db, run.id),
  };
}
