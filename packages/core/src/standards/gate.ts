import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  assertNever,
  canonicalJson,
  errorChain,
  isInside,
  isLilCaddieError,
  truncate,
} from '@lilcaddie/shared';

import {compileTemplate} from '../artifact/template.js';
import {
  MAX_GATE_EVIDENCE_CHARS,
  NOT_JUDGED,
  type GateOf,
} from '../loop/definition.js';
import type {GateContext, GateOutcome} from '../loop/gates.js';
import {backstop} from './backstop.js';
import {
  approvedBinding,
  trialPasses,
  tryBinding,
  type BindingTrial,
} from './bindings.js';
import {
  judgeControl,
  runCases,
  CASES_DIR,
  type ControlVerdict,
} from './checks.js';
import {repositoryFiles} from './grep.js';
import {checkProjectPack, type HashedLibrary} from './library.js';
import {
  readBindings,
  readProfile,
  readProjectPacks,
  PACKS_DIR,
  PROFILE_FILE,
} from './project.js';
import {
  CAPABILITY_SUBJECT,
  type RecordedStandards,
  type Signoff,
  type StandardsAccess,
  type StandardsRecord,
} from './record.js';
import {manifestMarkdown, verdictLines} from './render.js';
import {
  approvedPacks,
  resolveObligations,
  type ApprovedPack,
  type Manifest,
} from './resolve.js';
import {readTags} from './spec.js';

type StandardsGate = GateOf<'standards'>;

/** The longest specification read. */
const MAX_SPEC_BYTES = 512 * 1024;
const MAX_MESSAGE_LINES = 60;
/** Room left in a judging's evidence for the basis the gate runner adds to it. */
const BASIS_ROOM_CHARS = 40;
/** What is looked through for untagged capabilities: some signs are code, and some are attributes of a page. */
const BACKSTOP_FILE_SETS = ['source', 'markup'] as const;
const MAX_UNREAD_NAMED = 5;

const LIBRARY_NOT_KEPT =
  'The rule-pack library this build ships could not be kept in the record.';

/** Where the resolved obligations are written for the builder, relative to the root. */
export function obligationsFile(runId: string | null): string {
  return `${CASES_DIR}/${runId ?? 'no-run'}/obligations.md`;
}

function fail(
  message: string,
  evidence: Readonly<Record<string, unknown>> = {}
): GateOutcome {
  return {pass: false, message, evidence};
}

/** Nothing the agent does in the phase would change the answer, so it is put to a person instead of being retried. */
function unjudged(message: string): GateOutcome {
  return {pass: false, evaluated: false, message};
}

function listed(lines: readonly string[]): string {
  const shown = lines.slice(0, MAX_MESSAGE_LINES).map(line => `- ${line}`);
  if (lines.length > MAX_MESSAGE_LINES)
    shown.push(`- … and ${lines.length - MAX_MESSAGE_LINES} more`);
  return shown.join('\n');
}

/** Judges a standards gate. Every way it cannot be sure is a failure that says what to do: it fails closed. */
export async function standardsGate(
  ctx: GateContext,
  gate: StandardsGate
): Promise<GateOutcome> {
  const access = ctx.standards?.();
  if (access === undefined) {
    return unjudged(
      'A standards gate is judged against lilcaddie’s record, and there is none behind this judging. Judge it in a run.'
    );
  }
  try {
    switch (gate.stage) {
      case 'resolve':
      case 'enforce':
        return await obligationsStage(ctx, gate, access);
      case 'bindings':
        return await bindingsStage(ctx, access);
      case 'approved':
        return await approvedStage(ctx, access);
      default:
        return assertNever(gate.stage, 'standards stage');
    }
  } catch (error) {
    if (isLilCaddieError(error, 'E_UNTRUSTED')) throw error;
    return unjudged(
      `The standards gate could not be judged: ${errorChain(error)}`
    );
  }
}

