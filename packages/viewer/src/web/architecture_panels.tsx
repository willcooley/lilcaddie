import {
  foundNothing,
  notJudged,
  toolsNotSeen,
} from '@lilcaddie/shared/check_words';
import {Badge, Details, Notice, Section, ToneBadge, cx} from '@lilcaddie/ui';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import type {ArchitectureView} from '../api.js';
import {cardHolding, type LevelPart} from './architecture_diagram.js';
import {fullTime} from './format.js';
import {CommandLine} from './kit.js';
import {APPLICATION_PART, formatRoute} from './route.js';
import {count} from './story.js';

type Statement = ArchitectureView['facts'][number];
type Topic = ArchitectureView['topics'][number];
type Rule = ArchitectureView['rules'][number];
type RuleState = Rule['state'];
type Place = Rule['places'][number];
type NameOf = (part: string) => string;

const CHECK_COMMAND = 'lilcaddie map check';
const RULES_ARE_READ_FROM =
  'Read from headings and bold words that begin with an id, and from list items that require something.';
const ADVICE_SHOWN = 5;
const PLACES_SHOWN = 5;
const LINK =
  'font-semibold [overflow-wrap:anywhere] text-accent-strong underline-offset-3 hover:underline';

const TOPIC_WORDS: Readonly<Record<Topic['topic'], string>> = {
  'entry-points': 'Entry points',
  layers: 'Layers',
  'most-depended-on': 'Most depended-on parts',
  'stored-data': 'Stored data',
  'outside-services': 'Outside services',
  'trust-boundaries': 'Trust boundaries',
  tests: 'Tests',
  rules: 'Rules',
};

export function PartLink({
  part,
  children,
}: {
  readonly part: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <a href={formatRoute({page: 'architecture', part})} className={LINK}>
      {children}
    </a>
  );
}

/** Says whether what stands beside it was worked out from the source, or stated by someone. */
export function BasisBadge({
  basis,
}: {
  readonly basis: Statement['basis'];
}): ReactElement {
  return basis === 'measured' ? (
    <Badge title="Worked out from the source, with no model">Measured</Badge>
  ) : (
    <Badge
      variant="default"
      title="Written by an agent or a person, and approved by a person"
    >
      Written
    </Badge>
  );
}

function Statements({
  statements,
}: {
  readonly statements: readonly Statement[];
}): ReactElement {
  return (
    <ul className="grid gap-2">
      {statements.map(({basis, text}, index) => (
        <li
          key={`${index}:${text}`}
          className="flex min-w-0 items-start gap-2 text-sm text-secondary-foreground"
        >
          <BasisBadge basis={basis} />
          <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
        </li>
      ))}
    </ul>
  );
}

function PossiblyOutdated(): ReactElement {
  return <ToneBadge tone="caution">Possibly out of date</ToneBadge>;
}

/** The first items of a list, with the others folded away. */
function FirstOf({
  items,
  shown,
  rest,
  className,
}: {
  readonly items: readonly ReactElement[];
  readonly shown: number;
  /** Names what is folded away, from how many there are. */
  readonly rest: (count: number) => string;
  readonly className?: string;
}): ReactElement {
  const folded = items.slice(shown);
  return (
    <>
      <ul className={className}>{items.slice(0, shown)}</ul>
      {folded.length > 0 && (
        <Details summary={rest(folded.length)}>
          <ul className={className}>{folded}</ul>
        </Details>
      )}
    </>
  );
}

/** What a part is, in the words a person approved, with what is counted in it. */
export function ExplanationPanel({
  view,
}: {
  readonly view: ArchitectureView;
}): ReactElement {
  const {explanation, facts, writeWith} = view;
  return (
    <Section title="What it is">
      <div className="grid gap-4">
        {explanation === null ? (
          <div className="grid justify-items-start gap-2 text-sm text-muted-foreground">
            <p>
              No explanation is written. An agent proposes one with this
              command, and it shows here once you approve it.
            </p>
            <CommandLine text={writeWith} />
          </div>
        ) : (
          <div className="grid justify-items-start gap-2">
            <div className="flex flex-wrap gap-2">
              <BasisBadge basis={explanation.basis} />
              {explanation.outdated && <PossiblyOutdated />}
            </div>
            <p className="max-w-[82ch] text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-foreground">
              {explanation.text}
            </p>
            <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
              Approved by {explanation.by ?? 'a person'} on{' '}
              {fullTime(explanation.approvedAt)}
            </p>
            {explanation.outdated && (
              <>
                <p className="text-sm text-muted-foreground">
                  A file it describes has changed since. An agent proposes a new
                  one with this command:
                </p>
                <CommandLine text={writeWith} />
              </>
            )}
          </div>
        )}
        <Statements statements={facts} />
      </div>
    </Section>
  );
}

