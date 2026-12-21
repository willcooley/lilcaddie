import {canonicalJson, sha256} from '@lilcaddie/shared';

import {citationsOf, describeSignals, type HashedLibrary} from './library.js';
import type {ReadDocument} from './project.js';
import type {Signoff} from './record.js';
import type {
  Condition,
  Control,
  CrosswalkRow,
  Pattern,
  Profile,
  ProjectPack,
  SecurityLevel,
  SignalCondition,
  Signals,
} from './schema.js';
import type {Tags} from './spec.js';

/** The level every project is held to unless a person lowers it: a VPN is not a wall. */
export const DEFAULT_SECURITY_LEVEL: SecurityLevel = 2;
/** The level for a regulated project, or one holding money, health or identity data. */
export const SENSITIVE_SECURITY_LEVEL: SecurityLevel = 3;

/** One thing a feature owes: a control, the packs and patterns that asked for it, and where its rule comes from. */
export interface Obligation {
  readonly control: Control;
  /** The packs (`auth-passwords`) and patterns (`pattern:api-gateway`) that asked for it. */
  readonly from: readonly string[];
  /** The library, or the path of the project's pack. */
  readonly source: string;
  readonly citations: readonly CrosswalkRow[];
}

export interface SetAside {
  readonly control: string;
  readonly signoff: string;
  readonly reason: string;
}

export interface Manifest {
  readonly hash: string;
  readonly library: {readonly version: string; readonly hash: string};
  readonly level: SecurityLevel;
  /** Why the level is what it is, in words. */
  readonly levelBasis: string;
  readonly capabilities: readonly string[];
  readonly patterns: readonly string[];
  readonly packs: ReadonlyArray<{
    readonly id: string;
    readonly kind: string;
    readonly source: string;
  }>;
  readonly obligations: readonly Obligation[];
  /** Controls a person marked not applicable, with their reason: listed, never silently gone. */
  readonly notApplicable: readonly SetAside[];
}

/** A project pack a person approved, as it stands. */
export interface ApprovedPack {
  readonly path: string;
  readonly hash: string;
  readonly pack: ProjectPack;
}

export interface ResolveInput {
  readonly library: HashedLibrary;
  readonly tags: Tags;
  readonly profile: Profile | null;
  readonly packs: readonly ApprovedPack[];
  readonly signoffs: readonly Signoff[];
  readonly runId: string | null;
}

export interface Resolved {
  readonly manifest: Manifest;
  /** Why the obligations cannot be fixed as they stand: each one fails the gate. */
  readonly problems: readonly string[];
}

function holds(
  condition: Condition | undefined,
  tags: ReadonlySet<string>
): boolean {
  if (condition === undefined) return true;
  const all = condition.all ?? [];
  const any = condition.any;
  return (
    all.every(tag => tags.has(tag)) &&
    (any === undefined || any.some(tag => tags.has(tag)))
  );
}

function inRange(
  value: number | undefined,
  range:
    | {readonly min?: number | undefined; readonly max?: number | undefined}
    | undefined
): boolean {
  if (range === undefined) return true;
  if (value === undefined) return false;
  return (
    (range.min === undefined || value >= range.min) &&
    (range.max === undefined || value <= range.max)
  );
}

/** Whether the project's signals bear a pattern out. A signal the profile does not give does not hold. */
export function signalsHold(
  condition: SignalCondition,
  signals: Signals | undefined
): boolean {
  const known = signals ?? {};
  return (
    inRange(known.services, condition.services) &&
    inRange(known.teamSize, condition.teamSize) &&
    (condition.frontend === undefined ||
      known.frontend === condition.frontend) &&
    (condition.cli === undefined || known.cli === condition.cli) &&
    (condition.scale === undefined ||
      (known.scale !== undefined && condition.scale.includes(known.scale)))
  );
}

