import {LANGUAGE_WORDS} from '@lilcaddie/shared/language_words';
import {
  Badge,
  Button,
  Details,
  Empty,
  Notice,
  Page,
  PageHeader,
  Section,
} from '@lilcaddie/ui';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import type {ArchitectureAnswer, ArchitectureView} from '../api.js';
import {
  ArchitectureDiagram,
  brokenWords,
  cardHolding,
  connectionWords,
  sizeWords,
  splitPart,
  type MarkedPart,
} from './architecture_diagram.js';
import {
  AdvicePanel,
  BasisBadge,
  ExplanationPanel,
  PartLink,
  RulesPanel,
  TopicsPanel,
  WalkthroughPanel,
} from './architecture_panels.js';
import type {WatchedArchitecture} from './client.js';
import {fullTime} from './format.js';
import {Act, CommandLine, Loading, Spinner} from './kit.js';
import {APPLICATION_PART, formatRoute, goTo} from './route.js';
import {count} from './story.js';

type PartKind = MarkedPart['kind'];

const REFRESH_COMMAND = 'lilcaddie index';
const PROPOSALS_COMMAND = 'lilcaddie map proposals';

type Proposal = NonNullable<ArchitectureView['proposals']>[number];

interface LevelWords {
  readonly lead: string;
  readonly diagram: string;
}

const LEVEL_WORDS: Readonly<Record<PartKind, LevelWords>> = {
  app: {
    lead: 'What this application is made of, and which part depends on which. Open a part to look inside it.',
    diagram: 'Its packages',
  },
  package: {
    lead: 'A package: the modules it is made of, and what they are connected to.',
    diagram: 'Its modules',
  },
  module: {
    lead: 'A module, which is a folder of source files: the files in it, and what they are connected to.',
    diagram: 'Its files',
  },
  file: {
    lead: 'One source file, and the files it is connected to.',
    diagram: 'What it is connected to',
  },
  feature: {
    lead: 'Something the application does, and the files that carry it.',
    diagram: 'The files that carry it',
  },
};

/** The words for an application without packages, whose top folders stand in for them. */
const FOLDER_LEVEL_WORDS: Readonly<Partial<Record<PartKind, LevelWords>>> = {
  app: {...LEVEL_WORDS.app, diagram: 'Its folders'},
  package: {
    ...LEVEL_WORDS.package,
    lead: 'A folder of the application: the modules it is made of, and what they are connected to.',
  },
};

function levelWords({part, packaged}: ArchitectureView): LevelWords {
  const forFolders = packaged ? undefined : FOLDER_LEVEL_WORDS[part.kind];
  return forFolders ?? LEVEL_WORDS[part.kind];
}

/** The name of each part the view holds; any other goes by its id without the kind. */
function namesIn(view: ArchitectureView): (part: string) => string {
  const names = new Map(
    [...view.path, ...view.features, ...view.parts, ...view.outside].map(
      ({id, name}) => [id, name]
    )
  );
  return part => names.get(part) ?? splitPart(part).name;
}

function openPart(part: string): void {
  goTo({page: 'architecture', part});
}

/** Whether the title of a part may take the focus at the moment that part appears. */
type MayTakeFocus = () => boolean;

/** The title of a page, which takes the focus at most once, as the page appears. */
function PartTitle({
  mayTakeFocus,
  children,
}: {
  readonly mayTakeFocus: MayTakeFocus;
  readonly children: ReactNode;
}): ReactElement {
  const title = useRef<HTMLSpanElement>(null);
  const onShown = useEffectEvent(() => {
    if (mayTakeFocus()) title.current?.focus();
  });
  useEffect(() => {
    onShown();
  }, []);
  return (
    <span ref={title} tabIndex={-1} className="rounded-sm">
      {children}
    </span>
  );
}