/** Where on the diagram the part of the chosen step is. */
function StepPlace({
  part,
  open,
  parts,
  nameOf,
}: {
  readonly part: string;
  readonly open: string;
  readonly parts: readonly LevelPart[];
  readonly nameOf: NameOf;
}): ReactElement {
  const name = nameOf(part);
  if (part === open) return <>{`${name} is the part you are looking at.`}</>;
  const card = cardHolding(part, parts);
  if (card === null) {
    return (
      <>
        {name} is not on this diagram. <PartLink part={part}>Open it</PartLink>
      </>
    );
  }
  return (
    <>
      {card === part
        ? `${name} is highlighted on the diagram.`
        : `${name} is inside ${nameOf(card)}, which is highlighted on the diagram.`}
    </>
  );
}

/** How the application works, step by step; choosing a step shows its part on the diagram. */
export function WalkthroughPanel({
  walkthrough,
  chosen,
  onChoose,
  open,
  parts,
  nameOf,
}: {
  readonly walkthrough: NonNullable<ArchitectureView['walkthrough']>;
  /** The position of the chosen step. */
  readonly chosen: number | null;
  readonly onChoose: (step: number | null) => void;
  /** The id of the open part. */
  readonly open: string;
  /** The parts of the open level, those left out of the diagram included. */
  readonly parts: readonly LevelPart[];
  readonly nameOf: NameOf;
}): ReactElement {
  const {steps, outdated} = walkthrough;
  const step = chosen === null ? undefined : steps[chosen];
  return (
    <Section
      title="How it works, step by step"
      description="Choose a step to see its part on the diagram."
      badge={
        <>
          <BasisBadge basis="written" />
          {outdated && <PossiblyOutdated />}
        </>
      }
    >
      <ol className="grid gap-1">
        {steps.map(({part, text}, index) => (
          <li key={`${index}:${part}`}>
            <button
              type="button"
              aria-pressed={index === chosen}
              onClick={() => {
                onChoose(index === chosen ? null : index);
              }}
              className={cx(
                'grid w-full cursor-pointer grid-cols-[1.75rem_minmax(0,1fr)] gap-2 rounded-lg px-2 py-2 text-left text-sm transition duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                index === chosen
                  ? 'bg-primary/8 ring-1 ring-primary ring-inset'
                  : 'hover:bg-muted'
              )}
            >
              <span className="font-semibold text-muted-foreground tabular-nums">
                {index + 1}.
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span className="block text-foreground">{text}</span>
                <span className="block text-xs text-muted-foreground">
                  {nameOf(part)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p
        aria-live="polite"
        className="mt-2 text-sm [overflow-wrap:anywhere] text-secondary-foreground"
      >
        {step !== undefined && (
          <StepPlace
            part={step.part}
            open={open}
            parts={parts}
            nameOf={nameOf}
          />
        )}
      </p>
    </Section>
  );
}

export function TopicsPanel({
  topics,
}: {
  readonly topics: readonly Topic[];
}): ReactElement {
  return (
    <Section title="How it is built">
      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        {topics.map(({topic, statements}) => (
          <section key={topic} className="grid min-w-0 content-start gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {TOPIC_WORDS[topic]}
            </h3>
            {statements.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing is known about this yet.
              </p>
            ) : (
              <Statements statements={statements} />
            )}
          </section>
        ))}
      </div>
    </Section>
  );
}

/** What to improve, with the measurement behind each piece of advice. */
export function AdvicePanel({
  view,
  nameOf,
}: {
  readonly view: ArchitectureView;
  readonly nameOf: NameOf;
}): ReactElement {
  const {advice, clear} = view;
  return (
    <Section
      title="Where to improve it"
      description="Worked out by fixed checks, what the most files depend on first."
    >
      <div className="grid gap-3">
        {advice.length > 0 && (
          <FirstOf
            className="divide-y divide-border"
            shown={ADVICE_SHOWN}
            rest={folded => `${folded} more`}
            items={advice.map(({check, part, measured, action, dependents}) => (
              <li
                key={`${check}:${part}`}
                className="grid gap-1 py-3 text-sm first:pt-0"
              >
                <p>
                  <PartLink part={part}>{nameOf(part)}</PartLink>
                </p>
                <p className="flex min-w-0 items-start gap-2 text-secondary-foreground">
                  <BasisBadge basis="measured" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {measured}
                    {/* That none was found may be doubtful, and the view does not say so for each part. */}
                    {dependents > 0 &&
                      ` ${count(dependents, 'file depends', 'files depend')} on it.`}
                  </span>
                </p>
                <p className="text-foreground">
                  <span className="font-semibold">What to do: </span>
                  {action}
                </p>
              </li>
            ))}
          />
        )}
        {clear.length > 0 && (
          <p className="text-sm text-secondary-foreground">
            {foundNothing(clear)}
          </p>
        )}
        {view.notJudged.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {notJudged(view.notJudged)}
          </p>
        )}
      </div>
    </Section>
  );
}

const STATE_WORDS: Readonly<Record<RuleState, string>> = {
  broken: 'Broken',
  met: 'Met',
  'not-checked': 'Not checked',
};

const STATE_TONE = {
  broken: 'danger',
  met: 'proceed',
  'not-checked': 'unlit',
} as const satisfies Readonly<Record<RuleState, string>>;

function placeWords({file, line}: Place): string {
  if (file === null) return 'a place the command did not name';
  return line === null ? file : `${file}:${line}`;
}

type Command = Exclude<Rule['judgedBy'], 'rule-pack' | 'agent' | null>;

const COMMAND_WORDS: Readonly<
  Record<Command, {readonly name: string; readonly command: string}>
> = {
  lint: {name: 'Lint', command: 'the lint command'},
  typecheck: {name: 'Type checking', command: 'the typecheck command'},
};

function commandWords(
  judge: Command,
  {state, named, unseenTools = []}: Rule
): string {
  const {name, command} = COMMAND_WORDS[judge];
  switch (state) {
    case 'broken':
      return `Found by ${command}.`;
    case 'met':
      return `${name} found nothing against it.`;
    case 'not-checked':
      if (named === true) {
        return `${name} names it in its output, but where could not be read, so it counts as neither broken nor met.`;
      }
      return unseenTools.length > 0
        ? toolsNotSeen(unseenTools)
        : `${name} found nothing. Its text names something else that enforces it too, so it does not count as met.`;
  }
}

function gateWords({state, applies}: Rule): string {
  switch (state) {
    case 'broken':
      return 'Found by the last standards gate. The gate does not record where.';
    case 'met':
      return 'Checked by the last standards gate.';
    case 'not-checked':
      return applies
        ? 'Not judged by the last standards gate.'
        : 'The last standards gate found so.';
  }
}

function judgedWords(rule: Rule): string | null {
  switch (rule.judgedBy) {
    case 'lint':
    case 'typecheck':
      return commandWords(rule.judgedBy, rule);
    case 'rule-pack':
      return gateWords(rule);
    case 'agent':
    case null:
      return null;
  }
}

function stateWords({state, judgedBy, applies}: Rule): string {
  if (!applies) return 'Does not apply';
  return state === 'not-checked' && judgedBy === 'agent'
    ? 'Not checked by a tool'
    : STATE_WORDS[state];
}

function RuleRow({rule}: {readonly rule: Rule}): ReactElement {
  const {id, title, state, judgedBy, outdated, places, restates} = rule;
  const byAgent = judgedBy === 'agent';
  const judged = judgedWords(rule);
  return (
    <li className="grid min-w-0 gap-1.5 py-3 text-sm first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone={STATE_TONE[state]}>{stateWords(rule)}</ToneBadge>
        {byAgent && <Badge variant="default">An agent’s reading</Badge>}
        {outdated && <ToneBadge tone="caution">Out of date</ToneBadge>}
      </div>
      <p className="[overflow-wrap:anywhere] text-foreground">
        <code className="font-semibold">{id}</code> {title}
      </p>
      <p className="[overflow-wrap:anywhere] text-muted-foreground">
        Written in <code>{placeWords(rule)}</code>.
        {judged !== null && ` ${judged}`}
        {restates.length > 0 && ` Repeats ${restates.join(', ')}.`}
      </p>
      {places.length > 0 && (
        <div className="min-w-0 text-secondary-foreground">
          <p>Broken at</p>
          <FirstOf
            className="grid gap-0.5 pl-3"
            shown={PLACES_SHOWN}
            rest={folded => count(folded, 'more place')}
            items={places.map((place, index) => (
              <li key={`${index}:${placeWords(place)}`}>
                <code className="[overflow-wrap:anywhere]">
                  {placeWords(place)}
                </code>
              </li>
            ))}
          />
        </div>
      )}
      {rule.reading !== null && (
        <p className="border-l-2 border-border pl-3 [overflow-wrap:anywhere] whitespace-pre-wrap text-secondary-foreground">
          {rule.reading}
        </p>
      )}
    </li>
  );
}

function RuleRows({rules}: {readonly rules: readonly Rule[]}): ReactElement {
  return (
    <ul className="divide-y divide-border">
      {rules.map((rule, index) => (
        <RuleRow key={`${index}:${rule.file}:${rule.id}`} rule={rule} />
      ))}
    </ul>
  );
}

/** The most rows that a closed list has before it is first opened. */
const MAX_ROWS_BUILT_CLOSED = 100;

function ClosedRules({
  summary,
  rules,
}: {
  readonly summary: string;
  readonly rules: readonly Rule[];
}): ReactElement {
  const [wasOpened, setWasOpened] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = holder.current;
    if (list === null || wasOpened) return undefined;
    const onOpen = (): void => {
      setWasOpened(true);
    };
    // The event of a list that opens does not bubble, so it is caught on its way down.
    list.addEventListener('toggle', onOpen, true);
    return () => {
      list.removeEventListener('toggle', onOpen, true);
    };
  }, [wasOpened]);
  return (
    <div ref={holder}>
      <Details summary={summary}>
        {(wasOpened || rules.length <= MAX_ROWS_BUILT_CLOSED) && (
          <RuleRows rules={rules} />
        )}
      </Details>
    </div>
  );
}