function readSpecTags(
  ctx: GateContext,
  gate: StandardsGate,
  runId: string | null
):
  | {
      readonly ok: true;
      readonly path: string;
      readonly capabilities: readonly string[];
      readonly patterns: readonly string[];
    }
  | {readonly ok: false; readonly problem: string} {
  if (gate.spec === undefined) {
    return {
      ok: false,
      problem: `The standards gate at "${gate.stage}" names no specification. Give it a \`spec\` path in the loop file.`,
    };
  }
  const relative = compileTemplate(
    gate.spec,
    'standards spec path'
  )({run: {id: runId}, outputs: ctx.outputs()}).trim();
  const absolute = path.resolve(ctx.root, relative);
  if (relative === '' || !isInside(ctx.root, absolute)) {
    return {
      ok: false,
      problem: `The specification path "${relative}" is not inside the repository.`,
    };
  }
  let text: string;
  try {
    if (fs.statSync(absolute).size > MAX_SPEC_BYTES) {
      return {
        ok: false,
        problem: `${relative} is larger than ${MAX_SPEC_BYTES} bytes.`,
      };
    }
    text = fs.readFileSync(absolute, 'utf8');
  } catch (error) {
    return {
      ok: false,
      problem: `The specification ${relative} could not be read: ${errorChain(error)}. Write it first; its "## Capabilities" section says which rule packs apply.`,
    };
  }
  const tags = readTags(text);
  if (!tags.ok) return {ok: false, problem: `${relative}: ${tags.problem}`};
  return {ok: true, path: relative, ...tags.tags};
}

function pinnedLibrary(
  access: StandardsAccess,
  recorded: readonly RecordedStandards[]
): HashedLibrary | string {
  const first = recorded.find(
    one => one.record.stage === 'resolve' || one.record.stage === 'enforce'
  );
  if (first === undefined) {
    return access.library() ?? LIBRARY_NOT_KEPT;
  }
  const kept = access.library(first.record.library.hash);
  return (
    kept ??
    `This run was resolved with the library ${first.record.library.version} (${first.record.library.hash.slice(0, 12)}), and no copy of it is kept. The record has lost it: say so and end your turn; a person decides whether to start the run again.`
  );
}

/** The controls earlier judgings of this run fixed, which a later one may not drop on its own. */
function baselineOf(
  recorded: readonly RecordedStandards[]
): ReadonlySet<string> {
  return new Set(
    recorded.flatMap(one =>
      one.record.stage === 'resolve' || one.record.stage === 'enforce'
        ? one.record.controls
        : []
    )
  );
}

function droppedWithoutSignoff(
  baseline: ReadonlySet<string>,
  manifest: Manifest,
  signoffs: readonly Signoff[],
  runId: string | null
): readonly string[] {
  const owed = new Set(manifest.obligations.map(one => one.control.id));
  const setAside = new Set(manifest.notApplicable.map(one => one.control));
  return [...baseline]
    .filter(id => !owed.has(id) && !setAside.has(id))
    .filter(
      id =>
        !signoffs.some(
          one =>
            one.kind === 'drop' && one.subject === id && one.runId === runId
        )
    )
    .sort();
}

/**
 * Why a missing profile is not a project that never took rule packs up: a person approved one, or this run resolved
 * obligations under one. Null when it is.
 */
function profileRemoved(
  signoffs: readonly Signoff[],
  recorded: readonly RecordedStandards[],
  requireSetup: boolean
): string | null {
  const approved = signoffs.some(
    one => one.kind === 'approve' && one.subject === PROFILE_FILE
  );
  // With requireSetup off, a judging without a profile records nothing, so a record means there was one.
  const resolvedUnderOne =
    !requireSetup &&
    recorded.some(
      one => one.record.stage === 'resolve' || one.record.stage === 'enforce'
    );
  if (!approved && !resolvedUnderOne) return null;
  return `${PROFILE_FILE} is gone, and ${approved ? 'a person set it up' : 'this run fixed its obligations under it'}. Removing it does not take the project out of rule packs: put it back as it was. Only a person changes it, and approves it again with \`lilcaddie standards approve ${PROFILE_FILE}\`.`;
}

/** Why the profile cannot be judged by as it stands: no person approved this text of it. Null when one did. */
function profileUnapproved(
  hash: string,
  signoffs: readonly Signoff[]
): string | null {
  const approved = signoffs.some(
    one =>
      one.kind === 'approve' &&
      one.subject === PROFILE_FILE &&
      one.hash === hash
  );
  return approved
    ? null
    : `${PROFILE_FILE} is not the profile a person approved: it sets the level the project is held to and the signals patterns go by, so it counts only as a person approved it. If it was changed on purpose, a person reads it and runs \`lilcaddie standards approve ${PROFILE_FILE}\` in their own terminal; otherwise put it back. Do not edit it to get past a gate.`;
}

