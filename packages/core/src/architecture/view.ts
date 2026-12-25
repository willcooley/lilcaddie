import {z} from 'zod';

import {counted} from '@lilcaddie/shared';

import type {AppProfile} from '../profile/profile.js';
import type {ControlStatus} from '../standards/record.js';
import {
  adviceFor,
  checksInDoubt,
  type Advice,
  type AdviceCheck,
} from './advice.js';
import {
  filesOf,
  hiddenFrom,
  hiddenUses,
  isInDoubt,
  levelOf,
  partWith,
  summaryOf,
  type Connection,
  type Doubt,
  type FeatureFiles,
  type Graph,
  type Level,
  type PartSummary,
} from './graph.js';
import {
  closestParts,
  formatPart,
  type PartKind,
  type PartRef,
} from './parts.js';
import type {BrokenRule} from './rule_output.js';
import {
  RULE_COMMANDS,
  type NamedTool,
  type PackRule,
  type RuleCommand,
  type RulesFiles,
} from './rules.js';
import {push} from './reach.js';
import {topicsOf, type TopicName} from './topics.js';

export const STATEMENT_BASES = ['measured', 'written'] as const;

export interface Statement {
  readonly basis: (typeof STATEMENT_BASES)[number];
  readonly text: string;
}

/** Text a person approved. */
export interface ApprovedNote {
  readonly text: string;
  readonly by: string | null;
  readonly approvedAt: string;
  /** Whether a file it describes has changed since it was written. */
  readonly outdated: boolean;
}

export interface WrittenNote extends ApprovedNote {
  readonly basis: 'written';
}

export const RULE_STATES = ['broken', 'met', 'not-checked'] as const;
export type RuleState = (typeof RULE_STATES)[number];

export const RULE_JUDGES = [...RULE_COMMANDS, 'rule-pack', 'agent'] as const;

export interface RulePlace {
  readonly file: string | null;
  readonly line: number | null;
}

export interface RuleView {
  readonly id: string;
  readonly title: string;
  readonly file: string;
  readonly line: number | null;
  readonly state: RuleState;
  readonly judgedBy: (typeof RULE_JUDGES)[number] | null;
  /** True where the output of the command `judgedBy` names the rule, at no place that could be read. */
  readonly named?: true | undefined;
  /** The tools its text names that were not seen among what the command `judgedBy` runs, so that it proves nothing of the rule. Absent where there are none. */
  readonly unseenTools?: readonly NamedTool[] | undefined;
  readonly outdated: boolean;
  readonly places: readonly RulePlace[];
  readonly restates: readonly string[];
  /** False where the last standards gate found that the rule does not apply. */
  readonly applies: boolean;
  /** What an agent wrote about the rule, where its reading is what is shown. */
  readonly reading: string | null;
}

export interface MarkedPart extends PartSummary {
  /** How many rules are broken in the files it holds, each id counted once. */
  readonly broken: number;
  /** How many of them only an agent's reading calls broken. */
  readonly brokenByReading: number;
}

interface Walkthrough {
  readonly steps: ReadonlyArray<{readonly part: string; readonly text: string}>;
  readonly outdated: boolean;
}

export interface ArchitectureView {
  readonly state: 'part';
  readonly application: string;
  readonly indexedAt: string | null;
  readonly part: MarkedPart;
  readonly path: Level['path'];
  readonly parts: readonly MarkedPart[];
  readonly outside: readonly MarkedPart[];
  readonly connections: readonly Connection[];
  readonly leftOut: number;
  /** What could hide that a file uses the part; whatever is not read could hide what the part uses too. */
  readonly doubt: Doubt;
  /** How many imports of the part's own files were not followed and could lead to a file outside it. */
  readonly outgoing: number;
  /** False where the application has no packages, so that folders stand in for them. */
  readonly packaged: boolean;
  readonly facts: readonly Statement[];
  readonly explanation: WrittenNote | null;
  readonly writeWith: string;
  readonly features: readonly MarkedPart[];
  readonly topics: ReadonlyArray<{
    readonly topic: TopicName;
    readonly statements: readonly Statement[];
  }>;
  readonly walkthrough: Walkthrough | null;
  readonly advice: readonly Advice[];
  readonly clear: readonly AdviceCheck[];
  /** The checks that something not followed, not read or not measured kept from being judged. */
  readonly notJudged: readonly AdviceCheck[];
  readonly rules: readonly RuleView[];
  readonly rulesFiles: RulesFiles;
  readonly checkedAt: string | null;
  /** True where the check at `checkedAt` had no command to run, so that it checked no rule. */
  readonly ranNoCommand?: boolean | undefined;
  readonly waiting: number;
}

