import {
  Button,
  ButtonLink,
  CountBadge,
  Empty,
  type IconComponent,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Notice,
  Row,
  RowList,
  Section,
} from '@lilcaddie/ui';
import {
  ActivityIcon,
  EllipsisIcon,
  FolderGit2Icon,
  PlusIcon,
  TicketIcon,
  Trash2Icon,
  UsersIcon,
} from 'lucide-react';
import {useEffect, useRef, useState, type ReactElement} from 'react';
import {flushSync} from 'react-dom';

import {
  type ClubhouseApi,
  problemText,
  type Project,
  type Role,
  type Way,
} from '../../api/clubhouse_api.js';
import type {PageProps} from '../../routing/router.js';
import {
  AskingDialog,
  BusyButton,
  Done,
  Field,
  Identifier,
  Loading,
  PageFrame,
  Problem,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse, useStanding} from '../../hooks/clubhouse.js';
import {
  focusOn,
  pageHeading,
  useAgainFocusing,
} from '../../hooks/heading_focus.js';
import {isEmailAddress, NOT_AN_ADDRESS} from '../../lib/email_address.js';
import {howToLink} from '../../lib/role_words.js';
import {
  PROJECT_PARAMETER,
  TICKETS,
  ticketsOfProjectPageOf,
} from '../../routing/addresses.js';
import {LatestRuns} from '../runs/run_parts.js';

import {
  mayChangeProjects,
  onlyAdministratorsSeeTheRest,
  projectsLimit,
  whoSeesWhatByKeys,
} from './project_rules.js';

const LONGEST_REPOSITORY_NAME = 200;
const NOT_A_REPOSITORY_NAME = `A repository's name has 1 to ${LONGEST_REPOSITORY_NAME} characters.`;

/** What an empty list says to somebody who may not add to it. */
const AN_ADMINISTRATOR_ADDS = 'An administrator can add the first one.';

/** The two lists a project holds. */
const LISTS = ['repositories', 'people'] as const;
type List = (typeof LISTS)[number];

type Change = (
  api: ClubhouseApi,
  project: string,
  item: string
) => Promise<void>;

/**
 * The words for one of the two lists, and the calls that change it.
 * `about` and `none` say who sees what only as far as it holds for the way people sign in; an empty list shows both,
 * and `first`, what an administrator does first.
 * `fits` says whether the server would take an item, as typed without the spaces around it, and `doesNotFit` what to say where not.
 */
interface Kind {
  readonly heading: string;
  readonly icon: IconComponent;
  readonly about: (way: Way | null) => string;
  readonly none: (way: Way | null) => string;
  readonly first: string;
  /** What the button that opens the form says. */
  readonly open: string;
  readonly label: string;
  readonly hint: string;
  readonly fieldName: string;
  readonly keyboard: 'text' | 'email';
  readonly add: string;
  readonly fits: (item: string) => boolean;
  readonly doesNotFit: string;
  readonly adding: Change;
  readonly removing: Change;
}

const KINDS: Readonly<Record<List, Kind>> = {
  repositories: {
    heading: 'Repositories',
    icon: FolderGit2Icon,
    about: () =>
      'Every checkout of a repository listed here belongs to this project. A repository is in one project at most.',
    none: way =>
      `No repository is listed yet${projectsLimit(way) ? ', so this project shows its people no checkout' : ''}.`,
    first: 'Add the first one with Add a repository.',
    open: 'Add a repository',
    label: 'Repository',
    hint: 'The name its checkouts are listed under',
    fieldName: 'repository',
    keyboard: 'text',
    add: 'Add the repository',
    fits: item => item.length > 0 && item.length <= LONGEST_REPOSITORY_NAME,
    doesNotFit: NOT_A_REPOSITORY_NAME,
    adding: (api, project, item) => api.addRepository(project, item),
    removing: (api, project, item) => api.removeRepository(project, item),
  },
  people: {
    heading: 'People',
    icon: UsersIcon,
    about: way =>
      `${projectsLimit(way) ? 'The people named here see the checkouts of this project’s repositories. ' : ''}A person can be added before they first sign in.`,
    none: way =>
      `Nobody is named yet${onlyAdministratorsSeeTheRest(way) ? ', so only administrators see this project’s checkouts' : ''}.`,
    first: 'Add the first person with Add a person.',
    open: 'Add a person',
    label: 'Email address',
    hint: 'The address they sign in with',
    fieldName: 'email',
    keyboard: 'email',
    add: 'Add the person',
    fits: isEmailAddress,
    doesNotFit: NOT_AN_ADDRESS,
    adding: (api, project, item) => api.addPerson(project, item),
    removing: (api, project, item) => api.removePerson(project, item),
  },
};