/** The packs a person approved whose files are gone: removing a file is not how its rules stop counting. */
function packsRemoved(
  root: string,
  signoffs: readonly Signoff[]
): readonly string[] {
  const approvals = new Map<string, string[]>();
  for (const one of signoffs) {
    if (
      one.kind !== 'approve' ||
      path.posix.dirname(one.subject) !== PACKS_DIR ||
      fs.existsSync(path.join(root, one.subject))
    ) {
      continue;
    }
    approvals.set(one.subject, [...(approvals.get(one.subject) ?? []), one.id]);
  }
  return [...approvals].map(
    ([file, ids]) =>
      `${file} is gone, and a person approved its rules. Put it back as it was. If the project is to stop being held to them, a person takes the approval back in their own terminal: ${ids.map(id => `\`lilcaddie standards revoke ${id}\``).join(', ')}.`
  );
}

/** A control id that two approved project packs both define: only one definition could be checked. */
function sharedControlIds(packs: readonly ApprovedPack[]): readonly string[] {
  const where = new Map<string, string[]>();
  for (const one of packs) {
    for (const control of one.pack.controls) {
      const paths = where.get(control.id) ?? [];
      paths.push(one.path);
      where.set(control.id, paths);
    }
  }
  return [...where]
    .filter(([, paths]) => paths.length > 1)
    .map(
      ([id, paths]) =>
        `The control ${id} is defined in ${paths.join(' and ')}. A control's id names one rule: give each its own id.`
    )
    .sort();
}

