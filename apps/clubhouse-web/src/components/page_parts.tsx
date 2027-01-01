/** What the pages are put together from, beside the kit: each part here says or asks something the same way on every page. */
import {
  Button,
  type ButtonProps,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
  Notice,
  Page,
  PageHeader,
  Section,
  cx,
} from '@lilcaddie/ui';
import {CircleHelpIcon, LoaderCircleIcon} from 'lucide-react';
import {
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';

import type {Asked} from '../hooks/asked.js';
import {useClubhouse} from '../hooks/clubhouse.js';
import {pageHeading, useAgainFocusing} from '../hooks/heading_focus.js';
import {BROUGHT_BY} from '../hooks/keep_up.js';
import {whenWords} from '../lib/when.js';

/** A page: its heading, what may be done on it, what it holds, and behind Help what its terms mean. */
export function PageFrame({
  title,
  lead,
  help,
  actions,
  wide = false,
  children,
}: {
  readonly title: ReactNode;
  readonly lead?: ReactNode;
  readonly help?: ReactNode;
  readonly actions?: ReactNode;
  readonly wide?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const [helping, setHelping] = useState(false);
  const explanation = useId();
  return (
    <Page wide={wide}>
      <PageHeader
        title={title}
        {...(lead === undefined ? {} : {lead})}
        {...(help === undefined && actions === undefined
          ? {}
          : {
              actions: (
                <>
                  {help !== undefined && (
                    <Button
                      variant="ghost"
                      size="lg"
                      aria-expanded={helping}
                      aria-controls={explanation}
                      onClick={() => {
                        setHelping(!helping);
                      }}
                    >
                      <CircleHelpIcon aria-hidden />
                      Help
                    </Button>
                  )}
                  {actions}
                </>
              ),
            })}
      >
        {help !== undefined && (
          <div
            id={explanation}
            hidden={!helping}
            className="max-w-2xl rounded-lg bg-secondary px-4 py-3 text-sm text-secondary-foreground"
          >
            {help}
          </div>
        )}
      </PageHeader>
      {children}
    </Page>
  );
}

/** A page that asks for one thing: a narrow card in the middle, with the page's heading in it. */
export function NarrowPage({
  title,
  lead,
  after,
  children,
}: {
  readonly title: string;
  readonly lead?: string;
  /** What stands below the card. */
  readonly after?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Page className="max-w-md sm:pt-12 lg:px-6 lg:pt-16">
      <Section>
        <div className="flex flex-col gap-5">
          <PageHeader title={title} {...(lead === undefined ? {} : {lead})} />
          {children}
        </div>
      </Section>
      {after}
    </Page>
  );
}

/** What went wrong, said at once to whoever listens to the page. */
export function Problem({
  id,
  children,
}: {
  readonly id?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div role="alert" id={id}>
      <Notice tone="danger">{children}</Notice>
    </div>
  );
}

/** What was done, said once it is; keep it on the page while it says nothing, so that what it says next is heard. */
export function Done({children}: {readonly children: ReactNode}): ReactElement {
  const saysNothing =
    children === null || children === undefined || children === false;
  return (
    <div role="status" className={cx(saysNothing && 'sr-only')}>
      {!saysNothing && <Notice tone="proceed">{children}</Notice>}
    </div>
  );
}

/** Something that is not as it should be, and may mend by itself; keep it on the page while it says nothing, as {@link Done}. */
export function Caution({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div role="status" className={cx(children === null && 'sr-only')}>
      {children !== null && <Notice tone="caution">{children}</Notice>}
    </div>
  );
}

/** Says since when a page that keeps up shows what it does, where the server could not be asked again. Keep it on the page, as {@link Done}. */
export function NotUpToDate({
  what = 'This page',
  since,
}: {
  readonly what?: string;
  /** What {@link Asked.behindSince} says. */
  readonly since: number | null;
}): ReactElement {
  const {api} = useClubhouse();
  const at = since === null ? null : api.clock.timeAt(since);
  return (
    <Caution>
      {since === null ? null : (
        <>
          {what} could not be brought up to date. It shows how things stood
          {at === null ? (
            ' before'
          ) : (
            <>
              {' '}
              at <When at={at} />
            </>
          )}
          , and goes on trying.
        </>
      )}
    </Caution>
  );
}

export function Loading({text}: {readonly text: string}): ReactElement {
  return (
    <p
      role="status"
      className="flex items-center gap-2.5 py-6 text-sm text-muted-foreground"
    >
      <LoaderCircleIcon
        aria-hidden
        className="size-4 animate-spin text-primary"
      />
      {text}
    </p>
  );
}

/** What a page asked for once it came; until then that it is on its way, or why it did not come and a way to ask again. */
export function Shown<T>({
  asked,
  loading,
  children,
}: {
  readonly asked: Asked<T>;
  /** What is said while it is on its way, as "Loading the tickets…". */
  readonly loading: string;
  readonly children: (value: T) => ReactNode;
}): ReactElement {
  const button = useRef<HTMLButtonElement>(null);
  const tryAgain = useAgainFocusing(asked, pageHeading, () => button.current);
  if (asked.error !== undefined) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Problem>{asked.error.message}</Problem>
        <Button ref={button} variant="outline" size="lg" onClick={tryAgain}>
          Try again
        </Button>
      </div>
    );
  }
  if (asked.value === undefined) return <Loading text={loading} />;
  return (
    <BROUGHT_BY value={asked.broughtBy}>{children(asked.value)}</BROUGHT_BY>
  );
}

