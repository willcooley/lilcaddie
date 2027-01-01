import {
  Button,
  Card,
  CardDescription,
  CardHeader,
  Empty,
  Section,
  ToneBadge,
} from '@lilcaddie/ui';
import {FolderKanbanIcon, PlusIcon} from 'lucide-react';
import {useEffect, useRef, useState, type ReactElement} from 'react';
import {flushSync} from 'react-dom';

import {problemText, type Project, type Way} from '../../api/clubhouse_api.js';
import {
  BusyButton,
  Done,
  Field,
  Identifier,
  PageFrame,
  Shown,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse, useStanding} from '../../hooks/clubhouse.js';
import {IN_NO_PROJECT} from '../../lib/role_words.js';
import {projectPageOf} from '../../routing/addresses.js';
import {LatestRuns} from '../runs/run_parts.js';

import {
  mayChangeProjects,
  onlyAdministratorsSeeTheRest,
  projectsLimit,
  whoSeesWhatByKeys,
} from './project_rules.js';

const MADE_NOT_LOADED_AGAIN =
  'The project was made, but the list could not be loaded again.';

/** The most characters a project's name has, as the server limits it. */
const LONGEST_PROJECT_NAME = 100;
const NOT_A_PROJECT_NAME = `A name has 1 to ${LONGEST_PROJECT_NAME} characters.`;

const ATTENTION_TONES = {
  'a run is waiting for a person': 'caution',
  'a run failed': 'danger',
  'a run could not be verified': 'danger',
} as const satisfies Readonly<Record<Project['attention'][number], string>>;

/** What a project is, saying who sees what only where projects limit it. */
const whatAProjectIs = (limits: boolean): string =>
  `A project lists repositories and names people.${limits ? ' Those people see the checkouts of those repositories, and of no others.' : ''}`;

/** How many people a project names, in words. */
const peopleCounted = ({people}: Project): string =>
  people.length === 1 ? '1 person' : `${people.length} people`;

function ProjectCard({project}: {readonly project: Project}): ReactElement {
  const {id, name, attention, repositories, latestRuns} = project;
  return (
    <Card className="h-full">
      <CardHeader>
        <h2 className="text-base leading-snug font-semibold break-words">
          <a
            href={projectPageOf(id)}
            className="rounded-sm underline-offset-4 outline-ring hover:underline focus-visible:outline-2"
          >
            {name}
          </a>
        </h2>
        <CardDescription>{peopleCounted(project)}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-3 px-(--card-spacing)">
        {attention.length > 0 && (
          <p className="flex flex-wrap items-center gap-1.5">
            Needs attention:{' '}
            {attention.map(reason => (
              <ToneBadge key={reason} tone={ATTENTION_TONES[reason]}>
                {reason}
              </ToneBadge>
            ))}
          </p>
        )}
        <p>
          <span className="text-muted-foreground">Repositories:</span>{' '}
          {repositories.length === 0
            ? 'none yet'
            : repositories.map((repository, at) => (
                <span key={repository}>
                  {at > 0 && ', '}
                  <Identifier>{repository}</Identifier>
                </span>
              ))}
        </p>
      </div>
      <div className="mt-auto border-t border-border px-(--card-spacing) pt-(--card-spacing)">
        {latestRuns.length > 0 ? (
          <LatestRuns runs={latestRuns} />
        ) : (
          <p className="text-muted-foreground">No run received yet.</p>
        )}
      </div>
    </Card>
  );
}

function NoProject({
  administrator,
  way,
}: {
  readonly administrator: boolean;
  readonly way: Way | null;
}): ReactElement {
  const administratorsAlone = onlyAdministratorsSeeTheRest(way)
    ? ', so only administrators see any checkout'
    : '';
  return (
    <Section>
      <Empty
        icon={<FolderKanbanIcon aria-hidden />}
        title={
          administrator
            ? `No project is made yet${administratorsAlone}.`
            : IN_NO_PROJECT
        }
      >
        <p>{whatAProjectIs(projectsLimit(way))}</p>
        {administrator && (
          <p className="mt-2">
            Make the first project, then add its repositories and its people on
            its page.
          </p>
        )}
      </Empty>
    </Section>
  );
}

export function ProjectsPage(): ReactElement {
  const {api} = useClubhouse();
  const {caller, way} = useStanding();
  const madeSinceLoaded = useRef(false);
  const asked = useAsked('projects', async () => {
    try {
      const {projects} = await api.projects();
      madeSinceLoaded.current = false;
      return projects;
    } catch (error) {
      if (!madeSinceLoaded.current) throw error;
      throw new Error(MADE_NOT_LOADED_AGAIN, {cause: error});
    }
  });
  const [formShown, setFormShown] = useState(false);
  const [name, setName] = useState('');
  const [making, setMaking] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const isLeft = useRef(false);
  useEffect(() => {
    isLeft.current = false;
    return () => {
      isLeft.current = true;
    };
  }, []);

  const administrator = mayChangeProjects(caller);
  const mayMake = administrator && asked.value !== undefined;

  const make = async (): Promise<void> => {
    if (making) return;
    const wanted = name.trim();
    setRefusal(null);
    setMade(null);
    if (wanted.length === 0 || wanted.length > LONGEST_PROJECT_NAME) {
      setRefusal(NOT_A_PROJECT_NAME);
      return;
    }
    setMaking(true);
    try {
      const project = await api.makeProject(wanted);
      if (isLeft.current) return;
      setMade(`${project.name} was made.`);
      setName('');
      madeSinceLoaded.current = true;
      asked.again();
    } catch (error) {
      setRefusal(problemText(error));
    } finally {
      setMaking(false);
    }
  };

  return (
    <PageFrame
      title="Projects"
      lead={whoSeesWhatByKeys(way) ?? undefined}
      help={whatAProjectIs(projectsLimit(way))}
      actions={
        mayMake && (
          <Button
            size="lg"
            variant={formShown ? 'outline' : 'default'}
            aria-expanded={formShown}
            onClick={() => {
              flushSync(() => {
                setFormShown(!formShown);
              });
              field.current?.focus();
            }}
          >
            <PlusIcon aria-hidden />
            Make a project
          </Button>
        )
      }
    >
      {mayMake && formShown && (
        <Section title="New project">
          <form
            noValidate
            className="flex max-w-md flex-col items-start gap-4"
            onSubmit={submitted => {
              submitted.preventDefault();
              void make();
            }}
          >
            <Field
              ref={field}
              label="Name"
              name="name"
              autoComplete="off"
              required
              className="w-full"
              value={name}
              refusal={refusal}
              onChange={typed => {
                setName(typed.target.value);
              }}
            />
            <BusyButton type="submit" size="lg" busy={making}>
              Make the project
            </BusyButton>
          </form>
        </Section>
      )}
      <Done>{made}</Done>
      <Shown asked={asked} loading="Loading the projects…">
        {projects =>
          projects.length === 0 ? (
            <NoProject administrator={administrator} way={way} />
          ) : (
            <ul aria-label="Projects" className="grid gap-4 lg:grid-cols-2">
              {projects.map(project => (
                <li key={project.id} className="min-w-0">
                  <ProjectCard project={project} />
                </li>
              ))}
            </ul>
          )
        }
      </Shown>
    </PageFrame>
  );
}