async function obligationsStage(
  ctx: GateContext,
  gate: StandardsGate,
  access: StandardsAccess
): Promise<GateOutcome> {
  const profile = readProfile(ctx.root);
  const recorded = access.recorded();
  const signoffs = access.signoffs();
  if (!profile.found) {
    const removed = profileRemoved(signoffs, recorded, gate.requireSetup);
    if (removed !== null) return fail(removed);
    if (!gate.requireSetup) {
      return {
        pass: true,
        message: `This project has not taken up rule packs: there is no ${PROFILE_FILE}. Nothing is checked against published standards. \`lilcaddie standards init\` sets them up.`,
        evidence: {setUp: false, basis: NOT_JUDGED},
      };
    }
  }
  if (profile.found) {
    if (!profile.document.ok) return fail(profile.document.problem);
    const unapproved = profileUnapproved(profile.document.hash, signoffs);
    if (unapproved !== null) return fail(unapproved);
  }
  if (
    gate.stage === 'enforce' &&
    access.runId !== null &&
    !recorded.some(one => one.record.stage === 'resolve')
  ) {
    return fail(
      'No obligations were fixed for this run: the resolve stage of the standards gate has not passed. Go back to the phase that resolves them, or start the run again.'
    );
  }
  const library = pinnedLibrary(access, recorded);
  if (typeof library === 'string') return unjudged(library);
  const spec = readSpecTags(ctx, gate, access.runId);
  if (!spec.ok) return fail(spec.problem);

  const packs = approvedPacks(readProjectPacks(ctx.root), signoffs);
  const problems = [...packs.waiting, ...packsRemoved(ctx.root, signoffs)];
  for (const one of packs.approved)
    problems.push(...checkProjectPack(library.library, one.pack, one.path));
  problems.push(...sharedControlIds(packs.approved));
  const resolved = resolveObligations({
    library,
    tags: {capabilities: spec.capabilities, patterns: spec.patterns},
    profile:
      profile.found && profile.document.ok ? profile.document.value : null,
    packs: packs.approved,
    signoffs,
    runId: access.runId,
  });
  problems.push(...resolved.problems);
  const {manifest} = resolved;

  const cleared = signoffs
    .filter(
      one =>
        one.kind === 'not-applicable' &&
        one.subject.startsWith(CAPABILITY_SUBJECT) &&
        (one.runId === null || one.runId === access.runId)
    )
    .map(one => one.subject.slice(CAPABILITY_SUBJECT.length));
  const scan = backstop({
    capabilities: [
      ...library.library.capabilities,
      ...packs.approved.flatMap(one => one.pack.capabilities),
    ],
    tagged: new Set([...manifest.capabilities, ...cleared]),
    files: repositoryFiles(ctx.root),
    sets: BACKSTOP_FILE_SETS.flatMap(
      name => library.library.fileSets[name] ?? []
    ),
    changed: ctx.runChanges(),
  });
  if (scan.tooMany) {
    problems.push(
      'There are too many source files to look through for untagged capabilities. Judge it in a run, where only the run’s changes are read.'
    );
  }
  if (scan.unread.length > 0) {
    problems.push(
      `These files are too large or could not be read, so nothing shows whether they hold a capability ${spec.path} does not tag: ${scan.unread.slice(0, MAX_UNREAD_NAMED).join(', ')}${scan.unread.length > MAX_UNREAD_NAMED ? ` and ${scan.unread.length - MAX_UNREAD_NAMED} more` : ''}. Split them, or have git ignore them if they are generated. If they hold none, a person records so for each capability not tagged with \`lilcaddie standards not-applicable capability:<tag> --reason "<why>"\`.`
    );
  }
  for (const one of scan.untagged) {
    problems.push(
      `The code shows "${one.capability}" and ${spec.path} does not tag it (${one.seen.join('; ')}). Add "- ${one.capability}" under its Capabilities section, so the rules for it apply. If the code does not in fact have it, a person records so with \`lilcaddie standards not-applicable ${CAPABILITY_SUBJECT}${one.capability} --reason "<why>"\`.`
    );
  }
  const baseline = baselineOf(recorded);
  for (const id of droppedWithoutSignoff(
    baseline,
    manifest,
    signoffs,
    access.runId
  )) {
    problems.push(
      `${id} was an obligation of this run and no longer is. An obligation is dropped only by a person: \`lilcaddie standards drop ${id} --run ${access.runId ?? '<run>'} --reason "<why>"\`. Otherwise put back the tag that brought it in.`
    );
  }
  const owed = manifest.obligations.map(one => one.control.id);
  const changes = {
    added: owed.filter(id => baseline.size > 0 && !baseline.has(id)),
    removed: [...baseline].filter(id => !owed.includes(id)).sort(),
  };

  const file = obligationsFile(access.runId);
  try {
    fs.mkdirSync(path.dirname(path.join(ctx.root, file)), {recursive: true});
    fs.writeFileSync(
      path.join(ctx.root, file),
      manifestMarkdown(manifest, problems)
    );
    ctx.wrote(file);
  } catch (error) {
    problems.push(
      `The obligations could not be written to ${file}: ${errorChain(error)}`
    );
  }

  const summary = `${owed.length} obligation(s) at ASVS level ${manifest.level}, from ${manifest.packs.map(one => one.id).join(', ') || 'no pack'}; manifest ${manifest.hash.slice(0, 12)}, library ${manifest.library.version}. Written to ${file}.`;
  if (gate.stage === 'resolve') {
    const record: StandardsRecord = {
      stage: 'resolve',
      manifest: manifest.hash,
      library: manifest.library,
      level: manifest.level,
      controls: owed,
    };
    return outcome(problems.length === 0, problems, summary, record, {
      changes,
      spec: spec.path,
      notApplicable: manifest.notApplicable.map(one => one.control),
    });
  }

  const verdicts = await enforce(ctx, library, manifest, signoffs);
  const failing = verdicts.filter(one => one.status !== 'pass');
  const record: StandardsRecord = {
    stage: 'enforce',
    manifest: manifest.hash,
    library: manifest.library,
    level: manifest.level,
    controls: owed,
    results: [
      ...verdicts.map(one => ({control: one.control, status: one.status})),
      ...manifest.notApplicable.map(one => ({
        control: one.control,
        status: 'not-applicable' as const,
      })),
    ],
  };
  const lines = verdictLines(verdicts);
  const all = [
    ...problems,
    ...(failing.length === 0
      ? []
      : [
          `${failing.length} of ${verdicts.length} obligation(s) do not pass. A rule not judged fails as well: give it what it needs (a binding a person approved, the adapter, the running service), or have a person set it aside.`,
        ]),
  ];
  return outcome(
    all.length === 0,
    all,
    `${summary}\n${lines.slice(0, MAX_MESSAGE_LINES).join('\n')}`,
    record,
    {changes, spec: spec.path}
  );
}

function outcome(
  pass: boolean,
  problems: readonly string[],
  summary: string,
  record: StandardsRecord,
  more: Readonly<Record<string, unknown>>
): GateOutcome {
  const evidence = fitted(record, more);
  if (evidence === null) {
    return fail(
      `The obligations are too many to record (${record.controls.length} controls). Split the feature, so that each run owes fewer.`
    );
  }
  return {
    pass,
    message: pass
      ? summary
      : `${listed(problems)}\n${truncate(summary, 8_000)}`,
    evidence,
  };
}

