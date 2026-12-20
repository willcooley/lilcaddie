import {LoaderCircleIcon} from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import type {ActingView, ResidueView} from '../api.js';
import {
  ACTION_WORDS,
  mayApprove,
  runApprovedBy,
  type ShownAction,
} from './actions.js';
import {act, readResidueForApproval} from './client.js';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
} from './ui/index.js';

/** What a page needs in order to offer a button beside a command. */
export interface Acting {
  readonly view: ActingView;
  /** Called once an action has been done, so the page reads again. */
  readonly done: () => void;
  /** The held decisions of a run as the page last showed them: approving the run approves these and refuses any other. */
  readonly held: (runId: string) => readonly string[];
}

const ACTING = createContext<Acting | null>(null);

export function ActingProvider({
  value,
  children,
}: {
  readonly value: Acting | null;
  readonly children: ReactNode;
}): ReactElement {
  return <ACTING.Provider value={value}>{children}</ACTING.Provider>;
}

/** Whether this viewer's buttons are on. */
export function useActing(): Acting | null {
  const acting = useContext(ACTING);
  return acting?.view.enabled === true ? acting : null;
}

/** How long the dialog waits for a run's residue before saying it did not come. */
const RESIDUE_WAIT_MS = 15_000;

/** What the dialog says where the run's residue could not be read: the viewer refuses the approval too. */
const NOT_APPROVABLE =
  'This run cannot be approved until its record is repaired: what it rested on could not be read.';

function problemOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The residue the dialog read, and whether reading it failed. */
interface ResidueRead {
  /** Null until it has come, and for an action that approves no run. */
  readonly residue: ResidueView | null;
  readonly failed: boolean;
}

/**
 * What the run an action approves rested on, read when the dialog opens. The
 * read is aborted when the dialog closes.
 */
function useResidue(
  runId: string | null,
  refuse: (problem: string) => void
): ResidueRead {
  const [residue, setResidue] = useState<ResidueView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (runId === null) return;
    const closed = new AbortController();
    readResidueForApproval(runId, RESIDUE_WAIT_MS, closed.signal)
      .then(read => {
        if (!closed.signal.aborted) setResidue(read);
      })
      .catch((error: unknown) => {
        if (closed.signal.aborted) return;
        setFailed(true);
        refuse(problemOf(error));
      });
    return () => {
      closed.abort();
    };
  }, [runId, refuse]);
  return {residue, failed};
}

interface AskProps {
  readonly shown: ShownAction;
  readonly command: string;
  readonly acting: Acting;
  readonly onClose: () => void;
}

function Ask({shown, command, acting, onClose}: AskProps): ReactElement {
  const words = ACTION_WORDS[shown.action];
  const signs = shown.action !== 'trust' && acting.view.passphrase;
  const noteId = useId();
  const passphraseId = useId();
  const [note, setNote] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const runId = runApprovedBy(shown);
  const {residue, failed} = useResidue(runId, setProblem);
  const reading = runId !== null && residue === null && !failed;
  const unreadable = residue?.readable === false;
  const said = problem ?? (unreadable ? NOT_APPROVABLE : null);

  const go = (): void => {
    setWorking(true);
    setProblem(null);
    void act({
      action: shown.action,
      ...(shown.target === null ? {} : {target: shown.target}),
      ...(note === '' ? {} : {note}),
      ...(signs ? {passphrase} : {}),
      ...(shown.action === 'trust' && acting.view.trust !== null
        ? {digest: acting.view.trust.digest}
        : {}),
      ...(shown.action === 'approve' && shown.target !== null
        ? {decisions: [...acting.held(shown.target)]}
        : {}),
    })
      .then(() => {
        // The page reads again and shows what changed: that is the answer.
        acting.done();
        onClose();
      })
      .catch((error: unknown) => {
        setProblem(problemOf(error));
      })
      .finally(() => {
        setWorking(false);
      });
  };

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
        className="sm:p-6"
      >
        <DialogTitle className="text-lg">{words.title}</DialogTitle>
        <DialogDescription className="text-secondary-foreground">
          {words.says}
        </DialogDescription>
        <p className="text-sm text-muted-foreground">
          The same as running{' '}
          <code className="font-mono text-sm break-all text-secondary-foreground">
            {command}
          </code>{' '}
          in a terminal.
        </p>
        {words.note !== null && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={noteId}>{words.note}</Label>
            <Input
              id={noteId}
              value={note}
              onChange={event => {
                setNote(event.target.value);
              }}
              disabled={working}
            />
          </div>
        )}
        {signs && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={passphraseId}>
              Passphrase for your signing key
            </Label>
            <Input
              id={passphraseId}
              type="password"
              autoComplete="off"
              aria-describedby={`${passphraseId}-hint`}
              value={passphrase}
              onChange={event => {
                setPassphrase(event.target.value);
              }}
              disabled={working}
            />
            <p
              id={`${passphraseId}-hint`}
              className="text-sm text-muted-foreground"
            >
              It is sent to the viewer on this machine, used once to sign, and
              not kept.
            </p>
          </div>
        )}
        {runId !== null && !failed && (
          <section
            aria-label="What the run rested on"
            aria-busy={reading}
            tabIndex={0}
            className="max-h-60 overflow-y-auto rounded-lg bg-muted/40 px-3 py-2 ring-1 ring-border ring-inset"
          >
            {reading && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircleIcon className="size-4 animate-spin" aria-hidden />
                Reading what the run rested on…
              </p>
            )}
            {residue?.entries.map((line, index) => (
              <p
                key={index}
                className="min-h-5 font-mono text-sm break-words whitespace-pre-wrap text-secondary-foreground"
              >
                {line}
              </p>
            ))}
          </section>
        )}
        {said !== null && (
          <p
            role="alert"
            className="text-sm break-words whitespace-pre-line text-destructive"
          >
            {said}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={working} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={words.danger ? 'destructive' : 'default'}
            aria-busy={working}
            disabled={
              working ||
              (signs && passphrase === '') ||
              !mayApprove(shown, residue)
            }
            onClick={go}
          >
            {working && (
              <LoaderCircleIcon className="animate-spin" aria-hidden />
            )}
            {words.button}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The button beside a shown command that does what the command would. It
 * asks first, in a dialog, and is drawn only where this viewer acts.
 */
export function ActButton({
  shown,
  command,
}: {
  readonly shown: ShownAction;
  readonly command: string;
}): ReactElement | null {
  const acting = useActing();
  const [asking, setAsking] = useState(false);
  if (acting === null) return null;
  const words = ACTION_WORDS[shown.action];
  return (
    <>
      <Button
        variant={words.danger ? 'destructive' : 'default'}
        size="sm"
        onClick={() => {
          setAsking(true);
        }}
      >
        {words.button}
      </Button>
      {asking && (
        <Ask
          shown={shown}
          command={command}
          acting={acting}
          onClose={() => {
            setAsking(false);
          }}
        />
      )}
    </>
  );
}