/** A sentence the page says about one item of a list: the item, and the words that follow it. */
interface ItemSaid {
  readonly item: string;
  readonly words: string;
}

function ItemSentence({said}: {readonly said: ItemSaid}): ReactElement {
  return (
    <p>
      <Identifier>{said.item}</Identifier> {said.words}
    </p>
  );
}

/** Where the changes to one list stand. */
interface ListState {
  readonly formShown: boolean;
  readonly typed: string;
  readonly changing: boolean;
  readonly changed: ItemSaid | null;
  readonly notAdded: string | null;
  readonly notRemoved: string | null;
}

const NOTHING_SAID = {changed: null, notAdded: null, notRemoved: null} as const;
const AT_FIRST: ListState = {
  formShown: false,
  typed: '',
  changing: false,
  ...NOTHING_SAID,
};

/** An item the page asks about before it is removed, and the button its menu opened from. */
interface Removal {
  readonly list: List;
  readonly item: string;
  readonly opener: HTMLElement | null;
}

function ItemRow({
  item,
  removable,
  busy,
  onRemove,
}: {
  readonly item: string;
  readonly removable: boolean;
  readonly busy: boolean;
  readonly onRemove: (opener: HTMLElement | null) => void;
}): ReactElement {
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <Row className="min-h-13 flex-row items-center justify-between gap-3 py-2 text-sm sm:px-5">
      <span className="min-w-0">
        <Identifier>{item}</Identifier>
      </span>
      {removable && (
        <Menu>
          <MenuTrigger
            ref={opener}
            aria-label={`Actions for ${item}`}
            render={<Button variant="ghost" size="icon-lg" />}
          >
            <EllipsisIcon aria-hidden />
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem
              disabled={busy}
              variant="destructive"
              onClick={() => {
                onRemove(opener.current);
              }}
            >
              <Trash2Icon aria-hidden />
              Remove
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
    </Row>
  );
}

function ListSection({
  kind,
  items,
  state,
  administrator,
  way,
  onChange,
  onAdd,
  onRemove,
}: {
  readonly kind: Kind;
  readonly items: readonly string[];
  readonly state: ListState;
  readonly administrator: boolean;
  readonly way: Way | null;
  readonly onChange: (change: Partial<ListState>) => void;
  readonly onAdd: () => void;
  readonly onRemove: (item: string, opener: HTMLElement | null) => void;
}): ReactElement {
  const field = useRef<HTMLInputElement>(null);
  const {formShown, typed, changing, changed, notAdded, notRemoved} = state;
  return (
    <Section
      flush
      title={kind.heading}
      badge={items.length > 0 && <CountBadge value={items.length} />}
      {...(administrator
        ? {
            aside: (
              <Button
                variant="outline"
                size="lg"
                className="text-foreground"
                aria-expanded={formShown}
                onClick={() => {
                  flushSync(() => {
                    onChange({formShown: !formShown});
                  });
                  field.current?.focus();
                }}
              >
                <PlusIcon aria-hidden />
                {kind.open}
              </Button>
            ),
          }
        : {})}
    >
      {administrator && formShown && (
        <form
          noValidate
          className="border-b border-border p-4 sm:p-5"
          onSubmit={submitted => {
            submitted.preventDefault();
            onAdd();
          }}
        >
          <div className="flex max-w-md flex-col items-start gap-4">
            <Field
              ref={field}
              label={kind.label}
              hint={kind.hint}
              type="text"
              inputMode={kind.keyboard}
              name={kind.fieldName}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              required
              className="w-full"
              value={typed}
              refusal={notAdded}
              onChange={event => {
                onChange({typed: event.target.value});
              }}
            />
            <BusyButton type="submit" size="lg" busy={changing}>
              {kind.add}
            </BusyButton>
          </div>
        </form>
      )}
      {notRemoved !== null && (
        <div className="p-4 sm:px-5">
          <Problem>{notRemoved}</Problem>
        </div>
      )}
      <div className={changed === null ? 'sr-only' : 'p-4 sm:px-5'}>
        <Done>{changed !== null && <ItemSentence said={changed} />}</Done>
      </div>
      {items.length > 0 ? (
        <RowList label={kind.heading}>
          {items.map(item => (
            <ItemRow
              key={item}
              item={item}
              removable={administrator}
              busy={changing}
              onRemove={opener => {
                onRemove(item, opener);
              }}
            />
          ))}
        </RowList>
      ) : (
        <Empty icon={<kind.icon aria-hidden />} title={kind.none(way)}>
          <p>{kind.about(way)}</p>
          <p className="mt-2">
            {administrator ? kind.first : AN_ADMINISTRATOR_ADDS}
          </p>
        </Empty>
      )}
    </Section>
  );
}

function LatestRunsSection({
  runs,
  role,
}: {
  readonly runs: Project['latestRuns'];
  readonly role: Role | undefined;
}): ReactElement {
  return (
    <Section title="Latest runs">
      {runs.length > 0 ? (
        <LatestRuns runs={runs} />
      ) : (
        <Empty
          icon={<ActivityIcon aria-hidden />}
          title="No run has been received from this project’s repositories yet."
        >
          <p>
            {howToLink(role, 'a checkout of one of them')}; its runs are listed
            here as they end.
          </p>
        </Empty>
      )}
    </Section>
  );
}

export function ProjectPage({parts}: PageProps): ReactElement {
  const id = parts[PROJECT_PARAMETER] ?? '';
  const {api} = useClubhouse();
  const {caller, way} = useStanding();
  const asked = useAsked(id, () => api.project(id));
  const {value: project, error, loading} = asked;

  const [states, setStates] = useState<Readonly<Record<List, ListState>>>({
    repositories: AT_FIRST,
    people: AT_FIRST,
  });
  const [asking, setAsking] = useState<Removal | null>(null);
  const [notRemovedWhileAsking, setNotRemovedWhileAsking] =
    useState<ItemSaid | null>(null);
  // The problem is drawn anew to be read again: while the dialog asked, the page behind it was hidden from screen readers.
  const [timesTold, setTimesTold] = useState(0);

  const isLeft = useRef(false);
  /** Whether a list was changed and the project as it now is has not come back since. */
  const changedSinceLoaded = useRef(false);
  /** What takes the focus once the dialog has closed. */
  const focusedNext = useRef<(() => HTMLElement | null) | null>(null);
  const sections = useRef<Partial<Record<List, HTMLElement | null>>>({});
  const tryAgainButton = useRef<HTMLButtonElement>(null);

  // Where the project fails to come again, that counts as an answer too, and "Try again" gets the focus back.
  const tryAgain = useAgainFocusing(
    {loading, value: project ?? error, again: asked.again},
    () => (project === undefined ? tryAgainButton.current : pageHeading())
  );

  const isAsking = asking !== null;
  useEffect(() => {
    isLeft.current = false;
    return () => {
      isLeft.current = true;
    };
  }, []);
  useEffect(() => {
    if (loading) return;
    if (project !== undefined) setNotRemovedWhileAsking(null);
    // What held the focus, a list's heading or the button that added to it, goes with the lists.
    if (error !== undefined && changedSinceLoaded.current && !isAsking) {
      focusOn(pageHeading());
    }
    changedSinceLoaded.current = false;
  }, [loading, project, error, isAsking]);
  useEffect(() => {
    if (isAsking) return;
    const next = focusedNext.current;
    focusedNext.current = null;
    if (next !== null) focusOn(next());
  }, [isAsking]);

  const headingOf = (list: List): HTMLElement | null =>
    sections.current[list]?.querySelector('h2') ?? null;

  const update = (list: List, change: Partial<ListState>): void => {
    setStates(before => ({...before, [list]: {...before[list], ...change}}));
  };

  /**
   * Asks the server for one change to a list, then for the project as it now is.
   * Says whether the change was made while the page was still shown.
   */
  const change = async (
    list: List,
    ask: Change,
    done: ItemSaid,
    refused: (problem: string) => Partial<ListState>
  ): Promise<boolean> => {
    update(list, {changing: true, ...NOTHING_SAID});
    try {
      await ask(api, id, done.item);
    } catch (failure) {
      update(list, {changing: false, ...refused(problemText(failure))});
      return false;
    }
    if (isLeft.current) return false;
    update(list, {changing: false, changed: done});
    changedSinceLoaded.current = true;
    asked.again();
    return true;
  };

  const add = async (list: List): Promise<void> => {
    const {changing, typed} = states[list];
    if (changing) return;
    const {fits, doesNotFit, adding} = KINDS[list];
    const item = typed.trim();
    if (!fits(item)) {
      update(list, {...NOTHING_SAID, notAdded: doesNotFit});
      return;
    }
    const added = await change(
      list,
      adding,
      {item, words: 'was added to this project.'},
      notAdded => ({notAdded})
    );
    if (added) update(list, {typed: ''});
  };

  const remove = async (list: List, item: string): Promise<void> => {
    const removed = await change(
      list,
      KINDS[list].removing,
      {item, words: 'was removed from this project.'},
      notRemoved => ({notRemoved})
    );
    // The button that held the focus goes with the item it removed.
    if (removed) focusOn(headingOf(list));
  };

  const answered = (confirmed: boolean): void => {
    if (asking === null) return;
    const {list, item, opener} = asking;
    setAsking(null);
    if (project === undefined) {
      // The lists went while the dialog asked, and what the page said of the project can no longer be trusted,
      // so nothing is removed.
      setTimesTold(timesTold + 1);
      if (confirmed) {
        setNotRemovedWhileAsking({
          item,
          words: 'was not removed: the project could not be loaded again.',
        });
      }
      focusedNext.current = pageHeading;
      return;
    }
    // The row's menu button goes with its row.
    focusedNext.current = () =>
      opener?.isConnected === true ? opener : headingOf(list);
    if (confirmed) void remove(list, item);
  };

  const changes = LISTS.map(list => states[list].changed).filter(
    said => said !== null
  );

  return (
    <PageFrame
      title={project === undefined ? 'Project' : `Project ${project.name}`}
      lead={whoSeesWhatByKeys(way) ?? undefined}
      help={
        <div className="flex flex-col gap-2">
          {LISTS.map(list => (
            <p key={list}>{KINDS[list].about(way)}</p>
          ))}
        </div>
      }
      actions={
        project !== undefined && (
          <ButtonLink
            href={ticketsOfProjectPageOf(TICKETS, id)}
            variant="outline"
            size="lg"
          >
            <TicketIcon aria-hidden />
            Tickets of this project
          </ButtonLink>
        )
      }
    >
      {error !== undefined ? (
        <div className="flex flex-col items-start gap-3">
          <Problem key={timesTold}>{error.message}</Problem>
          <Done>
            {changes.length > 0 &&
              changes.map(said => (
                <ItemSentence key={`${said.item} ${said.words}`} said={said} />
              ))}
          </Done>
          <div role="status">
            {notRemovedWhileAsking !== null && (
              <Notice tone="caution">
                <ItemSentence said={notRemovedWhileAsking} />
              </Notice>
            )}
          </div>
          <Button
            ref={tryAgainButton}
            variant="outline"
            size="lg"
            onClick={tryAgain}
          >
            Try again
          </Button>
        </div>
      ) : project === undefined ? (
        <Loading text="Loading the project…" />
      ) : (
        <>
          {LISTS.map(list => (
            <div
              key={list}
              ref={shown => {
                sections.current[list] = shown;
              }}
            >
              <ListSection
                kind={KINDS[list]}
                items={project[list]}
                state={states[list]}
                administrator={mayChangeProjects(caller)}
                way={way}
                onChange={changed => {
                  update(list, changed);
                }}
                onAdd={() => {
                  void add(list);
                }}
                onRemove={(item, opener) => {
                  if (isAsking || states[list].changing) return;
                  setAsking({list, item, opener});
                }}
              />
            </div>
          ))}
          <LatestRunsSection runs={project.latestRuns} role={caller?.role} />
        </>
      )}
      <AskingDialog
        asking={
          asking === null
            ? null
            : {
                title: 'Remove',
                name: asking.item,
                identifier: true,
                sentences: 'will be removed from this project.',
                confirm: 'Remove',
              }
        }
        onAnswer={answered}
      />
    </PageFrame>
  );
}
