import {
  createContext,
  useContext,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {Dialog, Heading, Modal, ModalOverlay} from 'react-aria-components';

import type {ActingView} from '../api.js';
import {ACTION_WORDS, type ShownAction} from './actions.js';
import {act} from './client.js';
import {Button, Input} from './ui/index.js';

/** What a page needs in order to offer a button beside a command. */
export interface Acting {
  readonly view: ActingView;
  /** Called once an action has been done, so the page reads again. */
  readonly done: () => void;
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

interface AskProps {
  readonly shown: ShownAction;
  readonly command: string;
  readonly acting: Acting;
  readonly onClose: () => void;
}

function Ask({shown, command, acting, onClose}: AskProps): ReactElement {
  const words = ACTION_WORDS[shown.action];
  const signs = shown.action !== 'trust' && acting.view.passphrase;
  const [note, setNote] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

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
    })
      .then(() => {
        // The page reads again and shows what changed: that is the answer.
        acting.done();
        onClose();
      })
      .catch((error: unknown) => {
        setProblem(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        setWorking(false);
      });
  };

  return (
    <ModalOverlay
      isOpen
      isDismissable={!working}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-overlay/70 backdrop-blur-[6px] sm:items-center sm:p-4 entering:animate-in entering:fade-in entering:duration-150 exiting:animate-out exiting:fade-out exiting:duration-100"
    >
      <Modal className="w-full max-w-lg">
        <Dialog
          role="alertdialog"
          className="relative flex max-h-[85vh] flex-col gap-4 overflow-y-auto rounded-t-2xl bg-primary p-4 shadow-xl ring-1 ring-secondary outline-hidden sm:rounded-2xl sm:p-6"
        >
          <Heading slot="title" className="text-lg font-semibold text-primary">
            {words.title}
          </Heading>
          <p className="text-sm text-secondary">{words.says}</p>
          <p className="text-sm text-tertiary">
            The same as running{' '}
            <code className="font-mono text-sm break-all text-secondary">
              {command}
            </code>{' '}
            in a terminal.
          </p>
          {words.note !== null && (
            <Input
              label={words.note}
              value={note}
              onChange={setNote}
              isDisabled={working}
            />
          )}
          {signs && (
            <Input
              label="Passphrase for your signing key"
              hint="It is sent to the viewer on this machine, used once to sign, and not kept."
              type="password"
              autoComplete="off"
              value={passphrase}
              onChange={setPassphrase}
              isDisabled={working}
            />
          )}
          {problem !== null && (
            <p
              role="alert"
              className="text-sm break-words whitespace-pre-line text-error-primary"
            >
              {problem}
            </p>
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              color="secondary"
              size="md"
              isDisabled={working}
              onPress={onClose}
            >
              Cancel
            </Button>
            <Button
              color={words.danger ? 'primary-destructive' : 'primary'}
              size="md"
              isLoading={working}
              isDisabled={signs && passphrase === ''}
              onPress={go}
            >
              {words.button}
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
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
        color={words.danger ? 'secondary-destructive' : 'primary'}
        size="sm"
        onPress={() => {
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
