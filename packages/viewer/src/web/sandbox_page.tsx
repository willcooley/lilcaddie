import {ContainerIcon, LoaderCircleIcon} from 'lucide-react';
import {
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import type {
  SandboxAsk,
  SandboxContainerView,
  SandboxHeldView,
  SandboxPlanView,
  SandboxView,
} from '../api.js';
import {useActing} from './acting.js';
import {actOnSandbox, planSandbox} from './client.js';
import {
  CommandLine,
  Details,
  Empty,
  Metric,
  Metrics,
  Notice,
  Page,
  PageHeader,
  Row,
  RowList,
  Section,
  ToneBadge,
} from './kit.js';
import {whenWords} from './plain.js';
import {
  CLEAR_AGES,
  CLEAR_EXTRAS,
  KIND_HOLDS,
  KIND_WORDS,
  bytesWords,
  clearAsk,
  commandOf,
  freedWords,
  idleHelpers,
  memoryShare,
  sandboxSentence,
} from './sandbox_figures.js';
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Label,
  NativeSelect,
  NativeSelectOption,
} from './ui/index.js';

interface TidyWords {
  readonly title: string;
  readonly says: string;
  readonly button: string;
  readonly nothing: string;
}

const STOP_WORDS: TidyWords = {
  title: 'Stop and remove this?',
  says: 'The container is stopped and removed, which gives back the memory it uses.',
  button: 'Stop',
  nothing: 'It is no longer here: there is nothing to stop.',
};

const FREE_WORDS: TidyWords = {
  title: 'Free memory?',
  says: 'Every helper container that is running is stopped. Nothing is lost: the next lilcaddie command in a repository starts its helper again. Runs are left alone.',
  button: 'Stop the helpers',
  nothing: 'No helper container is running now.',
};

const CLEAR_WORDS: TidyWords = {
  title: 'Clean up what the sandbox left behind?',
  says: 'Old runs, their proxies and their networks are removed. The login, the images, helper containers and every repository’s record are never removed from here.',
  button: 'Remove',
  nothing: 'There is nothing that old to remove.',
};

interface TidyProps {
  readonly words: TidyWords;
  readonly ask: SandboxAsk;
  /** The choices that change the ask, for a clean-up; a stop has none. */
  readonly choices?: ReactNode;
  readonly onClose: () => void;
  readonly onDone: () => void;
}

/**
 * Lists what an ask would stop or remove, as the viewer plans it now, and
 * carries out exactly that list when confirmed.
 */