export type ArchitectureAnswer =
  | ArchitectureView
  | {readonly state: 'unindexed'; readonly command: string}
  | {
      readonly state: 'missing';
      readonly asked: string;
      readonly closest: readonly string[];
    };

/** How long one command of a rule check may run. */
export const RULE_COMMAND_MINUTES = 10;

/** Why a command of a rule check proves no rule met, whatever its exit code; the first that holds is given. */
const COMMAND_PROBLEMS = ['not-run', 'timed-out', 'cut'] as const;
export type CommandProblem = (typeof COMMAND_PROBLEMS)[number];

export interface CheckedCommand {
  readonly kind: RuleCommand;
  readonly run: string;
  readonly code: number;
  readonly problem?: CommandProblem | undefined;
}

/** What a rule check found. */
export interface RuleCheck {
  readonly at: string;
  readonly commands: readonly CheckedCommand[];
  readonly broken: readonly BrokenRule[];
  /** The ids of the rules that only commands enforce, all of which passed. */
  readonly met: readonly string[];
}

/** Whether every command that a rule's text names ran to its end without an error, with its whole output read. */
export function commandsPassed(
  {enforcedBy}: Pick<PackRule, 'enforcedBy'>,
  commands: readonly CheckedCommand[]
): boolean {
  return (
    enforcedBy.length > 0 &&
    enforcedBy.every(kind =>
      commands.some(
        one => one.kind === kind && one.code === 0 && one.problem === undefined
      )
    )
  );
}

/** What a `rules.checked` event says, beside its time. */
export const checkedRulesSchema = z.object({
  commands: z.array(
    z.object({
      kind: z.enum(RULE_COMMANDS),
      run: z.string(),
      code: z.int(),
      problem: z.enum(COMMAND_PROBLEMS).optional(),
      /** Those of `named` that its own output names. */
      named: z.array(z.string()).optional(),
      /** The tools, in lower case, that rules name for it and that were not seen among what it runs. Absent where they were not looked for. */
      unseen: z.array(z.string()).optional(),
    })
  ),
  broken: z.array(
    z.object({
      rule: z.string(),
      file: z.string().nullable(),
      line: z.int().nullable(),
      by: z.enum(RULE_COMMANDS),
    })
  ),
  met: z.array(z.string()),
  /** The ids that the output of a command names at no place that could be read: neither broken nor met. */
  named: z.array(z.string()).optional(),
  /** The fingerprint of the indexed source, the rules files and the commands of the check. */
  source: z.string(),
});
export type CheckedRules = Readonly<z.infer<typeof checkedRulesSchema>>;

export const READING_VERDICTS = ['broken', 'met'] as const;

export interface ApprovedReading extends ApprovedNote {
  readonly verdict: (typeof READING_VERDICTS)[number];
  readonly file: string | null;
  readonly line: number | null;
}

/** The newest approved text on each subject. */
export interface ApprovedNotes {
  /** By the id of the part. */
  readonly explanations: ReadonlyMap<string, ApprovedNote>;
  readonly features: readonly FeatureFiles[];
  readonly walkthrough: Walkthrough | null;
  /** By the id of the rule. */
  readonly readings: ReadonlyMap<string, ApprovedReading>;
  /** How many subjects are not here, because only the newest are read. */
  readonly leftOut: number;
}

/** The rules of a project with those of its rule packs. */
export interface ProjectRules extends RulesFiles {
  readonly rules: readonly PackRule[];
  readonly packRules: readonly PackRule[];
}

export interface ViewInput {
  readonly graph: Graph;
  readonly part: PartRef;
  readonly application: string;
  readonly profile: AppProfile | null;
  readonly indexedAt: string | null;
  readonly notes: ApprovedNotes;
  readonly waiting: number;
  readonly rules: ProjectRules;
  readonly check:
    (CheckedRules & {readonly at: string; readonly outdated: boolean}) | null;
  /** What the last standards gate found for each control, by its id. */
  readonly judging: {
    readonly results: ReadonlyMap<string, ControlStatus>;
    readonly outdated: boolean;
  } | null;
  /** The length of each file that could be too long; `complete` is false where one could not be measured. */
  readonly lengths: {
    readonly lines: ReadonlyMap<string, number>;
    readonly complete: boolean;
  };
}

