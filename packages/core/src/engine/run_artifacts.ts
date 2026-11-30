/**
 * Rendering a run's artifacts from its recorded data, and verifying them
 * afterwards. The template language itself lives in `../artifact`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {and, asc, desc, eq} from 'drizzle-orm';
import {LooprigError, type RunId} from '@looprig/shared';
import {renderArtifact, type ArtifactTemplate} from '../artifact/artifact.js';
import {type Phase} from '../loop/definition.js';
import {ledgerTip, parsePayload} from '../store/ledger.js';
import {
  artifacts,
  decisions,
  events,
  evidence,
  type ArtifactRow,
  type RunRow,
} from '../store/schema.js';
import {
  assertTrusted,
  emit,
  fileMatches,
  lastResults,
  outputsFor,
  resolveRun,
  type ArtifactCheck,
  type EngineContext,
} from './context.js';

/** Implements `Engine.renderArtifact`. */
export function renderRunArtifact(
  ctx: EngineContext,
  name: string,
  runId?: RunId
): {name: string; path: string; sha256: string; unchanged: boolean} {
  // A template says where looprig writes, and is the repository's own.
  assertTrusted(ctx);
  const template = artifactTemplate(ctx, name);
  const run = resolveRun(ctx, runId);
  // Only what the run's loop asks for. A file looprig rendered is its own
  // writing and is left out when the tree is checked for changes, so what
  // may be rendered, and where to, is the loop's to say and not a caller's.
  const declared = ctx.loops
    .get(run.loop)
    ?.phases.some(phase => phase.artifacts.includes(name));
  if (declared !== true) {
    throw new LooprigError(
      `Loop "${run.loop}" does not render an artifact "${name}", so it is not rendered for run ${run.id}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'An artifact is rendered for a run whose loop lists it under a phase\'s "artifacts". Adding it there is a change to the loop, made between runs.',
      }
    );
  }
  const data = artifactData(ctx, run);
  const rendered = renderArtifact(ctx.root, template, data);
  const previous = ctx.store.db
    .select()
    .from(artifacts)
    .where(and(eq(artifacts.runId, run.id), eq(artifacts.name, name)))
    .orderBy(desc(artifacts.id))
    .limit(1)
    .get();
  const summary = {name, path: rendered.path, sha256: rendered.sha256};
  if (
    previous?.sha256 === rendered.sha256 &&
    previous.path === rendered.path &&
    fileMatches(ctx.root, rendered.path, rendered.sha256)
  ) {
    return {...summary, unchanged: true};
  }
  // File first, record second. If recording fails, an unrecorded file is
  // harmless; a record without its file would be a claim nothing backs.
  fs.mkdirSync(path.dirname(rendered.absolute), {recursive: true});
  fs.writeFileSync(rendered.absolute, rendered.content);
  ctx.store.write(tx => {
    const event = emit(
      ctx,
      tx,
      'artifact.rendered',
      {
        name,
        path: rendered.path,
        sha256: rendered.sha256,
        templateSha256: template.sha256,
        dataSha256: rendered.dataSha256,
        data,
      },
      run.id
    );
    tx.insert(artifacts)
      .values({
        runId: run.id,
        name,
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

/** Implements `Engine.verifyArtifacts`. */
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

/** @throws LooprigError `E_NOT_FOUND` listing the templates that exist. */
export function artifactTemplate(
  ctx: EngineContext,
  name: string
): ArtifactTemplate {
  const template = ctx.artifactTemplates.get(name);
  if (template === undefined) {
    const known = [...ctx.artifactTemplates.keys()].sort().join(', ');
    throw new LooprigError(`No artifact template "${name}".`, {
      code: 'E_NOT_FOUND',
      hint: known
        ? `Known artifacts: ${known}.`
        : 'No artifact templates are defined.',
    });
  }
  return template;
}

/** Renders the artifacts a phase declares, before its gates are judged. */
export function renderPhaseArtifacts(
  ctx: EngineContext,
  run: RunRow,
  phase: Phase
): void {
  for (const name of phase.artifacts) renderRunArtifact(ctx, name, run.id);
}

/**
 * The data an artifact is rendered from: everything recorded about a run.
 * Built only from the store, so the same records give the same data.
 */
export function artifactData(
  ctx: EngineContext,
  run: RunRow
): Record<string, unknown> {
  const {db} = ctx.store;
  const loop = ctx.loops.get(run.loop);
  const usable = loop?.hash === run.loopHash ? loop : undefined;
  const tip = ledgerTip(db);
  return {
    // Where the ledger stood when this was rendered. A report that carries
    // it, kept where the store's writers cannot reach, anchors the history:
    // `looprig ledger verify --expect-head` checks it is still there.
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
      gates: lastResults(ctx, run, phase).map(result => ({
        gate: result.gate,
        pass: result.pass,
        evaluated: result.evaluated,
        enforced: result.enforced,
        message: result.message.split('\n')[0] ?? '',
      })),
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
    evidence: db
      .select({
        id: evidence.id,
        phase: evidence.phase,
        kind: evidence.kind,
        summary: evidence.summary,
        source: evidence.source,
      })
      .from(evidence)
      .where(eq(evidence.runId, run.id))
      .orderBy(asc(evidence.id))
      .all(),
    outputs: outputsFor(ctx, run.id),
  };
}