/** The level a project is held to, and why: high by default, lowered only on a person's record. */
export function securityLevelOf(
  profile: Profile | null,
  signoffs: readonly Signoff[]
): {
  readonly level: SecurityLevel;
  readonly basis: string;
  readonly problem: string | null;
} {
  if (profile === null) {
    return {
      level: DEFAULT_SECURITY_LEVEL,
      basis: `ASVS level ${DEFAULT_SECURITY_LEVEL}, the default: the project has no profile`,
      problem: null,
    };
  }
  const sensitive =
    profile.profile === 'regulated' || profile.sensitive.length > 0;
  const floor = sensitive ? SENSITIVE_SECURITY_LEVEL : DEFAULT_SECURITY_LEVEL;
  const why = sensitive
    ? profile.profile === 'regulated'
      ? 'the project is regulated'
      : `the project holds ${profile.sensitive.join(', ')} data`
    : 'the default for every project';
  const asked = profile.securityLevel;
  if (asked === undefined || asked === floor) {
    return {level: floor, basis: `ASVS level ${floor}: ${why}`, problem: null};
  }
  if (asked > floor) {
    return {
      level: asked,
      basis: `ASVS level ${asked}: raised in the profile`,
      problem: null,
    };
  }
  const lowered = signoffs.find(
    one => one.kind === 'lower-level' && one.subject === String(asked)
  );
  if (lowered !== undefined) {
    return {
      level: asked,
      basis: `ASVS level ${asked}: lowered by ${lowered.by} (${lowered.id}): ${lowered.reason}`,
      problem: null,
    };
  }
  return {
    level: floor,
    basis: `ASVS level ${floor}: ${why}`,
    problem: `The profile asks for ASVS level ${asked}, below the ${floor} that ${why} calls for, and no person has recorded lowering it. It is held at ${floor}. Lowering it is a person's decision: they run \`lilcaddie standards lower --level ${asked} --reason "<why>"\` in their own terminal. Do not edit the profile to get past this.`,
  };
}

function patternsFor(
  patterns: readonly Pattern[],
  tagged: readonly string[],
  signals: Signals | undefined
): {
  readonly included: readonly Pattern[];
  readonly problems: readonly string[];
} {
  const byId = new Map(patterns.map(one => [one.id, one]));
  const problems: string[] = [];
  const included = new Map<string, Pattern>();
  const queue: Pattern[] = [];
  for (const id of tagged) {
    const pattern = byId.get(id);
    if (pattern === undefined) {
      problems.push(
        `The specification tags the pattern "${id}", which the library does not have. Known patterns: ${[...byId.keys()].sort().join(', ')}.`
      );
      continue;
    }
    if (!signalsHold(pattern.appliesWhen, signals)) {
      problems.push(
        `The specification tags the pattern "${id}", which applies with ${describeSignals(pattern.appliesWhen)}, and the project's profile does not say so. That would be building more than the project needs: remove the tag, or, if the project has grown, a person updates the signals in .lilcaddie/standards/profile.json.`
      );
      continue;
    }
    queue.push(pattern);
  }
  for (const pattern of patterns) {
    if (pattern.auto && signalsHold(pattern.appliesWhen, signals))
      queue.push(pattern);
  }
  while (queue.length > 0) {
    const pattern = queue.shift();
    if (pattern === undefined || included.has(pattern.id)) continue;
    included.set(pattern.id, pattern);
    for (const next of pattern.leadsTo) {
      const linked = byId.get(next);
      if (
        linked !== undefined &&
        !included.has(next) &&
        signalsHold(linked.appliesWhen, signals)
      ) {
        queue.push(linked);
      }
    }
  }
  return {included: [...included.values()], problems};
}

/**
 * Turns a specification's tags, the profile, the library and the approved project packs into what the feature owes.
 * Plain code, no model: the same input gives the same obligations and the same hash.
 */
