import {useMemo, useState, type ReactElement} from 'react';

import type {ArchitectureAnswer, ArchitectureView} from '../api.js';
import {
  ArchitectureDiagram,
  brokenWords,
  connectionWords,
  plural,
  sizeWords,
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
import {fullTime} from './format.js';
import {
  CommandLine,
  Details,
  Empty,
  Notice,
  Page,
  PageHeader,
  Section,
} from './kit.js';
import {APPLICATION_PART, formatRoute, goTo} from './route.js';
import {Badge} from './ui/index.js';

type PartKind = MarkedPart['kind'];

const REFRESH_COMMAND = 'lilcaddie index';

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

/** The name of each part the view holds; any other goes by its id without the kind. */
function namesIn(view: ArchitectureView): (part: string) => string {
  const names = new Map(
    [...view.path, ...view.features, ...view.parts, ...view.outside].map(
      ({id, name}) => [id, name]
    )
  );
  return part => names.get(part) ?? part.slice(part.indexOf(':') + 1);
}

function openPart(part: string): void {
  goTo({page: 'architecture', part});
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

function PartRows({
  label,
  parts,
}: {
  readonly label: string;
  readonly parts: readonly MarkedPart[];
}): ReactElement {
  return (
    <ul aria-label={label} className="divide-y divide-border">
      {parts.map(part => (
        <li key={part.id} className="grid min-w-0 gap-0.5 py-2 text-sm">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <PartLink part={part.id}>{part.name}</PartLink>
            {part.broken > 0 && (
              <Badge variant="destructive">{brokenWords(part)}</Badge>
            )}
            {!part.drawn && <Badge>Left out of the diagram</Badge>}
          </span>
          <span className="text-muted-foreground">
            {sizeWords(part)} · depends on {part.dependsOn.toLocaleString()} ·{' '}
            {part.dependedOnBy.toLocaleString()}{' '}
            {part.dependedOnBy === 1 ? 'depends' : 'depend'} on it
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
  const {parts, outside, connections} = view;
  return (
    <>
      <Details
        summary={`Every part, as a list (${(parts.length + outside.length).toLocaleString()})`}
      >
        <PartRows label="Parts" parts={parts} />
        {outside.length > 0 && (
          <>
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              Outside, connected to something here
            </h3>
            <PartRows label="Outside parts" parts={outside} />
          </>
        )}
      </Details>
      {connections.length > 0 && (
        <Details
          summary={`Every connection, as a list (${connections.length.toLocaleString()})`}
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

function PartShown({view}: {readonly view: ArchitectureView}): ReactElement {
  const {part, parts, outside, leftOut, unresolved, walkthrough} = view;
  const [chosenStep, setChosenStep] = useState<number | null>(null);
  const nameOf = useMemo(() => namesIn(view), [view]);
  const drawn = [...parts, ...outside].filter(one => one.drawn);
  const isApp = part.id === APPLICATION_PART;
  const words = LEVEL_WORDS[part.kind];
  const highlighted =
    chosenStep === null ? null : (walkthrough?.steps[chosenStep]?.part ?? null);

  return (
    <Page>
      <PageHeader
        eyebrow={<PathToPart path={view.path} />}
        title={isApp ? view.application : part.name}
        lead={words.lead}
      />
      {view.waiting > 0 && (
        <Notice tone="caution">
          {`${plural(view.waiting, 'proposal waits', 'proposals wait')} for you`}
          , about this application. What they say shows here only once you
          approve it.{' '}
          <a
            href={formatRoute({page: 'inbox'})}
            className="font-semibold text-accent-strong hover:underline"
          >
            See what waits
          </a>
        </Notice>
      )}

      <Section
        title={words.diagram}
        description="An arrow goes from a part to a part it imports from."
        badge={<BasisBadge basis="measured" />}
        flush
      >
        {drawn.length === 0 ? (
          <Empty title="There is nothing to draw here." />
        ) : (
          <ArchitectureDiagram
            view={view}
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
              {`${plural(leftOut, 'part is', 'parts are')} left out of the diagram`}
              , which draws those with the most connections. The list has them
              all.
            </p>
          )}
          {unresolved > 0 && (
            <p>
              {plural(unresolved, 'import')} here{' '}
              {unresolved === 1 ? 'leads' : 'lead'} to no indexed file, so no
              line shows {unresolved === 1 ? 'it' : 'them'}.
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
          isDrawn={id => drawn.some(one => one.id === id)}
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
          <PartRows label="Features" parts={view.features} />
        </Section>
      )}
      {view.topics.length > 0 && <TopicsPanel topics={view.topics} />}
      <AdvicePanel advice={view.advice} clear={view.clear} nameOf={nameOf} />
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
}: {
  readonly asked: string;
  readonly closest: readonly string[];
}): ReactElement {
  return (
    <Page>
      <PageHeader
        title="This part no longer exists"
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
}: {
  readonly answer: ArchitectureAnswer;
}): ReactElement {
  switch (answer.state) {
    case 'part':
      return <PartShown key={answer.part.id} view={answer} />;
    case 'missing':
      return <MissingPart asked={answer.asked} closest={answer.closest} />;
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