function Tidy({words, ask, choices, onClose, onDone}: TidyProps): ReactElement {
  const [plan, setPlan] = useState<SandboxPlanView | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const asked = JSON.stringify(ask);

  useEffect(() => {
    let current = true;
    setPlan(null);
    setProblem(null);
    planSandbox(ask)
      .then(next => {
        if (current) setPlan(next);
      })
      .catch((error: unknown) => {
        if (current) {
          setProblem(error instanceof Error ? error.message : String(error));
        }
      });
    return () => {
      current = false;
    };
    // The ask is compared by what it says: a new object that asks the same is not a new ask.
  }, [asked]);

  const go = (): void => {
    if (plan === null) return;
    setWorking(true);
    setProblem(null);
    actOnSandbox(ask, plan.digest)
      .then(answer => {
        setSaid(answer);
        onDone();
      })
      .catch((error: unknown) => {
        setProblem(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        setWorking(false);
      });
  };

  const steps = plan?.steps ?? [];
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !working) onClose();
      }}
    >
      <DialogContent
        role="alertdialog"
        showCloseButton={false}
        className="sm:max-w-xl sm:p-6"
      >
        <DialogTitle className="text-lg">{words.title}</DialogTitle>
        {said !== null ? (
          <p
            role="status"
            className="text-sm break-words whitespace-pre-line text-secondary-foreground"
          >
            {said}
          </p>
        ) : (
          <>
            <p className="text-sm text-secondary-foreground">{words.says}</p>
            {choices}
            {plan === null && problem === null && (
              <p className="text-sm text-muted-foreground">
                Asking Docker what this comes to…
              </p>
            )}
            {plan !== null && steps.length === 0 && (
              <p className="text-sm font-medium text-foreground">
                {words.nothing}
              </p>
            )}
            {steps.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium text-foreground">
                  {steps.length === 1
                    ? 'This one thing goes'
                    : `These ${steps.length} things go`}
                  , freeing about {freedWords(steps)} of disk:
                </p>
                <ul className="flex flex-col gap-1.5 rounded-lg bg-background p-3 ring-1 ring-border">
                  {steps.map(step => (
                    <li
                      key={step.what}
                      className="text-sm break-words text-secondary-foreground"
                    >
                      {step.what}.
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {plan !== null && plan.kept.length > 0 && (
              <Details summary={`What stays (${plan.kept.length})`}>
                <ul className="mt-1 flex flex-col gap-1.5">
                  {plan.kept.map(line => (
                    <li
                      key={line}
                      className="text-sm break-words text-muted-foreground"
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </Details>
            )}
            {steps.length > 0 && (
              <p className="text-sm text-muted-foreground">
                The same as running{' '}
                <code className="font-mono text-sm break-all text-secondary-foreground">
                  {commandOf(ask)}
                </code>{' '}
                in a terminal. It cannot be undone.
              </p>
            )}
          </>
        )}
        {problem !== null && (
          <p
            role="alert"
            className="text-sm break-words whitespace-pre-line text-destructive"
          >
            {problem}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {said !== null ? (
            <Button onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button variant="outline" disabled={working} onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                aria-busy={working}
                disabled={working || steps.length === 0}
                onClick={go}
              >
                {working && (
                  <LoaderCircleIcon className="animate-spin" aria-hidden />
                )}
                {words.button}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CleanUp({
  onClose,
  onDone,
}: {
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const [hours, setHours] = useState(String(CLEAR_AGES[1].hours));
  const [extra, setExtra] = useState<string>(CLEAR_EXTRAS[0].id);
  const hoursId = useId();
  const extraId = useId();
  return (
    <Tidy
      words={CLEAR_WORDS}
      ask={clearAsk(hours, extra)}
      onClose={onClose}
      onDone={onDone}
      choices={
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={hoursId}>Remove what is</Label>
            <NativeSelect
              id={hoursId}
              size="sm"
              className="w-full"
              value={hours}
              onChange={event => {
                setHours(event.target.value);
              }}
            >
              {CLEAR_AGES.map(age => (
                <NativeSelectOption key={age.hours} value={String(age.hours)}>
                  {age.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={extraId}>And also remove</Label>
            <NativeSelect
              id={extraId}
              size="sm"
              className="w-full"
              aria-describedby={`${extraId}-hint`}
              value={extra}
              onChange={event => {
                setExtra(event.target.value);
              }}
            >
              {CLEAR_EXTRAS.map(more => (
                <NativeSelectOption key={more.id} value={more.id}>
                  {more.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <p id={`${extraId}-hint`} className="text-sm text-muted-foreground">
              A kept copy may hold work that was not brought back. The build
              cache belongs to every image built on this machine.
            </p>
          </div>
        </div>
      }
    />
  );
}

function MemoryBar({share}: {readonly share: number}): ReactElement {
  return (
    <span
      role="img"
      aria-label={`${share}% of the memory Docker may use`}
      className="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-rule"
    >
      <span
        className="block h-full rounded-full bg-proceed"
        style={{width: `${Math.max(share, 1)}%`}}
      />
    </span>
  );
}

function ContainerRow({
  container,
  now,
  onStop,
}: {
  readonly container: SandboxContainerView;
  readonly now: string;
  readonly onStop: (() => void) | null;
}): ReactElement {
  return (
    <Row>
      <span className="shrink-0 sm:w-28">
        <ToneBadge tone={container.running ? 'proceed' : 'unlit'}>
          {container.running ? 'Running' : 'Stopped'}
        </ToneBadge>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span
          className="text-md font-semibold break-words text-foreground"
          title={KIND_HOLDS[container.kind]}
        >
          {KIND_WORDS[container.kind]}
        </span>
        <code className="font-mono text-xs break-all text-muted-foreground">
          {container.name}
        </code>
        <span className="text-sm break-words text-muted-foreground">
          {container.startedAt === null
            ? 'Docker did not say when it started'
            : `Started ${whenWords(container.startedAt, now)}`}
          {container.repository !== null && (
            <>
              {' · repository '}
              <code className="font-mono text-xs">{container.repository}</code>
            </>
          )}
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground tabular-nums sm:w-56 sm:shrink-0 sm:text-right">
        <span className="font-medium text-foreground">
          {container.running
            ? `${bytesWords(container.memoryBytes)} of memory`
            : 'Uses no memory'}
        </span>
        <span>
          {container.running && container.cpuPercent !== null
            ? `${container.cpuPercent.toFixed(1)}% of a processor · `
            : ''}
          {bytesWords(container.diskBytes)} on disk
        </span>
      </span>
      {onStop !== null && (
        <span className="shrink-0">
          <Button variant="destructive" size="sm" onClick={onStop}>
            {container.running ? 'Stop' : 'Remove'}
          </Button>
        </span>
      )}
    </Row>
  );
}

function HeldRow({held}: {readonly held: SandboxHeldView}): ReactElement {
  return (
    <Row>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <code className="font-mono text-sm break-all text-foreground">
          {held.name}
        </code>
        <span className="text-sm break-words text-muted-foreground">
          {held.note}
        </span>
      </span>
      <span className="shrink-0 text-sm font-medium text-foreground tabular-nums sm:w-32 sm:text-right">
        {held.complete ? '' : 'about '}
        {bytesWords(held.bytes)}
      </span>
    </Row>
  );
}

// The names are fixed when the dialog opens: the page reads again behind it.
type Asking =
  | {
      readonly what: 'stop';
      readonly names: readonly string[];
      readonly words: TidyWords;
    }
  | {readonly what: 'clear'};

export interface SandboxPageProps {
  readonly sandbox: SandboxView;
  /** Called once something was stopped or removed, so the page reads again. */
  readonly onChanged: () => void;
}

export function SandboxPage({
  sandbox,
  onChanged,
}: SandboxPageProps): ReactElement {
  const acting = useActing() !== null;
  const [asking, setAsking] = useState<Asking | null>(null);
  const close = (): void => {
    setAsking(null);
  };

  if (!sandbox.available || sandbox.problem !== null) {
    return (
      <Page>
        <PageHeader
          title="Sandbox"
          lead="The containers lilcaddie runs agents in, the memory they use, and what they hold on disk."
        />
        {sandbox.problem !== null ? (
          <Notice tone="caution">
            <p className="font-medium text-foreground">
              Docker did not answer.
            </p>
            <p className="mt-1 whitespace-pre-line">{sandbox.problem}</p>
          </Notice>
        ) : (
          <Empty
            title="Not available in this viewer"
            icon={<ContainerIcon className="size-6" aria-hidden />}
          >
            This viewer has no way to ask Docker. Start{' '}
            <code className="font-mono text-sm">lilcaddie view</code> on the
            machine Docker runs on, outside the sandbox.
          </Empty>
        )}
      </Page>
    );
  }

  const running = sandbox.containers.filter(container => container.running);
  const helpers = idleHelpers(sandbox.containers);
  const share = memoryShare(sandbox);
  const leftovers = sandbox.containers.length + sandbox.held.length > 0;

  return (
    <Page>
      <PageHeader
        title="Sandbox"
        lead={sandboxSentence(sandbox)}
        actions={
          acting ? (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={!leftovers}
                onClick={() => {
                  setAsking({what: 'clear'});
                }}
              >
                Clean up…
              </Button>
              <Button
                size="sm"
                disabled={helpers.length === 0}
                onClick={() => {
                  setAsking({what: 'stop', names: helpers, words: FREE_WORDS});
                }}
              >
                Free memory
              </Button>
            </>
          ) : undefined
        }
      />
      <Metrics columns={4}>
        <Metric
          label="Memory in use"
          value={bytesWords(sandbox.memory.usedBytes)}
          note={
            sandbox.memory.totalBytes === null
              ? 'By the sandbox’s running containers'
              : `Of the ${bytesWords(sandbox.memory.totalBytes)} Docker may use`
          }
        />
        <Metric
          label="Running"
          value={running.length}
          note={
            sandbox.containers.length === running.length
              ? 'Containers'
              : `Of ${sandbox.containers.length} containers here`
          }
        />
        <Metric
          label="On disk"
          value={bytesWords(sandbox.diskBytes)}
          note="Images, records, copies, logs and Docker’s build cache"
        />
        <Metric
          label="Other containers"
          value={sandbox.memory.others}
          note={
            sandbox.memory.others === 0
              ? 'Nothing else is running in Docker'
              : `Not lilcaddie’s, using ${bytesWords(sandbox.memory.othersBytes)}. Never touched from here`
          }
        />
      </Metrics>
      {share !== null && running.length > 0 && (
        <p className="text-sm text-muted-foreground">
          The sandbox’s containers use{' '}
          {share === 0 ? 'less than 1%' : `${share}%`} of the memory Docker may
          use.
          <MemoryBar share={share} />
        </p>
      )}

      <Section
        flush
        title="Containers"
        description="Each container the sandbox started that is still on this machine, with what it uses now."
      >
        {sandbox.containers.length === 0 ? (
          <Empty
            title="No container is here"
            icon={<ContainerIcon className="size-6" aria-hidden />}
          >
            A container shows here while a sandbox run or a repository’s helper
            is going, and afterwards if it was left behind.
          </Empty>
        ) : (
          <RowList label="Containers">
            {sandbox.containers.map(container => (
              <ContainerRow
                key={container.name}
                container={container}
                now={sandbox.now}
                onStop={
                  acting
                    ? () => {
                        setAsking({
                          what: 'stop',
                          names: [container.name],
                          words: STOP_WORDS,
                        });
                      }
                    : null
                }
              />
            ))}
          </RowList>
        )}
      </Section>

      <Section
        flush
        title="On disk"
        description="What the sandbox keeps between runs, the largest first."
      >
        {sandbox.held.length === 0 ? (
          <Empty title="Nothing is kept on disk" />
        ) : (
          <RowList label="On disk">
            {sandbox.held.map(held => (
              <HeldRow key={`${held.kind}\n${held.name}`} held={held} />
            ))}
          </RowList>
        )}
      </Section>

      {!acting && (
        <Section
          title="To free memory or disk"
          description="This viewer only shows. These do it from a terminal."
        >
          <div className="flex flex-col gap-3">
            <p className="flex min-w-0 flex-col gap-1.5 text-sm text-secondary-foreground sm:flex-row sm:items-center sm:gap-2">
              <span className="shrink-0">Stop this repository’s helper:</span>
              <CommandLine text="lilcaddie sandbox stop" />
            </p>
            <p className="flex min-w-0 flex-col gap-1.5 text-sm text-secondary-foreground sm:flex-row sm:items-center sm:gap-2">
              <span className="shrink-0">List what old runs left behind:</span>
              <CommandLine text="lilcaddie sandbox clear" />
            </p>
          </div>
        </Section>
      )}

      <p className="max-w-2xl text-sm text-muted-foreground">
        Memory is read from Docker every few seconds; sizes on disk are measured
        again every quarter of a minute. On Windows and macOS Docker runs in a
        virtual machine of its own: it hands memory back to the system some time
        after a container stops, and its disk file does not shrink by itself
        when space is freed inside it.
      </p>

      {asking?.what === 'stop' && (
        <Tidy
          words={asking.words}
          ask={{action: 'stop', names: [...asking.names]}}
          onClose={close}
          onDone={onChanged}
        />
      )}
      {asking?.what === 'clear' && (
        <CleanUp onClose={close} onDone={onChanged} />
      )}
    </Page>
  );
}