const PROPOSE_EXPLANATION = 'lilcaddie map propose explanation';
const TEXT_PLACEHOLDER = '--text "<what it is for>"';
const PLAIN_WORD = /^[\w@+=:./-]+$/;
/** Only what sh, PowerShell and cmd all leave as it is between double quotes. */
const PLAIN_IN_DOUBLE_QUOTES = /^[\p{L}\p{N} _@+=:./()[\],~#&;'-]+$/u;
const ID_PLACEHOLDER = '"<id of this part>"';

/** An id as one word of a command, or a placeholder where a shell could read it as anything but text. */
function commandWord(id: string): string {
  if (PLAIN_WORD.test(id)) return id;
  return PLAIN_IN_DOUBLE_QUOTES.test(id) ? `"${id}"` : ID_PLACEHOLDER;
}

/** The parts of an application whose names are closest to the one asked for. */
export function closestTo(
  asked: string,
  graph: Graph,
  features: readonly FeatureFiles[]
): readonly string[] {
  return closestParts(asked, [
    ...graph.held.keys(),
    ...[...graph.files.keys()].map(name => formatPart({kind: 'file', name})),
    ...features.map(({slug}) => formatPart({kind: 'feature', name: slug})),
  ]);
}

const UNJUDGED = {
  state: 'not-checked',
  judgedBy: null,
  outdated: false,
  places: [],
  applies: true,
  reading: null,
} as const satisfies Partial<RuleView>;

type Judged = Pick<
  RuleView,
  | 'state'
  | 'judgedBy'
  | 'named'
  | 'unseenTools'
  | 'outdated'
  | 'places'
  | 'applies'
  | 'reading'
>;

const CONTROL_STATES: Readonly<Record<ControlStatus, RuleState>> = {
  pass: 'met',
  fail: 'broken',
  unjudged: 'not-checked',
  'not-applicable': 'not-checked',
};

/** The last rule check, with what it says of each rule by the id of the rule. */
interface FoundByCheck extends Pick<CheckedRules, 'commands'> {
  readonly outdated: boolean;
  readonly broken: ReadonlyMap<string, CheckedRules['broken']>;
  readonly met: ReadonlySet<string>;
  readonly named: ReadonlySet<string>;
  /** The first command whose own output names the rule. */
  readonly namedBy: ReadonlyMap<string, RuleCommand>;
}

function foundByCheck({
  commands,
  outdated,
  broken,
  met,
  named = [],
}: NonNullable<ViewInput['check']>): FoundByCheck {
  const namedByCommand = new Map<string, RuleCommand>();
  for (const command of commands) {
    for (const id of command.named ?? []) {
      if (!namedByCommand.has(id)) namedByCommand.set(id, command.kind);
    }
  }
  const places = new Map<string, Array<CheckedRules['broken'][number]>>();
  for (const place of broken) push(places, place.rule, place);
  return {
    commands,
    outdated,
    broken: places,
    met: new Set(met),
    named: new Set(named),
    namedBy: namedByCommand,
  };
}

/** The command whose output names a rule at no place that could be read, or null where none does. */
function namedBy(
  {id, enforcedBy}: PackRule,
  check: FoundByCheck
): RuleCommand | null {
  if (!check.named.has(id)) return null;
  return (
    check.namedBy.get(id) ??
    check.commands.find(one => enforcedBy.includes(one.kind))?.kind ??
    null
  );
}

/** The tools a rule names that its commands were not seen to run, or null where the check did not look for them. */
function unseenToolsOf(
  {tools = []}: PackRule,
  {commands}: FoundByCheck
): readonly NamedTool[] | null {
  const unseen: NamedTool[] = [];
  for (const tool of tools) {
    const ran = commands.find(({kind}) => kind === tool.command);
    if (ran === undefined) continue;
    if (ran.unseen === undefined) return null;
    if (ran.unseen.includes(tool.name)) unseen.push(tool);
  }
  return unseen;
}

/** What the commands of the last rule check say about a rule, or null where they say nothing. */
function judgedByCommand(
  rule: PackRule,
  check: FoundByCheck | null
): Judged | null {
  if (check === null) return null;
  const {outdated} = check;
  const broken = check.broken.get(rule.id) ?? [];
  const [first] = broken;
  if (first !== undefined) {
    return {
      ...UNJUDGED,
      state: 'broken',
      judgedBy: first.by,
      outdated,
      places: broken.map(({file, line}) => ({file, line})),
    };
  }
  const naming = namedBy(rule, check);
  if (naming !== null) {
    return {...UNJUDGED, judgedBy: naming, named: true, outdated};
  }
  const unseenTools = unseenToolsOf(rule, check);
  if (unseenTools === null) return null;
  const [unseen] = unseenTools;
  if (unseen !== undefined) {
    return {...UNJUDGED, judgedBy: unseen.command, unseenTools, outdated};
  }
  // An id can stand in two files, and only one of the two rules may name a command.
  const [command] = rule.enforcedBy;
  if (command === undefined || !commandsPassed(rule, check.commands)) {
    return null;
  }
  const passed = {...UNJUDGED, judgedBy: command, outdated};
  if (rule.partly) return passed;
  return check.met.has(rule.id) ? {...passed, state: 'met'} : null;
}

function judgedByPack(
  rule: PackRule,
  judging: ViewInput['judging']
): Judged | null {
  const status = judging?.results.get(rule.id);
  if (judging === null || status === undefined) return null;
  return {
    ...UNJUDGED,
    state: CONTROL_STATES[status],
    judgedBy: 'rule-pack',
    outdated: judging.outdated,
    applies: status !== 'not-applicable',
  };
}

function judgedByAgent(reading: ApprovedReading | undefined): Judged | null {
  if (reading === undefined) return null;
  const {verdict, file, line, outdated, text} = reading;
  return {
    ...UNJUDGED,
    // An agent that found nothing broken has not checked the rule as a tool would.
    state: verdict === 'broken' ? 'broken' : 'not-checked',
    judgedBy: 'agent',
    outdated,
    places: file === null ? [] : [{file, line}],
    reading: text,
  };
}

function ruleViews(input: ViewInput): readonly RuleView[] {
  const {rules, packRules} = input.rules;
  const check = input.check === null ? null : foundByCheck(input.check);
  const viewOf = (rule: PackRule, byTool: Judged | null): RuleView => {
    const byAgent = judgedByAgent(input.notes.readings.get(rule.id));
    const [judged = UNJUDGED] = [
      byTool?.state === 'broken' ? byTool : null,
      byAgent?.state === 'broken' ? byAgent : null,
      byTool?.state === 'met' || byTool?.applies === false ? byTool : null,
      byAgent,
      byTool,
    ].filter(one => one !== null);
    const {id, title, file, line, restates} = rule;
    return {id, title, file, line, restates, ...judged};
  };
  return [
    ...rules.map(rule => viewOf(rule, judgedByCommand(rule, check))),
    ...packRules.map(rule => viewOf(rule, judgedByPack(rule, input.judging))),
  ];
}

interface RuleCounts {
  readonly total: number;
  /** Broken by what a command or a gate found. */
  readonly broken: number;
  /** Broken by an agent's reading only. */
  readonly read: number;
  readonly met: number;
}

/** How many rules are in each state. An id written more than once is one rule, in the first of these states that an entry of it is in. */
export function countRules(rules: readonly RuleView[]): RuleCounts {
  const counted = new Set<string>();
  const count = (holds: (rule: RuleView) => boolean): number => {
    const before = counted.size;
    for (const rule of rules) if (holds(rule)) counted.add(rule.id);
    return counted.size - before;
  };
  const broken = count(
    ({state, judgedBy}) => state === 'broken' && judgedBy !== 'agent'
  );
  const read = count(({state}) => state === 'broken');
  const met = count(({state}) => state === 'met');
  return {total: new Set(rules.map(({id}) => id)).size, broken, read, met};
}

export function brokenByReadings(count: number): string {
  return counted(
    count,
    "broken by an agent's reading",
    "broken by agents' readings"
  );
}

const UNITS: Readonly<Record<Exclude<PartKind, 'app'>, string>> = {
  package: 'package',
  module: 'module',
  file: 'file',
  feature: 'file',
};
/** What stands in for a package where the application has none. */
const FOLDER = 'folder';

const measured = (text: string): Statement => ({basis: 'measured', text});

function factsOf(
  part: PartSummary,
  {
    packaged,
    doubt,
    uses,
  }: {
    readonly packaged: boolean;
    readonly doubt: Doubt;
    readonly uses: Doubt;
  }
): readonly Statement[] {
  const holds: Statement = {
    // A person agreed which files carry a feature; nothing measured it.
    basis: part.kind === 'feature' ? 'written' : 'measured',
    text: `It holds ${counted(part.files, 'file')}.`,
  };
  if (part.kind === 'app') return [holds];
  const {dependsOn, dependedOnBy} = part;
  const unit = part.kind === 'package' && !packaged ? FOLDER : UNITS[part.kind];
  const facts = part.kind === 'file' ? [] : [holds];
  if (dependsOn > 0 || !isInDoubt(uses)) {
    facts.push(
      measured(`It was found to depend on ${counted(dependsOn, unit)}.`)
    );
  }
  if (dependedOnBy > 0) {
    const importers = counted(
      dependedOnBy,
      `${unit} here was`,
      `${unit}s here were`
    );
    facts.push(measured(`${importers} found to import it.`));
  } else if (!isInDoubt(doubt)) {
    facts.push(measured(`No ${unit} here was found to import it.`));
  }
  return facts;
}

const hadNoCommand = ({commands}: Pick<CheckedRules, 'commands'>): boolean =>
  commands.length === 0;

/** What is said of each topic: what was measured, then what agents read of the rules. */
function topicsShown(
  {graph, profile, check, judging}: ViewInput,
  rules: readonly RuleView[]
): ArchitectureView['topics'] {
  const counts = countRules(rules);
  const topics = topicsOf({
    graph,
    profile,
    rules: {
      ...counts,
      checked: (check !== null && !hadNoCommand(check)) || judging !== null,
    },
  });
  return topics.map(({topic, facts}) => ({
    topic,
    statements: [
      ...facts.map(measured),
      ...(topic === 'rules' && counts.read > 0
        ? [{basis: 'written', text: brokenByReadings(counts.read)} as const]
        : []),
    ],
  }));
}

/** What the map shows of one part, or null where there is no such part. */
export function architectureView(input: ViewInput): ArchitectureView | null {
  const {graph, part, notes, lengths} = input;
  const {features} = notes;
  const level = levelOf(graph, part, features);
  const files = filesOf(graph, part, features);
  if (level === null || files === null) return null;

  const isApp = part.kind === 'app';
  const id = formatPart(part);
  const inside = new Set(files);
  const rules = ruleViews(input);
  const broken = rules.filter(rule => rule.state === 'broken');
  const brokenIn = new Map<string, RuleView[]>();
  for (const rule of broken) {
    for (const file of new Set(rule.places.map(place => place.file))) {
      if (file === null) continue;
      const known = brokenIn.get(file) ?? [];
      brokenIn.set(file, known);
      known.push(rule);
    }
  }
  const mark = (summary: PartSummary): MarkedPart => {
    const held =
      brokenIn.size === 0
        ? null
        : filesOf(graph, partWith(summary.id), features);
    const found = countRules(
      (held ?? []).flatMap(file => brokenIn.get(file) ?? [])
    );
    return {
      ...summary,
      broken: found.total,
      brokenByReading: found.read,
    };
  };

  const packaged = graph.declared.size > 0;
  const doubt = hiddenFrom(graph, files);
  const uses = hiddenUses(graph, files);
  const explanation = notes.explanations.get(id);
  const found = adviceFor(graph, part, lengths.lines, features);
  return {
    state: 'part',
    application: input.application,
    indexedAt: input.indexedAt,
    part: mark(level.part),
    path: level.path,
    parts: level.parts.map(mark),
    outside: level.outside.map(mark),
    connections: level.connections,
    leftOut: level.leftOut,
    doubt,
    outgoing: uses.imports,
    packaged,
    facts: [
      ...factsOf(level.part, {packaged, doubt, uses}),
      ...(notes.leftOut === 0
        ? []
        : [
            measured(
              `${counted(notes.leftOut, 'approved text is', 'approved texts are')} left out: only the newest are shown.`
            ),
          ]),
    ],
    explanation:
      explanation === undefined ? null : {basis: 'written', ...explanation},
    writeWith: `${PROPOSE_EXPLANATION} ${commandWord(id)} ${TEXT_PLACEHOLDER}`,
    features: isApp
      ? features.map(({slug}) =>
          mark(summaryOf(graph, {kind: 'feature', name: slug}, true, features))
        )
      : [],
    topics: isApp ? topicsShown(input, rules) : [],
    walkthrough: notes.walkthrough,
    advice: found.advice,
    clear: found.clear.filter(
      check => check !== 'long-file' || lengths.complete
    ),
    notJudged: checksInDoubt(part, files, found, lengths.complete),
    rules: isApp
      ? rules
      : broken.flatMap(rule => {
          const places = rule.places.filter(
            ({file}) => file !== null && inside.has(file)
          );
          return places.length === 0 ? [] : [{...rule, places}];
        }),
    rulesFiles: {
      files: input.rules.files,
      lookedFor: input.rules.lookedFor,
      unread: input.rules.unread,
    },
    checkedAt: input.check?.at ?? null,
    ...(input.check !== null && hadNoCommand(input.check)
      ? {ranNoCommand: true}
      : {}),
    waiting: input.waiting,
  };
}