function PathToPart({
  path,
}: {
  readonly path: ArchitectureView['path'];
}): ReactElement {
  return (
    <nav aria-label="From the application to this part">
      <ol className="flex flex-wrap gap-x-2 gap-y-1">
        {path.map(({id, name}, index) => (
          <li key={id} className="flex min-w-0 gap-2">
            {index > 0 && (
              <span aria-hidden className="text-unlit">
                /
              </span>
            )}
            <a
              href={formatRoute({page: 'architecture', part: id})}
              aria-current={index === path.length - 1 ? 'page' : undefined}
              className="min-w-0 [overflow-wrap:anywhere] underline-offset-3 hover:underline"
            >
              {name}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** How many parts a part is connected to, which is the fewest where one could be missing. */
function connectedWords({
  certain,
  dependsOn,
  dependedOnBy,
}: MarkedPart): string {
  if (!certain) {
    return `depends on at least ${dependsOn} · depended on by at least ${dependedOnBy}`;
  }
  return [
    dependsOn === 0 ? 'found to depend on nothing' : `depends on ${dependsOn}`,
    dependedOnBy === 0
      ? 'none found to depend on it'
      : `${count(dependedOnBy, 'depends', 'depend')} on it`,
  ].join(' · ');
}

function PartRows({
  label,
  parts,
  packaged,
}: {
  readonly label: string;
  readonly parts: readonly MarkedPart[];
  readonly packaged: boolean;
}): ReactElement {
  return (
    <ul aria-label={label} className="divide-y divide-border">
      {parts.map(part => (
        <li key={part.id} className="grid min-w-0 gap-0.5 py-2 text-sm">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <PartLink part={part.id}>{part.name}</PartLink>
            {brokenWords(part).map(words => (
              <Badge key={words} variant="destructive">
                {words}
              </Badge>
            ))}
            {!part.drawn && <Badge>Left out of the diagram</Badge>}
          </span>
          <span className="text-muted-foreground">
            {`${sizeWords(part, packaged)} · ${connectedWords(part)}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Everything the diagram holds, and what it leaves out, as text. */
function LevelAsText({
  view,
  nameOf,
}: {
  readonly view: ArchitectureView;
  readonly nameOf: (part: string) => string;
}): ReactElement {
  const {parts, outside, connections, packaged} = view;
  return (
    <>
      <Details
        summary={`Every part, as a list (${parts.length + outside.length})`}
      >
        <PartRows label="Parts" parts={parts} packaged={packaged} />
        {outside.length > 0 && (
          <>
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              Outside, connected to something here
            </h3>
            <PartRows
              label="Outside parts"
              parts={outside}
              packaged={packaged}
            />
          </>
        )}
      </Details>
      {connections.length > 0 && (
        <Details
          summary={`Every connection, as a list (${connections.length})`}
        >
          <ul className="grid gap-1 text-sm text-secondary-foreground">
            {connections.map(({from, to, files}) => (
              <li
                key={JSON.stringify([from, to])}
                className="[overflow-wrap:anywhere]"
              >
                {connectionWords({from: nameOf(from), to: nameOf(to), files})}
              </li>
            ))}
          </ul>
        </Details>
      )}
    </>
  );
}

/** The texts that wait, each to read in full before it is approved or rejected. */
function ProposalList({
  proposals,
}: {
  readonly proposals: readonly Proposal[];
}): ReactElement {
  return (
    <ul className="grid divide-y divide-border">
      {proposals.map(({id, subject, text, createdAt}) => (
        <li key={id} className="grid min-w-0 gap-2 py-4">
          <h2 className="font-semibold [overflow-wrap:anywhere] text-foreground">
            {`${subject.charAt(0).toUpperCase()}${subject.slice(1)}`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {`Written by an agent, checked by nobody yet · ${fullTime(createdAt)}`}
          </p>
          <p className="max-w-prose [overflow-wrap:anywhere] whitespace-pre-line text-secondary-foreground">
            {text}
          </p>
          <Act
            lead="To show it on the map:"
            command={`lilcaddie approve ${id}`}
          />
          <Act lead="To refuse it:" command={`lilcaddie reject ${id}`} />
        </li>
      ))}
    </ul>
  );
}

function WaitingTexts({view}: {readonly view: ArchitectureView}): ReactElement {
  const {waiting, proposals} = view;
  const counted = `${count(waiting, 'proposal waits', 'proposals wait')} for you.`;
  const shows =
    waiting === 1
      ? 'What it says shows here once you approve it.'
      : 'What they say shows here once you approve them.';
  return (
    <Notice tone="caution">
      <div className="grid min-w-0 gap-2">
        <p>{`${counted} ${shows}`}</p>
        {proposals === undefined ? (
          <p>
            <PartLink part={APPLICATION_PART}>
              Read what waits on the application’s page
            </PartLink>
          </p>
        ) : (
          <Details summary={`Read and decide (${proposals.length})`}>
            <ProposalList proposals={proposals} />
            {proposals.length < waiting && (
              <p>
                {`${count(waiting - proposals.length, 'more waits', 'more wait')}, and will show once you have settled some of these.`}
              </p>
            )}
          </Details>
        )}
        <p className="text-sm">Or read them in a terminal:</p>
        <CommandLine text={PROPOSALS_COMMAND} />
      </div>
    </Notice>
  );
}

function PartShown({
  view,
  mayTakeFocus,
}: {
  readonly view: ArchitectureView;
  readonly mayTakeFocus: MayTakeFocus;
}): ReactElement {
  const {part, parts, outside, leftOut, doubt, outgoing, walkthrough} = view;
  const [chosenStep, setChosenStep] = useState<number | null>(null);
  const nameOf = useMemo(() => namesIn(view), [view]);
  const levelParts = [...parts, ...outside];
  const isApp = part.id === APPLICATION_PART;
  const isFeature = part.kind === 'feature';
  const words = levelWords(view);
  const step = chosenStep === null ? undefined : walkthrough?.steps[chosenStep];
  const highlighted =
    step === undefined ? null : cardHolding(step.part, levelParts);

  return (
    <Page>
      <PageHeader
        eyebrow={<PathToPart path={view.path} />}
        title={
          <PartTitle mayTakeFocus={mayTakeFocus}>
            {isApp ? view.application : part.name}
          </PartTitle>
        }
        lead={words.lead}
      />
      {view.waiting > 0 && <WaitingTexts view={view} />}

      <Section
        title={words.diagram}
        description={`An arrow goes from a part to a part it imports from.${isFeature ? ' Connections are measured.' : ''}`}
        badge={<BasisBadge basis={isFeature ? 'written' : 'measured'} />}
        flush
      >
        {!levelParts.some(({drawn}) => drawn) ? (
          <Empty title="There is nothing to draw here." />
        ) : (
          <ArchitectureDiagram
            view={view}
            step={chosenStep}
            highlighted={highlighted}
            nameOf={nameOf}
            onOpen={openPart}
          />
        )}
        <div className="grid gap-1 px-4 pt-1 pb-3 text-sm text-muted-foreground sm:px-5">
          {outside.length > 0 && (
            <p>
              A dashed card marked “Outside” is not part of this: something here
              is connected to it.
            </p>
          )}
          {leftOut > 0 && (
            <p>
              {`${count(leftOut, 'part is', 'parts are')} left out of the diagram`}
              , which draws those with the most connections. The list has them
              all.
            </p>
          )}
          {doubt.imports > 0 && (
            <p>
              {`${count(doubt.imports, 'import')} could not be followed, so connections may be missing.`}
            </p>
          )}
          {doubt.languages.length > 0 && (
            <p>
              {`What uses what in ${doubt.languages.map(language => LANGUAGE_WORDS[language]).join(', ')} cannot be followed fully, so connections may be missing.`}
            </p>
          )}
          {doubt.unread.length > 0 && (
            <p>
              {`${doubt.unread.join(', ')} are not read, so connections may be missing.`}
            </p>
          )}
          {outgoing > 0 && (
            <p>
              {`${outgoing} of its own imports could not be followed, so it may use more than is shown.`}
            </p>
          )}
          <LevelAsText view={view} nameOf={nameOf} />
        </div>
      </Section>

      {walkthrough !== null && (
        <WalkthroughPanel
          walkthrough={walkthrough}
          chosen={chosenStep}
          onChoose={setChosenStep}
          open={part.id}
          parts={levelParts}
          nameOf={nameOf}
        />
      )}
      <ExplanationPanel view={view} />
      {view.features.length > 0 && (
        <Section
          title="What it does"
          description="Open a feature to see the files that carry it."
          badge={<BasisBadge basis="written" />}
        >
          <PartRows
            label="Features"
            parts={view.features}
            packaged={view.packaged}
          />
        </Section>
      )}
      {view.topics.length > 0 && <TopicsPanel topics={view.topics} />}
      <AdvicePanel view={view} nameOf={nameOf} />
      <RulesPanel view={view} />

      <div className="grid justify-items-start gap-2 text-sm text-muted-foreground">
        <p>
          {view.indexedAt === null
            ? 'It is not known when the source was last indexed.'
            : `The source was last indexed on ${fullTime(view.indexedAt)}.`}{' '}
          This page does not index it. To bring it up to date:
        </p>
        <CommandLine text={REFRESH_COMMAND} />
      </div>
    </Page>
  );
}

function MissingPart({
  asked,
  closest,
  mayTakeFocus,
}: {
  readonly mayTakeFocus: MayTakeFocus;
  readonly asked: string;
  readonly closest: readonly string[];
}): ReactElement {
  return (
    <Page>
      <PageHeader
        title={
          <PartTitle mayTakeFocus={mayTakeFocus}>
            This part no longer exists
          </PartTitle>
        }
        lead={
          <>
            There is no part{' '}
            <code className="[overflow-wrap:anywhere]">{asked}</code> in the
            indexed source. It may have been moved, renamed or removed.
          </>
        }
      />
      <p className="text-sm">
        <PartLink part={APPLICATION_PART}>
          Open the map of the application
        </PartLink>
      </p>
      {closest.length > 0 && (
        <Section title="Parts with a name like it">
          <ul className="grid gap-2 text-sm">
            {closest.map(id => (
              <li key={id}>
                <PartLink part={id}>{id}</PartLink>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Page>
  );
}

/** The architecture page: one part of the application, or why there is none to show. */
export function ArchitectureShown({
  answer,
  mayTakeFocus = () => false,
}: {
  readonly answer: ArchitectureAnswer;
  readonly mayTakeFocus?: MayTakeFocus;
}): ReactElement {
  switch (answer.state) {
    case 'part':
      return (
        <PartShown
          key={answer.part.id}
          view={answer}
          mayTakeFocus={mayTakeFocus}
        />
      );
    case 'missing':
      return (
        <MissingPart
          key={answer.asked}
          asked={answer.asked}
          closest={answer.closest}
          mayTakeFocus={mayTakeFocus}
        />
      );
    case 'unindexed':
      return (
        <Page>
          <PageHeader title="Architecture" />
          <Section title="The map is not drawn yet">
            <div className="grid justify-items-start gap-2 text-sm text-secondary-foreground">
              <p>
                The application’s source has not been indexed. This command
                indexes it, and the map then shows here:
              </p>
              <CommandLine text={answer.command} />
            </div>
          </Section>
        </Page>
      );
  }
}

/**
 * The architecture page for as long as it is open, whichever of its parts is
 * shown: the part before stays while the next one is read or where it does
 * not arrive.
 */
export function ArchitectureArea({
  part,
  watched,
}: {
  readonly part: string;
  readonly watched: WatchedArchitecture;
}): ReactElement {
  const {answer, problem, opening, askAgain} = watched;
  const area = useRef<HTMLDivElement>(null);
  const [firstPart] = useState(part);
  // Opening the page itself must not take the focus from where the reader has it.
  const [hasActed, setHasActed] = useState(false);
  if (part !== firstPart && !hasActed) setHasActed(true);
  const mayTakeFocus = (): boolean => {
    const {activeElement, body} = document;
    const isElsewhere =
      activeElement !== null &&
      activeElement !== body &&
      area.current?.contains(activeElement) !== true;
    return hasActed && !isElsewhere;
  };
  return (
    <div
      ref={area}
      tabIndex={-1}
      className="relative flex h-full flex-col focus-visible:-outline-offset-2"
    >
      <div aria-busy={opening} className="min-h-0 flex-1">
        {answer !== null && (
          <ArchitectureShown answer={answer} mayTakeFocus={mayTakeFocus} />
        )}
        {answer === null && opening && (
          <Loading text="Reading the architecture…" />
        )}
        {answer === null && !opening && (
          <Page>
            <PageHeader title="Architecture" />
          </Page>
        )}
      </div>
      {problem !== null && (
        // Below the page, so that it neither moves nor covers what is being read.
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-destructive/45 bg-destructive/8 px-4 py-2 text-sm font-medium text-destructive sm:px-6 lg:px-10"
        >
          <p className="min-w-0 [overflow-wrap:anywhere]">{problem}</p>
          <Button
            variant="outline"
            size="sm"
            className="text-foreground"
            onClick={() => {
              // The button goes away, and would take the focus with it.
              area.current?.focus();
              setHasActed(true);
              askAgain();
            }}
          >
            Try again
          </Button>
        </div>
      )}
      <div
        role="status"
        className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-4"
      >
        {answer !== null && opening && (
          // Appears late, so that a part that opens quickly does not make it flash.
          <span className="flex animate-in items-center gap-2 rounded-full bg-popover px-4 py-2 text-sm font-medium text-popover-foreground shadow-lg ring-1 ring-border [animation-delay:300ms] [animation-fill-mode:backwards] fade-in-0">
            <Spinner />
            Opening the part…
          </span>
        )}
      </div>
    </div>
  );
}