/** A button that stays in reach of the keyboard while what it does is under way. */
export function BusyButton({
  busy,
  children,
  ...props
}: Omit<ButtonProps, 'disabled' | 'focusableWhenDisabled'> & {
  readonly busy: boolean;
}): ReactElement {
  return (
    <Button {...props} disabled={busy} focusableWhenDisabled>
      {children}
    </Button>
  );
}

/** A field with its label, what to type in it, and beside it why what was typed was refused. */
export function Field({
  label,
  hint,
  refusal = null,
  className,
  ...props
}: ComponentProps<'input'> & {
  readonly label: string;
  readonly hint?: ReactNode;
  readonly refusal?: string | null;
}): ReactElement {
  const id = useId();
  const hintId = `${id}-hint`;
  const refusalId = `${id}-refusal`;
  const described = [
    ...(refusal === null ? [] : [refusalId]),
    ...(hint === undefined ? [] : [hintId]),
  ].join(' ');
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        {...props}
        id={id}
        className="h-9"
        aria-describedby={described === '' ? undefined : described}
        aria-invalid={refusal === null ? undefined : true}
      />
      {hint !== undefined && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {refusal !== null && (
        <p
          id={refusalId}
          role="alert"
          className="text-sm font-medium text-destructive"
        >
          {refusal}
        </p>
      )}
    </div>
  );
}

/** A time, in the words every page gives one. */
export function When({at}: {readonly at: string}): ReactElement {
  const words = whenWords(at);
  const [day = words, hour = ''] = words.split(/(?<=, )/);
  // An offset, as "GMT-5", can otherwise be broken at its hyphen.
  return (
    <time dateTime={at}>
      {day}
      <span className="whitespace-nowrap">{hour}</span>
    </time>
  );
}

/** An id, a name in a repository or an address, set so that each of its characters can be told. */
export function Identifier({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return <span className="font-mono break-words">{children}</span>;
}

/** What is asked before something is done that cannot be undone at a press. */
export interface Asking {
  /** The words of the title before the name. */
  readonly title: string;
  /** What the thing would be done to, as the page names it. */
  readonly name: string;
  /** Whether the name is shown as an identifier, and not as running text. */
  readonly identifier: boolean;
  /** What follows the name to say what would happen. */
  readonly sentences: string;
  /** What the button that confirms says. */
  readonly confirm: string;
}

/** Asks, in a dialog that names what it is about, whether to go on. Shown while `asking` holds a question. */
export function AskingDialog({
  asking,
  onAnswer,
}: {
  readonly asking: Asking | null;
  /** Told true where the confirming button was pressed, and false where it was declined. */
  readonly onAnswer: (confirmed: boolean) => void;
}): ReactElement {
  const cancel = useRef<HTMLButtonElement>(null);
  // The question stays in the dialog while it fades out.
  const [latest, setLatest] = useState(asking);
  if (asking !== null && asking !== latest) setLatest(asking);
  const name =
    latest?.identifier === true ? (
      <Identifier>{latest.name}</Identifier>
    ) : (
      latest?.name
    );
  return (
    <Dialog
      open={asking !== null}
      onOpenChange={open => {
        if (!open) onAnswer(false);
      }}
    >
      <DialogContent
        role="alertdialog"
        showCloseButton={false}
        initialFocus={cancel}
      >
        <DialogTitle>
          {latest?.title} {name}?
        </DialogTitle>
        <DialogDescription>
          {name} {latest?.sentences}
        </DialogDescription>
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose
            ref={cancel}
            render={<Button variant="outline" size="lg" />}
          >
            Cancel
          </DialogClose>
          <Button
            variant="destructive"
            size="lg"
            onClick={() => {
              // The button can still be pressed while the dialog fades out.
              if (asking !== null) onAnswer(true);
            }}
          >
            {latest?.confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