function RulesFound({view}: {readonly view: ArchitectureView}): ReactElement {
  const {rules, rulesFiles, part} = view;
  if (rules.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {part.id === APPLICATION_PART ? (
          'No rule was found in the project’s files.'
        ) : (
          <>
            No rule is known to be broken here.{' '}
            {rulesFiles.files.length > 0 && (
              <PartLink part={APPLICATION_PART}>
                See every rule of the application
              </PartLink>
            )}
          </>
        )}
      </p>
    );
  }
  const inState = (state: RuleState): readonly Rule[] =>
    rules.filter(rule => rule.state === state);
  const broken = inState('broken');
  return (
    <>
      {broken.length > 0 && <RuleRows rules={broken} />}
      {(['not-checked', 'met'] as const).map(state => {
        const found = inState(state);
        return (
          found.length > 0 && (
            <ClosedRules
              key={state}
              summary={`${STATE_WORDS[state]}: ${count(found.length, 'rule')}`}
              rules={found}
            />
          )
        );
      })}
    </>
  );
}

function lastCheckWords({checkedAt, ranNoCommand}: ArchitectureView): string {
  if (checkedAt === null) {
    return 'The rules have never been checked with the project’s own commands.';
  }
  return ranNoCommand === true
    ? `The last check, at ${fullTime(checkedAt)}, ran no command: the project has none that a rule names.`
    : `Last checked with the project’s own commands on ${fullTime(checkedAt)}.`;
}