export function resolveObligations(input: ResolveInput): Resolved {
  const {library} = input.library;
  const problems: string[] = [];
  const projectCapabilities = input.packs.flatMap(one => one.pack.capabilities);
  const known = new Set([
    ...library.capabilities.map(one => one.id),
    ...projectCapabilities.map(one => one.id),
  ]);
  for (const tag of input.tags.capabilities) {
    if (!known.has(tag)) {
      problems.push(
        `The specification tags "${tag}", which is not a capability. Known capabilities: ${[...known].sort().join(', ')}.`
      );
    }
  }
  const tags = new Set(input.tags.capabilities);
  const level = securityLevelOf(input.profile, input.signoffs);
  if (level.problem !== null) problems.push(level.problem);

  const obligations = new Map<
    string,
    {
      control: Control;
      from: string[];
      source: string;
      citations: readonly CrosswalkRow[];
    }
  >();
  const owe = (
    control: Control,
    from: string,
    source: string,
    rows: readonly CrosswalkRow[]
  ): void => {
    if (control.domain === 'security' && (control.level ?? 1) > level.level)
      return;
    if (!holds(control.when, tags)) return;
    const already = obligations.get(control.id);
    if (already !== undefined) {
      if (!already.from.includes(from)) already.from.push(from);
      return;
    }
    obligations.set(control.id, {
      control,
      from: [from],
      source,
      citations: citationsOf(rows, control.id),
    });
  };

  const controls = new Map(library.controls.map(one => [one.id, one]));
  const packs: Array<{id: string; kind: string; source: string}> = [];
  for (const pack of library.packs) {
    if (!holds(pack.when, tags)) continue;
    packs.push({id: pack.id, kind: pack.kind, source: 'library'});
    for (const id of pack.controls) {
      const control = controls.get(id);
      if (control !== undefined)
        owe(control, pack.id, 'library', library.crosswalk);
    }
  }
  const {included, problems: patternProblems} = patternsFor(
    library.patterns,
    input.tags.patterns,
    input.profile?.signals
  );
  problems.push(...patternProblems);
  for (const pattern of included) {
    packs.push({
      id: `pattern:${pattern.id}`,
      kind: 'architecture',
      source: 'library',
    });
    for (const id of pattern.requires) {
      const control = controls.get(id);
      if (control !== undefined)
        owe(control, `pattern:${pattern.id}`, 'library', library.crosswalk);
    }
  }
  for (const approved of input.packs) {
    if (!holds(approved.pack.when, tags)) continue;
    packs.push({
      id: approved.pack.id,
      kind: approved.pack.kind,
      source: approved.path,
    });
    for (const control of approved.pack.controls) {
      owe(control, approved.pack.id, approved.path, approved.pack.crosswalk);
    }
  }

  const notApplicable: SetAside[] = [];
  for (const id of [...obligations.keys()]) {
    const signoff = input.signoffs.find(
      one =>
        one.kind === 'not-applicable' &&
        one.subject === id &&
        (one.runId === null || one.runId === input.runId)
    );
    if (signoff !== undefined) {
      obligations.delete(id);
      notApplicable.push({
        control: id,
        signoff: signoff.id,
        reason: signoff.reason,
      });
    }
  }

  const owed = [...obligations.values()].sort((a, b) =>
    a.control.id.localeCompare(b.control.id)
  );
  const capabilities = [...tags].sort();
  const patterns = included.map(one => one.id).sort();
  const hash = sha256(
    canonicalJson({
      library: input.library.hash,
      level: level.level,
      capabilities,
      patterns,
      packs: packs.map(one => [one.id, one.source]),
      projectPacks: input.packs.map(one => [one.path, one.hash]),
      controls: owed.map(one => one.control.id),
      notApplicable: notApplicable.map(one => one.control).sort(),
    })
  );
  return {
    manifest: {
      hash,
      library: {version: library.version, hash: input.library.hash},
      level: level.level,
      levelBasis: level.basis,
      capabilities,
      patterns,
      packs,
      obligations: owed,
      notApplicable: notApplicable.sort((a, b) =>
        a.control.localeCompare(b.control)
      ),
    },
    problems,
  };
}

/** The project packs that count: those whose file a person approved exactly as it now stands. */
export function approvedPacks(
  documents: ReadonlyArray<ReadDocument<ProjectPack>>,
  signoffs: readonly Signoff[]
): {
  readonly approved: readonly ApprovedPack[];
  readonly waiting: readonly string[];
} {
  const approved: ApprovedPack[] = [];
  const waiting: string[] = [];
  for (const document of documents) {
    if (!document.ok) {
      waiting.push(document.problem);
      continue;
    }
    const signed = signoffs.some(
      one =>
        one.kind === 'approve' &&
        one.subject === document.path &&
        one.hash === document.hash
    );
    if (signed) {
      approved.push({
        path: document.path,
        hash: document.hash,
        pack: document.value,
      });
    } else {
      waiting.push(
        `${document.path} has not been approved as it now stands, so its rules do not count yet. A person reads it and runs \`lilcaddie standards approve ${document.path}\` in their own terminal.`
      );
    }
  }
  return {approved, waiting};
}
