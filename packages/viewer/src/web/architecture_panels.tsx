import type {ReactElement, ReactNode} from 'react';

import type {ArchitectureView} from '../api.js';
import {plural} from './architecture_diagram.js';
import {fullTime} from './format.js';
import {CommandLine, Details, Notice, Section, ToneBadge} from './kit.js';
import {APPLICATION_PART, formatRoute} from './route.js';
import {Badge, cx} from './ui/index.js';

type Statement = ArchitectureView['facts'][number];
type Topic = ArchitectureView['topics'][number];
type Advice = ArchitectureView['advice'][number];
type Rule = ArchitectureView['rules'][number];
type RuleState = Rule['state'];
type Place = Rule['places'][number];
type NameOf = (part: string) => string;

const CHECK_COMMAND = 'lilcaddie map check';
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

const CHECK_WORDS: Readonly<Record<Advice['check'], string>> = {
  circle: 'circles',
  hub: 'files too much depends on',
  'long-file': 'long files',
  untested: 'modules without tests',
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

/** How the application works, step by step; choosing a step shows its part on the diagram. */
export function WalkthroughPanel({
  walkthrough,
  chosen,
  onChoose,
  isDrawn,
  nameOf,
}: {
  readonly walkthrough: NonNullable<ArchitectureView['walkthrough']>;
  /** The position of the chosen step. */
  readonly chosen: number | null;
  readonly onChoose: (step: number | null) => void;
  readonly isDrawn: (part: string) => boolean;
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
        className="mt-2 text-sm [overflow-wrap:anywhere] text-secondary-foreground empty:hidden"
      >
        {step !== undefined &&
          (isDrawn(step.part) ? (
            `${nameOf(step.part)} is highlighted on the diagram.`
          ) : (
            <>
              {nameOf(step.part)} is not on this diagram.{' '}
              <PartLink part={step.part}>Open it</PartLink>
            </>
          ))}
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
  advice,
  clear,
  nameOf,
}: {
  readonly advice: readonly Advice[];
  readonly clear: ReadonlyArray<Advice['check']>;
  readonly nameOf: NameOf;
}): ReactElement {
  const unjudged = Object.entries(CHECK_WORDS)
    .filter(
      ([check]) =>
        !clear.some(one => one === check) &&
        !advice.some(one => one.check === check)
    )
    .map(([, words]) => words);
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
            rest={count => `${count.toLocaleString()} more`}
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
                    {measured}{' '}
                    {plural(dependents, 'file depends', 'files depend')} on it.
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
            {`Found nothing: ${clear.map(check => CHECK_WORDS[check]).join(', ')}`}
          </p>
        )}
        {unjudged.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {`Could not be judged here: ${unjudged.join(', ')}`}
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

const TOOL_WORDS: Readonly<
  Record<Exclude<NonNullable<Rule['judgedBy']>, 'agent'>, string>
> = {
  lint: 'the lint command',
  typecheck: 'the typecheck command',
  'rule-pack': 'the last standards gate',
};

function judgedWords({state, judgedBy}: Rule): string | null {
  if (judgedBy === null || judgedBy === 'agent') return null;
  const tool = TOOL_WORDS[judgedBy];
  switch (state) {
    case 'broken':
      return `Found by ${tool}.`;
    case 'met':
      return `Checked by ${tool}.`;
    case 'not-checked':
      return `Not judged by ${tool}.`;
  }
}

function RuleRow({rule}: {readonly rule: Rule}): ReactElement {
  const {id, title, state, judgedBy, outdated, places, restates} = rule;
  const byAgent = judgedBy === 'agent';
  const judged = judgedWords(rule);
  return (
    <li className="grid min-w-0 gap-1.5 py-3 text-sm first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone={STATE_TONE[state]}>
          {state === 'not-checked' && byAgent
            ? 'Not checked by a tool'
            : STATE_WORDS[state]}
        </ToneBadge>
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
            rest={count => plural(count, 'more place')}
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
            <Details
              key={state}
              summary={`${STATE_WORDS[state]}: ${plural(found.length, 'rule')}`}
            >
              <RuleRows rules={found} />
            </Details>
          )
        );
      })}
    </>
  );
}

/** The rules the project's own files set, each with its state. */
export function RulesPanel({
  view,
}: {
  readonly view: ArchitectureView;
}): ReactElement {
  const {rulesFiles, checkedAt} = view;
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
                <li key={file} className="[overflow-wrap:anywhere]">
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
            : `Read from ${rulesFiles.files.join(', ')}.`}
        </p>
        <div className="grid justify-items-start gap-2 text-sm text-muted-foreground">
          <p>
            {checkedAt === null
              ? 'The rules have never been checked with the project’s own commands.'
              : `Last checked with the project’s own commands on ${fullTime(checkedAt)}.`}{' '}
            To check them now:
          </p>
          <CommandLine text={CHECK_COMMAND} />
        </div>
      </div>
    </Section>
  );
}