/** The rules the project's own files set, each with its state. */
export function RulesPanel({
  view,
}: {
  readonly view: ArchitectureView;
}): ReactElement {
  const {rulesFiles} = view;
  return (
    <Section
      title="Rules"
      description="What the project’s own files ask of its code. A rule counts as met only where a tool checked it."
    >
      <div className="grid gap-4">
        {rulesFiles.unread.length > 0 && (
          <Notice tone="caution">
            <p>These rules files could not be read:</p>
            <ul className="mt-1 grid gap-1">
              {rulesFiles.unread.map(({file, problem}) => (
                <li
                  key={`${file}:${problem}`}
                  className="[overflow-wrap:anywhere]"
                >
                  <code>{file}</code>: {problem}
                </li>
              ))}
            </ul>
          </Notice>
        )}
        <RulesFound view={view} />
        <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
          {rulesFiles.files.length === 0
            ? `No rules file was read. It looked for ${rulesFiles.lookedFor.join(', ')}.`
            : `The rules files are ${rulesFiles.files.join(', ')}. ${RULES_ARE_READ_FROM}`}
        </p>
        <div className="grid justify-items-start gap-2 text-sm text-muted-foreground">
          <p>{lastCheckWords(view)} To check them now:</p>
          <CommandLine text={CHECK_COMMAND} />
        </div>
      </div>
    </Section>
  );
}