/**
 * The evidence of a judging, small enough that its row keeps it whole: a later judging reads the record back from it,
 * and evidence that is cut is no longer JSON. Lists other than the record give way to their counts first; null when
 * the record alone does not fit.
 */
export function fitted(
  record: StandardsRecord,
  more: Readonly<Record<string, unknown>>
): Readonly<Record<string, unknown>> | null {
  const room = MAX_GATE_EVIDENCE_CHARS - BASIS_ROOM_CHARS;
  const whole = {standards: record, ...more};
  if (canonicalJson(whole).length <= room) return whole;
  const counted = Object.fromEntries(
    Object.entries(more).map(([key, value]) => [key, countsOf(value)])
  );
  const short = {standards: record, ...counted};
  return canonicalJson(short).length <= room ? short : null;
}

/** A list as its length, and an object's lists as theirs; anything else as it is. */
function countsOf(value: unknown): unknown {
  if (Array.isArray(value)) return {count: value.length};
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        Array.isArray(inner) ? {count: inner.length} : inner,
      ])
    );
  }
  return value;
}

async function enforce(
  ctx: GateContext,
  library: HashedLibrary,
  manifest: Manifest,
  signoffs: readonly Signoff[]
): Promise<readonly ControlVerdict[]> {
  const chosen = approvedBinding(readBindings(ctx.root), signoffs);
  const runtime = {
    root: ctx.root,
    files: repositoryFiles(ctx.root),
    fileSets: library.library.fileSets,
    binding: chosen.binding,
    noBinding: chosen.binding === null ? chosen.why : '',
    exec: ctx.exec.bind(ctx),
    wrote: ctx.wrote.bind(ctx),
  };
  const controls = manifest.obligations.map(one => one.control);
  const answers = await runCases(controls, runtime);
  const verdicts: ControlVerdict[] = [];
  for (const control of controls)
    verdicts.push(await judgeControl(control, runtime, answers));
  return verdicts;
}

function trialLines(trial: BindingTrial): string[] {
  return [
    ...trial.problems,
    ...trial.concepts.map(one =>
      one.problems.length > 0
        ? `${trial.framework} ${one.concept}: ${one.problems.join(' ')}`
        : one.untried
          ? `${trial.framework} ${one.concept}: a command check, tried on its samples once a person approves the binding`
          : `${trial.framework} ${one.concept}: tells its good samples from its bad ones`
    ),
  ];
}

async function bindingsStage(
  ctx: GateContext,
  access: StandardsAccess
): Promise<GateOutcome> {
  const library = access.library();
  if (library === null) return unjudged(LIBRARY_NOT_KEPT);
  const documents = readBindings(ctx.root);
  if (documents.length === 0) {
    return fail(
      'There is no binding in .lilcaddie/standards/bindings. Write one for the project’s framework: `lilcaddie standards concepts` lists what it maps.'
    );
  }
  const lines: string[] = [];
  let pass = true;
  for (const document of documents) {
    if (!document.ok) {
      pass = false;
      lines.push(document.problem);
      continue;
    }
    const trial = await tryBinding(library.library, document.value, {});
    if (!trialPasses(trial, true)) pass = false;
    lines.push(...trialLines(trial).map(line => `${document.path}: ${line}`));
  }
  return {
    pass,
    message: listed(lines),
    evidence: {
      bindings: documents.map(one =>
        one.ok ? {path: one.path, hash: one.hash} : {path: one.path}
      ),
    },
  };
}

async function approvedStage(
  ctx: GateContext,
  access: StandardsAccess
): Promise<GateOutcome> {
  const library = access.library();
  if (library === null) return unjudged(LIBRARY_NOT_KEPT);
  const chosen = approvedBinding(readBindings(ctx.root), access.signoffs());
  if (chosen.binding === null)
    return fail(`No binding counts yet: ${chosen.why}`);
  const trial = await tryBinding(library.library, chosen.binding, {
    runtime: {root: ctx.root, exec: ctx.exec.bind(ctx)},
  });
  const pass = trialPasses(trial, false);
  return {
    pass,
    message: `${chosen.path} is approved (${chosen.hash.slice(0, 12)}).\n${listed(trialLines(trial))}`,
    evidence: {binding: {path: chosen.path, hash: chosen.hash}},
  };
}
